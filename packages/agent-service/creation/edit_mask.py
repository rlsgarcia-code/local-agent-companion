"""Local, version-bound vector mattes. White means editable. All protection wins."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageOps
import bisect
import hashlib
import json


def points_at(stroke, frame):
    keys = stroke["keys"]
    i = bisect.bisect_right([k["at"] for k in keys], frame)
    if not i or i == len(keys):
        return keys[max(0, i - 1)]["points"]
    a, b = keys[i - 1 : i + 1]
    t = (frame - a["at"]) / (b["at"] - a["at"])
    return [
        [x + (u - x) * t, y + (v - y) * t]
        for (x, y), (u, v) in zip(a["points"], b["points"], strict=True)
    ]


def paint(stroke, frame, size, image):
    w, h = size
    pts = [(round(x * (w - 1)), round(y * (h - 1))) for x, y in points_at(stroke, frame)]
    matte = Image.new("L", size)
    pen = ImageDraw.Draw(matte)
    tool = stroke["tool"]
    if tool == "box":
        pen.rectangle(pts, fill=255)
    elif tool == "lasso":
        pen.polygon(pts, fill=255)
    elif tool == "brush":
        r = max(1, round(stroke["radius"] * min(w, h)))
        pen.line(pts, fill=255, width=2 * r + 1, joint="curve")
        for x, y in pts:
            pen.ellipse((x - r, y - r, x + r, y + r), fill=255)
    elif tool == "sample":
        # Seeded, contiguous local colour; deliberately bounded to the clicked component.
        import numpy as np

        a = np.asarray(image.convert("RGB"), dtype=np.int16)
        x, y = pts[0]
        match = np.max(np.abs(a - a[y, x]), axis=2) <= round(stroke["radius"] * 255)
        out = Image.fromarray(match.astype("uint8") * 255).copy()
        ImageDraw.floodfill(out, (x, y), 128)
        matte = out.point(lambda v: 255 if v == 128 else 0)
    else:
        raise ValueError("Ferramenta de máscara desconhecida.")
    return matte


def raster(selection, frame, size, image=None):
    if size != (selection["width"], selection["height"]):
        raise ValueError("A geometria da mídia mudou. Confira a origem.")
    if not selection["start"] <= frame < selection["start"] + selection["frames"]:
        return Image.new("L", size)
    active = Image.new("L", size)
    shield = Image.new("L", size)
    for stroke in selection["strokes"]:
        layer = paint(stroke, frame, size, image)
        if stroke["protect"]:
            shield = ImageChops.lighter(shield, layer)
        else:
            active = ImageChops.lighter(active, layer)
    if selection["invert"]:
        active = ImageOps.invert(active)
    margin = selection["margin"]
    while margin:
        radius = min(4, abs(margin))
        op = ImageFilter.MaxFilter if margin > 0 else ImageFilter.MinFilter
        active = active.filter(op(2 * radius + 1))
        margin += -radius if margin > 0 else radius
    if selection["feather"]:
        # Feather inward only; the brush is the hard write boundary.
        active = ImageChops.darker(
            active, active.filter(ImageFilter.GaussianBlur(selection["feather"]))
        )
    matte = ImageChops.subtract(active, shield)
    if not matte.getbbox():
        raise ValueError(f"Seleção vazia no quadro {frame}. Confira as proteções.")
    return matte


def planes(row, w, h):
    n = w * h
    return (
        row[:n].reshape(h, w),
        row[n : n + n // 4].reshape(h // 2, w // 2),
        row[n + n // 4 :].reshape(h // 2, w // 2),
    )


def weights(selection, frame, w, h, y):
    import numpy as np

    # Use only complete 2x2 cells for colour. A protected luma sample locks
    # the shared chroma of all four pixels.
    a = np.asarray(raster(selection, frame, (w, h), Image.fromarray(y)), dtype=np.uint8)
    c = a.reshape(h // 2, 2, w // 2, 2).min(axis=(1, 3))
    return a, c, c


def blend(old, new, alpha):
    import numpy as np

    part = alpha.astype(np.uint16)
    return ((new * part + old * (255 - part) + 127) // 255).astype(np.uint8)


def composite_patch(selection, ffmpeg, ff, clip, count, w, h):
    """Retake is temporal. Composite into the original decoded planes, never the model preview."""
    import numpy as np
    from shutil import disk_usage

    start, length = selection["start"], selection["frames"]
    n = w * h * 3 // 2
    if disk_usage(".").free < n * length * 4 + 2**28:
        raise ValueError("Libere espaço para compor e conferir o trecho.")

    def decode(file, name):
        ff(
            "-i",
            file,
            "-map",
            "0:v:0",
            "-an",
            "-vf",
            f"trim=start_frame={start if file == clip else 0}:end_frame={start + length if file == clip else length}",
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "yuv420p",
            name,
        )
        if Path(name).stat().st_size != n * length:
            raise ValueError("Trecho incompleto ao compor.")
        return np.memmap(name, dtype="uint8", mode="r", shape=(length, n))

    src = decode(clip, "src.yuv")
    generated = decode("patch.mp4", "gen.yuv")
    mix = np.memmap("mix.yuv", dtype="uint8", mode="w+", shape=(length, n))
    digest = hashlib.sha256()
    changed = []
    for i in range(length):
        original = planes(src[i], w, h)
        alpha = weights(selection, i + start, w, h, original[0])
        digest.update(alpha[0].tobytes())
        for a, b, c, d in zip(original, planes(generated[i], w, h), planes(mix[i], w, h), alpha):
            c[:] = blend(a, b, d)
            if np.any((a != c) & (d == 0)):
                raise ValueError("A geração atingiu uma região protegida.")
        if not np.array_equal(src[i], mix[i]):
            changed.append(start + i)
    if not changed:
        raise ValueError("A máscara não produziu mudança.")
    mix.flush()
    ff(
        "-f",
        "rawvideo",
        "-pixel_format",
        "yuv420p",
        "-video_size",
        f"{w}x{h}",
        "-framerate",
        24,
        "-i",
        "mix.yuv",
        "-c:v",
        "libx264",
        "-qp",
        0,
        "protected.mp4",
    )
    if not np.array_equal(decode("protected.mp4", "review.yuv"), mix):
        raise ValueError("Proteção perdida na codificação.")
    for f in ("src", "gen", "mix", "review"):
        Path(f + ".yuv").unlink()
    Path("protected.mp4").replace("patch.mp4")
    return {"maskDigest": digest.hexdigest(), "changed": changed, "protected": True}


def preview(data):
    """Use the same full-resolution write mask as the local image/video workers."""
    import subprocess
    from io import BytesIO

    m, frame = data["selection"], data["at"]
    w, h = m["width"], m["height"]
    if data["kind"] == "image":
        with Image.open(data["path"]) as source:
            matte = raster(m, frame, source.size, source)
    else:
        raw = subprocess.check_output(
            [
                Path(data["root"]) / "bin" / "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-i",
                data["path"],
                "-map",
                "0:v:0",
                "-an",
                "-vf",
                f"trim=start_frame={frame}:end_frame={frame + 1}",
                "-frames:v",
                "1",
                "-pix_fmt",
                "gray",
                "-f",
                "rawvideo",
                "pipe:1",
            ],
            timeout=16,
        )
        if len(raw) != w * h:
            raise ValueError("Quadro ou geometria inválida.")
        matte = raster(m, frame, (w, h))
    matte.thumbnail((900, 900), Image.Resampling.BOX)
    buf = BytesIO()
    matte.save(buf, format="PNG")
    return buf.getvalue()


if __name__ == "__main__":
    import sys

    try:
        sys.stdout.buffer.write(preview(json.load(sys.stdin)))
    except ValueError as e:
        sys.exit(str(e))

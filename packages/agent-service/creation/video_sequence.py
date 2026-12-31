"""24 fps. Each model pass produces one unseen frame for the next pass."""

import hashlib
import json
import os
from pathlib import Path
import shutil
from fractions import Fraction
import subprocess
import sys


def windows(total, block=8):
    if not 8 <= total <= 2160 or block not in (4, 8) or total % block:
        raise ValueError("Confira a duração da sequência.")
    count = (total + 119) // 120
    blocks, extra = divmod(total // block, count)
    start = 0
    for index in range(count):
        stop = start + block * (blocks + int(index < extra))
        yield start, stop
        start = stop


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(path, frames, request, info):
    streams = info(path)["streams"]
    if len(streams) != 1:
        raise ValueError("Esperado um vídeo mudo.")
    s = streams[0]
    if (
        s["width"],
        s["height"],
        int(s["nb_read_frames"]),
        Fraction(s["avg_frame_rate"]),
    ) != (request["width"], request["height"], frames, 24):
        raise ValueError(f"Confira tamanho, duração e taxa de {path.name}.")


def review_joins(ff, transitions, total):
    """Measure luma differences, not semantic continuity. Frame n compares n-1 to n."""
    path = Path("join-deltas.txt")
    try:
        ff("-i", "take.mp4", "-map", "0:v:0", "-an", "-vf",
           "signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=join-deltas.txt",
           "-f", "null", "-")
        changes = [float(line.split("=", 1)[1]) for line in path.read_text().splitlines()
                   if line.startswith("lavfi.signalstats.YDIF=")]
        if len(changes) != total:
            raise ValueError("Faltam amostras para conferir as emendas.")
        return dict(unit="mean absolute Y delta", review="pending", joins=[
            dict(frame=n, before=changes[n-1], delta=changes[n], after=changes[n+1])
            for n in transitions
        ])
    finally:
        path.unlink(missing_ok=True)


def render(request, root, ff, info, output):
    home = Path.cwd()
    files = request["files"]
    if any(Path(p).resolve().is_relative_to(home.resolve()) for p in files.values()):
        raise ValueError("A referência deve ficar fora da área privada de saída.")
    block = 4 if request["engine"] == "wan" else 8
    total = request["frames"]
    parts = list(windows(total, block))
    prompts = request.get("segmentPrompts")
    if prompts is not None and len(prompts) != len(parts):
        raise ValueError("Informe uma instrução por trecho.")
    guide = files.get("guide")
    if guide:
        verify(Path(guide), total + 1, request, info)
    sources = {role: digest(Path(name)) for role, name in files.items()}
    recipe = {k: v for k, v in request.items() if k not in ("files", "segmentPrompts", "prompt")}
    signature = hashlib.sha256(json.dumps(
        dict(options=recipe, sources=sources), sort_keys=True
    ).encode()).hexdigest()
    # The broker revalidates the source hashes, grants and model revision on restart.
    # Reuse only an intact prefix from this private job.
    reuse = True
    manifest = []
    base = files.get("base")
    for i, (start, stop) in enumerate(parts):
        print(f"Trecho {i+1}/{len(parts)} · quadros {start+1}–{stop}", flush=True)
        size = stop - start
        seed = (request["seed"] + i) % 2**31
        part = Path(f"part-{i+1:02}.mp4")
        guard = Path(f"guard-{i+1:02}.png")
        marker = Path(f"part-{i+1:02}.json")
        prompt = prompts[i] if prompts else request.get("prompt", "")
        plan = dict(start=start, stop=stop, seed=seed, prompt=prompt, recipe=signature)
        if base:
            plan["initial"] = digest(Path(base))
        if guide:
            plan.update(guide=sources["guide"], controlStart=start, controlStop=stop+1)
        if stop == total and "endFrame" in sources:
            plan["final"] = sources["endFrame"]
        if reuse and all(
            p.is_file() and not p.is_symlink() for p in (marker, part, guard)
        ):
            try:
                previous = json.loads(marker.read_text())
                saved = dict(**plan, video=digest(part), transition=digest(guard))
                if guide:
                    if isinstance(previous, dict):
                        saved["control"] = previous.get("control")
                        saved["inference"] = previous.get("inference")
                reuse = previous == saved and (not guide or (
                    isinstance(saved.get("control"), str) and len(saved["control"]) == 64
                    and isinstance(saved.get("inference"), dict)
                    and saved["inference"].get("guide") == saved["control"]
                ))
            except (UnicodeError, json.JSONDecodeError):
                reuse = False
        else:
            reuse = False
        if not reuse:
            work = home / "render"
            shutil.rmtree(work, ignore_errors=True)
            work.mkdir()
            inputs = {}
            if base:
                inputs["base"] = base
            if guide:
                cut = work / "control.mp4"
                ff(
                    "-i",
                    guide,
                    "-vf",
                    f"trim=start_frame={start}:end_frame={stop+1},setpts=N/(24*TB)",
                    "-an",
                    "-c:v",
                    "libx264",
                    "-qp",
                    0,
                    "-pix_fmt",
                    "yuv420p",
                    cut,
                )
                verify(cut, size + 1, request, info)
                inputs["guide"] = str(cut)
            if stop == total and files.get("endFrame"):
                inputs["endFrame"] = files["endFrame"]
            child = dict(
                request, prompt=prompt, seed=seed, frames=size, files=inputs, sequencePart=True
            )
            if guide:
                plan["control"] = digest(cut)
                child["controlDigest"] = plan["control"]
            child.pop("segmentPrompts", None)
            # Fresh MLX process per pass. Inherit the job process group for cancellation.
            subprocess.run(
                [
                    sys.executable,
                    "-IBu",
                    str(Path(__file__).with_name("worker.py")),
                    str(root),
                ],
                cwd=work,
                input=json.dumps(child),
                text=True,
                check=True,
            )
            if guide and digest(cut) != plan["control"]:
                raise ValueError("O controle mudou durante a inferência.")
            if guide:
                receipt = json.loads((work / "control.json").read_text())
                if receipt.get("guide") != plan["control"]:
                    raise ValueError("A inferência não confirmou o recorte solicitado.")
                plan["inference"] = receipt
            native = work / "model.mp4"
            verify(native, size + 1, request, info)
            take = work / "take.mp4"
            verify(take, size, request, info)
            transition = work / "transition.png"
            ff(
                "-i",
                native,
                "-vf",
                f"select=eq(n\\,{size})",
                "-frames:v",
                1,
                transition,
            )
            if not transition.is_file():
                raise ValueError("O gerador não entregou a transição.")
            os.replace(take, part)
            os.replace(transition, guard)
            saved = dict(**plan, video=digest(part), transition=digest(guard))
            Path("part.pending").write_text(json.dumps(saved))
            os.replace("part.pending", marker)
            shutil.rmtree(work)
        manifest.append(saved)
        output(f"Trecho {i+1}/{len(parts)} · {start}–{stop-1}", part.name)
        base = str(home / guard)

    print(f"Montando {len(parts)} trechos · {total} quadros", flush=True)
    Path("parts.txt").write_text(
        "".join(f"file part-{i+1:02}.mp4\n" for i in range(len(parts)))
    )
    ff(
        "-f",
        "concat",
        "-safe",
        1,
        "-i",
        "parts.txt",
        "-an",
        "-c:v",
        "copy",
        "-movflags",
        "+faststart",
        "take.mp4",
    )
    verify(Path("take.mp4"), total, request, info)
    Path("sequence.json").write_text(
        json.dumps(
            dict(fps=24, frames=total, engine=request["engine"],
                 continuity=review_joins(ff, [p["start"] for p in manifest[1:]], total),
                 width=request["width"], height=request["height"],
                 steps=request.get("steps"), parts=manifest, inputs=sources,
                 output=digest(Path("take.mp4")), interval="[start,stop)"),
            ensure_ascii=False, indent=2,
        )
    )
    output("Sequência · intervalos e sementes", "sequence.json")
    output(f"Vídeo completo · {total / 24:g} s · {len(parts)} trechos", "take.mp4")

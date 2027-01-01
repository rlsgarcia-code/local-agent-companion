"""Bounded SDR operations. Preserve untouched YUV samples and the original audio stream."""

from pathlib import Path
import hashlib
import json
import time
import shutil
import subprocess

import cv2
import numpy as np

from video_edit import geometry


def calls(ffmpeg, path, *args):
    return subprocess.check_output(
        [
            ffmpeg,
            "-nostdin",
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            path,
            *args,
        ]
    )


def peaks(ffmpeg, path, length):
    raw = calls(
        ffmpeg,
        path,
        "-t",
        str(length / 24),
        "-ac",
        "1",
        "-ar",
        "48000",
        "-f",
        "s16le",
        "-",
    )
    pcm = np.frombuffer(raw, "<i2").astype(np.int32)
    if len(pcm) < length * 2000:
        raise ValueError("Áudio de marcação incompleto.")
    level = np.abs(pcm[: length * 2000].reshape(length, 2000)).max(axis=1)
    threshold = max(512, int(level.max()) // 3)
    return [
        int(i)
        for i in np.flatnonzero(
            (level >= threshold) & (np.r_[0, level[:-1]] < threshold)
        )
    ]


def storyboard(request, ff, info, output):
    """A deterministic edit study from approved stills. Each source is fitted without cropping."""
    cut = request["cutAt"]
    frames = request["frames"]
    w, h = request["width"], request["height"]
    if not (2 <= cut <= frames - 2 and 4 <= frames <= 2160):
        raise ValueError("Use ao menos dois quadros de cada imagem.")
    sources = []
    gain = request.get("strength", 0)
    for role, a, b in (("base", 0, cut), ("endFrame", cut, frames)):
        path = request["files"][role]
        size = b - a
        ff(
            "-i",
            path,
            "-vf",
            f"scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,"
            f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,"
            f"zoompan=z=1+{gain}*on/{size}:x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d={size}:s={w}x{h}:fps=24",
            "-frames:v",
            size,
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-qp",
            0,
            role.lower() + ".mp4",
        )
        if geometry(info(role.lower() + ".mp4")) != (size, w, h):
            raise ValueError("Plano fora da grade.")
        with Path(path).open("rb") as stream:
            sources.append(
                dict(
                    input=role,
                    start=a,
                    stop=b,
                    digest=hashlib.file_digest(stream, "sha256").hexdigest(),
                )
            )
        output("Antes do corte" if not a else "Depois do corte", role.lower() + ".mp4")
    Path("ordered.txt").write_text("file base.mp4\nfile endframe.mp4\n")
    ff(
        "-f",
        "concat",
        "-safe",
        1,
        "-i",
        "ordered.txt",
        "-map",
        "0:v:0",
        "-c:v",
        "copy",
        "take.mp4",
    )
    if geometry(info("take.mp4")) != (frames, w, h):
        raise ValueError("Montagem incompleta.")
    Path("cut.json").write_text(
        json.dumps(
            dict(
                fps=24,
                edits=sources,
                cutAt=cut,
                frames=frames,
                artisticReview="pending",
            )
        )
    )
    output("Mapa do corte", "cut.json")
    output("Estudo de corte", "take.mp4")


def render(request, ffmpeg, ff, info, output):
    started = time.monotonic()
    files = request["files"]
    clip = files["clip"]
    effect = request["finish"]
    operation = effect["operation"]
    selection = request.get("selection")
    if selection:
        from edit_mask import weights, blend
        if operation not in ("light","erase","overlay") or request.get("region") or effect.get("destination"):
            raise ValueError("Este acabamento não aceita a máscara do editor.")
        if (request["start"],request["frames"]) != (selection["start"],selection["frames"]):
            raise ValueError("O trecho editável foi alterado.")
    probe = info(clip)
    count, w, h = geometry(probe)
    video = next(s for s in probe["streams"] if s["codec_type"] == "video")
    if (
        video.get("color_transfer") in ("smpte2084", "arib-std-b67")
        or video.get("color_primaries") == "bt2020"
    ):
        raise ValueError("Material não validado para entrega SDR.")
    if any(
        stream["codec_type"] not in ("video", "audio") for stream in probe["streams"]
    ):
        raise ValueError("Separe e preserve as legendas antes do acabamento.")
    start, duration = request["start"], request["frames"]
    stop = start + duration
    if selection and (selection["width"],selection["height"])!=(w,h):
        raise ValueError("Resolução da origem diferente da seleção.")
    if video.get("pix_fmt") != "yuv420p":
        raise ValueError(
            "Converta a fonte explicitamente para YUV 4:2:0 de 8 bits antes de editar."
        )
    if (
        duration < 2
        or stop > count
        or count > 2160
        or min(w, h) < 8
        or w % 2
        or h % 2
        or w * h > 2097152
    ):
        raise ValueError("Revise o intervalo e use uma tomada SDR de até 90 s e 2 MP.")
    if operation == "delivery" and (start or duration != count):
        raise ValueError("Use a duração total para entrega.")
    if operation == "trajectory":
        if start or count != duration:
            raise ValueError("Para percurso use a duração total.")
        if (w, h) != (request["width"], request["height"]) or w % 64 or h % 64:
            raise ValueError("Para percurso use a resolução original em blocos de 64.")
    receipt = dict(
        operation=operation,
        start=start,
        stop=stop,
        fps=24,
        frames=count,
        size=[w, h],
        scope="SDR",
        events=[],
        artisticReview="pending",
    )
    if operation == "delivery":
        x, y = request["width"], request["height"]
        if min(x, y) < 8 or x % 2 or y % 2 or x * y > 2097152:
            raise ValueError("Use uma resolução de entrega par, até 2 MP.")
        ff(
            "-i",
            clip,
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-vf",
            f"scale={x}:{y}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad={x}:{y}:(ow-iw)/2:(oh-ih)/2,setsar=1",
            "-c:v",
            "libx264",
            "-crf",
            16,
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "copy",
            "-movflags",
            "+faststart",
            "take.mp4",
        )
        if geometry(info("take.mp4")) != (count, x, y):
            raise ValueError("Formato de entrega inconsistente.")
        receipt["size"] = [x, y]
    else:
        n = w * h * 3 // 2
        if shutil.disk_usage(".").free < 4 * n * count + 2**28:
            raise ValueError("Espaço insuficiente para verificar pixels protegidos.")

        def raw(path, name, num):
            ff(
                "-i",
                path,
                "-map",
                "0:v:0",
                "-an",
                "-frames:v",
                num,
                "-f",
                "rawvideo",
                "-pix_fmt",
                "yuv420p",
                name,
            )
            if Path(name).stat().st_size != n * num:
                raise ValueError("Contagem de quadros inesperada.")
            return np.memmap(name, dtype="uint8", mode="r", shape=(num, n))

        src = raw(clip, "original.yuv", count)
        edited = np.memmap("edited.yuv", dtype="uint8", mode="w+", shape=(count, n))

        def planes(row):
            return (
                row[: w * h].reshape(h, w),
                row[w * h : w * h * 5 // 4].reshape(h // 2, w // 2),
                row[w * h * 5 // 4 :].reshape(h // 2, w // 2),
            )

        timing = operation == "timing"
        events = peaks(ffmpeg, files["audio"], count) if timing else []
        if timing:
            events = [i for i in events if start <= i < stop]
            if not events:
                raise ValueError("Não encontrei ataques claros no intervalo.")
            receipt.update(
                events=events,
                selected=events[-1:] if effect.get("event") == "last" else events,
            )

        def box(i):
            if not request.get("region"):
                return 0, 0, w, h
            a, b, c, d = request["region"][0]
            x, y = effect.get("destination", (a, b))
            scale = (i - start) / max(1, duration - 1)
            u, v = (
                round(w * (a + (x - a) * scale) / 2) * 2,
                round(h * (b + (y - b) * scale) / 2) * 2,
            )
            rw, rh = round(w * (c - a) / 2) * 2, round(h * (d - b) / 2) * 2
            if min(rw, rh) < 4 or u + rw > w or v + rh > h:
                raise ValueError("Mantenha a seleção inteira dentro do quadro.")
            return u, v, rw, rh

        if operation == "overlay":
            if not any(
                s["codec_type"] == "video" and s.get("nb_read_frames") == "1"
                for s in info(files["replacement"])["streams"]
            ):
                if geometry(info(files["replacement"])) != (duration, w, h):
                    raise ValueError(
                        "Confira a duração e as dimensões da substituição."
                    )
                patch = raw(files["replacement"], "patch.yuv", duration)
            else:
                ff(
                    "-i",
                    files["replacement"],
                    "-vf",
                    f"scale={w}:{h}",
                    "-frames:v",
                    1,
                    "patch.png",
                )
                patch = raw("patch.png", "patch.yuv", 1)
                Path("patch.png").unlink()

        if operation == "palette":
            from PIL import Image

            Image.MAX_IMAGE_PIXELS = 32_000_000
            with Image.open(files["style"]) as image:
                means = cv2.cvtColor(
                    np.asarray(image.convert("RGB").resize((96, 96))), cv2.COLOR_RGB2YUV
                ).mean(axis=(0, 1))
        def frame_mask(i):
            return weights(selection,i,w,h,planes(src[i])[0]) if selection else None

        changed = []
        for i in range(count):
            edited[i] = src[i]
            if not start <= i < stop or (timing and i not in receipt["selected"]):
                continue
            x, y, rw, rh = box(i)
            alpha = frame_mask(i)
            if operation == "trajectory":
                points = effect["points"]
                t = i * (len(points) - 1) / (count - 1)
                index = min(int(t), len(points) - 2)
                u, v = [
                    a + (b - a) * (t - index)
                    for a, b in zip(points[index], points[index + 1])
                ]
                Y, U, V = planes(edited[i])
                Y.fill(16)
                U.fill(128)
                V.fill(128)
                cv2.circle(
                    Y,
                    (round(u * (w - 1)), round(v * (h - 1))),
                    max(2, w // 32),
                    235,
                    -1,
                )
            else:
                for p, plane in enumerate(planes(edited[i])):
                    q = 2 if p else 1
                    roi = np.s_[y // q : (y + rh) // q, x // q : (x + rw) // q]
                    if operation == "erase":
                        mask = np.zeros_like(plane)
                        if alpha is None:
                            mask[roi] = 255
                        else:
                            mask[alpha[p] > 0] = 255
                        if not mask.min() == 0:
                            raise ValueError("Deixe contexto em volta da marca.")
                        # Preserve the legacy box recipe. Navier-Stokes avoids the
                        # chroma bloom of fast marching on broad, flat selections.
                        method = cv2.INPAINT_NS if selection else cv2.INPAINT_TELEA
                        plane[roi] = cv2.inpaint(plane, mask, 3, method)[roi]
                    elif operation == "overlay":
                        plane[roi] = planes(patch[(i - start) % len(patch)])[p][roi]
                    elif operation == "palette" and p:
                        plane[:] = np.clip(
                            plane.astype(float) + means[p] - plane.mean(), 16, 240
                        )
                    elif not p and operation in ("light", "timing"):
                        plane[roi] = np.clip(
                            (plane[roi].astype(float) - 16) * effect.get("gain", 1.6)
                            + 16,
                            16,
                            235,
                        )
                    if alpha is not None:
                        plane[:] = blend(planes(src[i])[p], plane, alpha[p])
            if not np.array_equal(edited[i], src[i]):
                changed.append(i)
        if not changed or (timing and changed != receipt["selected"]):
            raise ValueError("A alteração não foi observada nos quadros solicitados.")
        edited.flush()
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
            "edited.yuv",
            "-i",
            clip,
            "-map",
            "0:v:0",
            "-map",
            "1:a?" if operation != "trajectory" else "0:a?",
            "-c:v",
            "libx264",
            "-qp",
            0,
            "-c:a",
            "copy",
            "take.mp4",
        )
        check = raw("take.mp4", "review.yuv", count)
        for i in range(count):
            if not np.array_equal(check[i], edited[i]):
                raise ValueError("A codificação alterou o intermediário.")
            if i in changed and selection:
                for original, result, weight in zip(planes(src[i]),planes(check[i]),frame_mask(i)):
                    if np.any((original != result) & (weight == 0)):
                        raise ValueError("A edição atingiu uma região preservada.")
            if i in changed and request.get("region"):
                x, y, rw, rh = box(i)
                for j, (a, b) in enumerate(zip(planes(src[i]), planes(check[i]))):
                    q = 2 if j else 1
                    diff = a != b
                    diff[y // q : (y + rh) // q, x // q : (x + rw) // q] = False
                    if diff.any():
                        raise ValueError("Área protegida alterada.")
        receipt.update(changed=changed, verifiedProtectedPixels=True)
        for file in ("original.yuv", "edited.yuv", "review.yuv", "patch.yuv"):
            Path(file).unlink(missing_ok=True)
    if operation != "trajectory" and any(
        s["codec_type"] == "audio" for s in info(clip)["streams"]
    ):

        def audio(path):
            return calls(
                ffmpeg, path, "-map", "0:a", "-c:a", "copy", "-f", "streamhash", "-"
            ).decode()

        receipt["audio"] = audio(clip)
        if receipt["audio"] != audio("take.mp4"):
            raise ValueError("A pista protegida mudou.")

    def sha(path):
        with Path(path).open("rb") as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest()

    receipt["sha256"] = sha("take.mp4")
    receipt["sources"] = {k: sha(v) for k, v in files.items()}
    if selection:
        # Keep the recipe in the scoped vault, never in a shareable report.
        receipt["marks"] = len(selection["strokes"])
    receipt["inputs"] = request.get("inputs", {})
    receipt["title"] = request.get("title", "")
    receipt["protectedOutsideInterval"] = operation not in ("trajectory", "delivery")
    receipt["format"] = dict(pix_fmt="yuv420p", fps=24, container="mp4")
    receipt["edits"] = [
        dict(
            role="clip", inFrame=0, outFrame=count, pathHash=receipt["sources"]["clip"]
        )
    ]
    if operation == "overlay":
        receipt["edits"].append(
            dict(
                role="replacement",
                inFrame=0,
                outFrame=duration,
                recordIn=start,
                recordOut=stop,
            )
        )
    receipt["notes"] = request.get("brief", {}).get("review", [])
    receipt["settings"] = {
        k: request[k]
        for k in (
            "finish",
            "region",
            "start",
            "frames",
            "profileRevision",
            "width",
            "height",
        )
        if k in request
    }
    receipt["elapsedSeconds"] = round(time.monotonic() - started, 3)
    Path("review.json").write_text(json.dumps(receipt))
    output("Conferência técnica", "review.json")
    output(
        "Sinal de percurso" if operation == "trajectory" else "Versão de acabamento",
        "take.mp4",
    )

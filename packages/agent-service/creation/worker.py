"""One offline operation in a private directory, using a single pinned environment."""

import hashlib
import json
import os
import sys
import subprocess
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
# Private stage. Disallow network and non-local sources in media utilities.
os.umask(0o077)
root = Path(sys.argv[1]).resolve()
request = json.load(sys.stdin)
engine = request["engine"]
weights = root / "weights"
model = weights / engine
source = request.get("files", {})
base = source.get("base")
guide = source.get("guide")
prompt = request.get("prompt", "")
seed = request.get("seed", 42)
w, h = request.get("width", 512), request.get("height", 512)
steps = request.get("steps", 4)
frames = request.get("frames", 49)
ffmpeg = str(root / "bin/ffmpeg")
probe = str(root / "bin/ffprobe")
out = Path.cwd()
outputs = []


def output(label, name):
    outputs.append(dict(title=label, file=name))
    Path("outputs.pending").write_text(json.dumps(outputs))
    os.replace("outputs.pending", "outputs.json")


def ff(*args):
    subprocess.run(
        [
            ffmpeg,
            "-nostdin",
            "-loglevel",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-n",
            *map(str, args),
        ],
        check=True,
    )


def info(path):
    value = subprocess.check_output(
        [
            probe,
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-show_streams",
            "-show_format",
            "-count_frames",
            "-of",
            "json",
            str(path),
        ]
    )
    return json.loads(value)


def image():
    from PIL import Image, ImageOps, ImageDraw

    Image.MAX_IMAGE_PIXELS = 32_000_000
    refs = [source[k] for k in ("base", "style", "view1", "view2") if source.get(k)]
    original = Image.open(base).convert("RGBA") if base else None
    mask = None
    if request.get("selection"):
        from edit_mask import raster
        mask = raster(request["selection"], 0, original.size, original)
        mask.save("mask.png")
        output("Máscara do editor", "mask.png")
    elif request.get("region"):
        w0, h0 = original.size
        mask = Image.new("L", (w0, h0))
        draw = ImageDraw.Draw(mask)
        for x, y, u, v in request["region"]:
            draw.rectangle(
                (int(x * w0), int(y * h0), int(u * w0) - 1, int(v * h0) - 1), fill=255
            )
        if not mask.getbbox():
            raise ValueError("Máscara vazia.")
        mask.save("mask.png")
        output("Máscara", "mask.png")
    if engine in ("flux", "qwen"):
        if engine == "flux":
            from mflux.models.flux2.variants import Flux2Klein, Flux2KleinEdit

            cls = Flux2KleinEdit if refs else Flux2Klein
        else:
            from mflux.models.qwen21.variants.edit.qwen_image_21_edit import (
                QwenImage21Edit as cls,
            )
        args = dict(
            prompt=prompt,
            seed=seed,
            num_inference_steps=steps,
            width=w,
            height=h,
            guidance=1.0,
            scheduler="flow_match_euler_discrete" if engine == "flux" else "linear",
        )
        if refs:
            args["image_paths"] = refs
        if engine == "qwen":
            args.update(output_resolution=1024, enhance_prompt=False, verify=False)
            if mask:
                args["mask_image"] = "mask.png"
        result = cls(model_path=str(model)).generate_image(**args).image
        if result.size != (w, h):
            raise ValueError("Dimensões de saída incompatíveis.")
    else:
        import image_local

        result = image_local.run(
            engine,
            weights,
            dict(
                passos=steps,
                seed=seed,
                instrucao=prompt,
                alvos=request.get("targets", []),
                cores=request.get("colors", []),
                forca=request.get("strength", 0.65),
                guidance_scale=request.get("guidance", 7.5),
            ),
            refs,
            mask,
        )
    if mask:
        # Use a hard support for verification and blend the edge exactly once.
        result = Image.composite(
            result.resize(original.size).convert("RGBA"), original, mask
        )
        mask = mask.point(lambda a: 255 if a else 0)
    result.save("image.png")
    with Image.open("image.png") as check:
        check.load()
        if mask:
            from PIL import ImageChops

            diff = ImageChops.difference(check.convert("RGBA"), original)
            if any(
                Image.composite(
                    ch, Image.new("L", original.size), ImageOps.invert(mask)
                ).getbbox()
                for ch in diff.split()
            ):
                raise ValueError("A área protegida mudou.")
    output("Imagem", "image.png")


def motion():
    if request.get("handoffAt"):
        from video_handoff import render
        render(request, root, ffmpeg, ff, info, output)
        return
    if engine in ("ltx", "wan") and frames > 145:
        import video_sequence

        video_sequence.render(request, root, ff, info, output)
        return
    import video_local

    if engine == "depth":
        if request.get("motion") == "canny":
            import video_local

            video_local.edges(source["clip"], "guide.mp4", frames, ffmpeg, w, h)
            output("Bordas Canny", "guide.mp4")
            return
        if request.get("motion") == "luminance":
            ff(
                "-i",
                source["clip"],
                "-vf",
                "hue=s=0" + (",tpad=stop_mode=clone:stop=1" if frames % 8 == 0 else ""),
                "-an",
                "-c:v",
                "libx264",
                "-crf",
                10,
                "guide.mp4",
            )
            output("Guia de luminância", "guide.mp4")
            return
        video_local.depth(
            model,
            source["clip"],
            "guide.mp4",
            frames,
            int(frames % 8 == 0),
            ffmpeg,
            w,
            h,
        )
        output("Profundidade relativa", "guide.mp4")
        return
    end_frame = source.get("endFrame")
    for ref, name, label in (
        (base, "initial.png", "Imagem inicial"),
        (source.get("keyframe"), "pose.png", "Pose intermediária"),
        (end_frame, "final.png", "Imagem final"),
    ):
        if ref:
            from PIL import Image, ImageOps

            with Image.open(ref) as img:
                ImageOps.fit(ImageOps.exif_transpose(img).convert("RGB"), (w, h)).save(name)
            output(label, name)
    n = frames + int(frames % (4 if engine == "wan" else 8) == 0)
    config = dict(
        family=engine,
        instrucao=prompt,
        beats=request.get("beats"),
        som=request.get("nativeAudio", False),
        audio="conditioning.wav" if engine == "a2v" else None,
        pose=(request["keyframeAt"], request.get("keyframeStrength", 0.8))
        if source.get("keyframe") else None,
        largura=w,
        altura=h,
        seed=seed,
        fps=24,
        quadros_modelo=n,
        blocos_tempo=2 if n >= 121 else 1,
        blocos_espaco=1,
        dit_q8=True,
        so_texto=not base,
        negativo=request.get("negative", ""),
        passos=steps,
        guia=request.get("guidance", 5),
    )
    if guide:
        if request.get("sequencePart") and request.get("continuityReference"):
            config["reference"] = request["continuityReference"]
        config.update(controle=request.get("controlStrength", 1.0), adapterScale=request.get("adapterScale",1.0),
                      revision=request.get("profileRevision"),
                      digest=request.get("controlDigest"), camera=request["cameraSource"],
                      papeis=request["roles"])
        camera = {
            "fixed": "Locked camera, static framing.",
            "directed": "Follow the camera direction in the description.",
            "guide": "Follow the reference camera.",
        }
        config["instrucao"] += (
            " " + request["roles"] + " " + camera[request["cameraSource"]]
        )
    if engine == "a2v":
        # The encoder needs 8n+1 frames, including the optional trim guard.
        ff("-i", source["audio"], "-map", "0:a:0", "-af",
           f"aresample=48000,atrim=start_sample={request['start'] * 2000}:end_sample={(request['start'] + frames) * 2000},asetpts=N/SR/TB",
           "-ac", 2, "-c:a", "pcm_s16le", "source.wav")
        if int(info("source.wav")["streams"][0]["duration_ts"]) != frames * 2000:
            raise ValueError("A gravação autorizada é mais curta que o intervalo solicitado.")
        output("Áudio de referência", "source.wav")
        ff("-i", "source.wav", "-af", f"apad=whole_len={(n + 1) * 2000}", "conditioning.wav")

    video_local.render(
        config,
        str(out / "initial.png") if base else None,
        str(out / "model.mp4"),
        weights,
        guide,
        str(out / "final.png") if end_frame else None,
    )
    if guide:
        output("Condições da tomada", "control.json")
    output("Saída do modelo", "model.mp4")
    # The LTX guide shapes the motion. Pin the requested stills in the delivered
    # clip too, including when an extra padding frame is trimmed for 8n shots.
    anchors = []
    if base and (end_frame or request.get("sequencePart")):
        for name in (("initial.png", "final.png") if end_frame else ("initial.png",)):
            anchors.extend(["-i", name])
        geometry = (
            "[0:v]setpts=N/(24*TB)[motion];"
            "[motion][1:v]overlay=enable='eq(n,0)'[start]"
        )
        if end_frame:
            geometry += f";[start][2:v]overlay=enable='eq(n,{frames - 1})'[final]"
        anchors.extend(["-filter_complex", geometry, "-map", "[final]" if end_frame else "[start]"])
    else:
        anchors = ["-vf", "setpts=N/(24*TB)"]
    ff(
        "-i",
        "model.mp4",
        "-an",
        *anchors,
        "-r",
        24,
        "-frames:v",
        frames,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        14,
        "take.mp4",
    )
    stream = info("take.mp4")["streams"][0]
    if int(stream["nb_read_frames"]) != frames or (
        stream["width"],
        stream["height"],
    ) != (w, h):
        raise ValueError("Confira a geometria e os quadros da tomada.")
    output("Tomada muda", "take.mp4")
    if engine == "a2v" or request.get("nativeAudio"):
        if engine == "a2v":
            track = "source.wav"
        else:
            track = "sound.wav"
            ff("-i", "model.mp4", "-map", "0:a:0", "-ar", 48000, "-t", frames / 24,
               "-c:a", "pcm_s24le", track)
            output("Som nativo da tomada", track)
        ff("-i", "take.mp4", "-i", track, "-map", "0:v:0", "-map", "1:a:0",
           "-c:v", "copy", "-c:a", "aac", "-af", "apad", "-t", frames / 24, "scene.mp4")
        streams = info("scene.mp4")["streams"]
        if not any(s["codec_type"] == "audio" for s in streams) or not any(
            s["codec_type"] == "video" and int(s["nb_read_frames"]) == frames for s in streams
        ):
            raise ValueError("Confira a duração do vídeo e o som da cena.")
        output("Tomada com áudio", "scene.mp4")


def audio():
    import speech
    import numpy as np
    import soundfile as sf

    def read(path, hz):
        return np.frombuffer(
            subprocess.check_output(
                [
                    ffmpeg,
                    "-v",
                    "error",
                    "-nostdin",
                    "-protocol_whitelist",
                    "file",
                    "-i",
                    str(path),
                    "-vn",
                    "-ac",
                    "1",
                    "-ar",
                    str(hz),
                    "-f",
                    "f32le",
                    "pipe:1",
                ]
            ),
            dtype="<f4",
        ).copy()

    def write(label, wave, hz):
        wave = np.asarray(wave, dtype=np.float32).squeeze()
        if wave.ndim == 2 and wave.shape[0] < 8:
            wave = wave.T
        if not wave.size or not np.isfinite(wave).all() or np.max(np.abs(wave)) < 1e-8:
            raise ValueError("Som inválido ou silencioso.")
        name = "track-" + str(len(outputs)) + ".wav"
        sf.write(
            name, wave / max(1, np.max(np.abs(wave)) * 1.03), int(hz), subtype="PCM_24"
        )
        output(label, name)

    if engine in ("sfx", "foley"):
        if engine == "foley":
            from mlx_audio.v2a import load
        else:
            from mlx_audio.music import load
        options = dict(
            text=prompt, duration=request["duration"], steps=steps, seed=seed
        )
        if engine == "foley":
            options.update(video=source["clip"], start=0)
        r = next(iter(load(str(model)).generate(**options)))
        write("Efeito", np.asarray(r.audio), r.sample_rate)
        return
    req = dict(
        quantidade=1,
        semente=seed,
        texto=prompt,
        voz=request.get("voice", "pf_dora"),
        velocidade=request.get("speed", 1),
        idioma=request.get("language", "pt"),
        direcao=request.get("direction", ""),
        personagem="Fala",
    )
    result = speech.run(engine, model, req, source.get("audio"), write, read)
    if engine == "whisper":
        Path("speech.json").write_text(json.dumps(result, ensure_ascii=False))
        output("Transcrição com tempos", "speech.json")
    if engine == "separar":
        v, hz = sf.read("track-0.wav")
        write("Fundo", read(source["audio"], hz)[: len(v)] - v, hz)


def timeline():
    clip = source.get("clip")
    start = request.get("start", 0)
    if engine == "mix":
        inputs = []
        filters = []
        for i, (key, offset) in enumerate(
            zip(request["tracks"], request["offsets"], strict=True)
        ):
            inputs += ["-i", source[key]]
            filters.append(f"[{i}:a]aresample=48000,adelay={offset}:all=1[t{i}]")
        combo = "".join(f"[t{i}]" for i in range(len(request["tracks"])))
        ff(
            *inputs,
            "-filter_complex",
            ";".join(
                filters
                + [
                    combo
                    + f"amix=inputs={len(filters)}:normalize=0,alimiter=limit=0.95:latency=1"
                ]
            ),
            "-c:a",
            "pcm_s24le",
            "mix.wav",
        )
        output("Mixagem", "mix.wav")
        if clip:
            length = float(info(clip)["format"]["duration"])
            if float(info("mix.wav")["format"]["duration"]) > length + 0.005:
                raise ValueError(
                    "A fala ou efeito ultrapassa a cena. Ajuste a entrada ou a duração."
                )
            ff(
                "-i",
                clip,
                "-i",
                "mix.wav",
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-af",
                "apad",
                "-t",
                length,
                "mix.mp4",
            )
            output("Cena com som", "mix.mp4")
        return
    if engine=="camera" and request.get("cutAt"):
        from video_finish import storyboard
        storyboard(request, ff, info, output)
        return
    if engine == "camera" and clip:
        from camera_motion import track

        track(clip, base, w, h, frames)
        if int(info("take.mp4")["streams"][0]["nb_read_frames"]) != frames:
            raise ValueError("Trajetória incompleta.")
        output("Trajetória global 2D", "camera.json")
        output("Câmera 2D da referência", "take.mp4")
        return
    if engine == "camera":
        ff(
            "-i",
            base,
            "-vf",
            f"scale=2400:-2,zoompan=z=1+{request.get('strength', 0.2)}*on/{frames}:x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d={frames}:s={w}x{h}:fps=24",
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "take.mp4",
        )
        output("Câmera 2D", "take.mp4")
        return
    if engine == "compose":

        def video_params(f):
            s = next(s for s in info(f)["streams"] if s["codec_type"] == "video")
            if s["avg_frame_rate"] != "24/1":
                raise ValueError("A edição sem perdas requer 24 fps.")
            return s["width"], s["height"]

        if video_params(clip) != video_params(source["replacement"]):
            raise ValueError("Resolução diferente da original.")
        n = int(info(clip)["streams"][0]["nb_read_frames"])
        replacement = source["replacement"]
        if (
            int(info(replacement)["streams"][0]["nb_read_frames"]) != frames
            or start + frames > n
        ):
            raise ValueError("Duração incompatível.")
        ff(
            "-i",
            clip,
            "-i",
            replacement,
            "-filter_complex",
            f"[1:v]setpts=PTS-STARTPTS+{start}/24/TB[m];[0:v][m]overlay=eof_action=pass:enable=between(n\\,{start}\\,{start + frames - 1})[v]",
            "-map",
            "[v]",
            "-map",
            "0:a?",
            "-c:v",
            "libx264",
            "-qp",
            0,
            "-c:a",
            "copy",
            "edit.mp4",
        )

        def hashes(f):
            return [
                x.split(",")[-1]
                for x in subprocess.check_output(
                    [
                        ffmpeg,
                        "-nostdin",
                        "-v",
                        "error",
                        "-i",
                        str(f),
                        "-an",
                        "-f",
                        "framemd5",
                        "-",
                    ],
                    text=True,
                ).splitlines()
                if not x.startswith("#")
            ]

        before, after = hashes(clip), hashes("edit.mp4")
        if (
            len(before) != len(after)
            or before[:start] != after[:start]
            or before[start + frames :] != after[start + frames :]
        ):
            raise ValueError("A recomposição alterou quadros protegidos.")
        output("Edição sem perdas", "edit.mp4")
        return
    if engine == "slice":
        ff(
            "-i",
            clip,
            "-ss",
            start / 24,
            "-an",
            "-vf",
            f"fps=24,scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}",
            "-frames:v",
            frames,
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-crf",
            10,
            "clip.mp4",
        )
        if int(info("clip.mp4")["streams"][0]["nb_read_frames"]) != frames:
            raise ValueError("Intervalo ausente.")
        output("Trecho sem áudio", "clip.mp4")
        ff("-i", "clip.mp4", "-frames:v", 1, "first.png")
        output("Primeiro quadro da referência", "first.png")
        return
    raise ValueError("Operação desconhecida.")


def main():
    if engine in ("flux", "qwen", "study", "sd"):
        image()
    elif engine == "finish":
        from video_finish import render
        render(request, ffmpeg, ff, info, output)
    elif engine in ("retake", "extend"):
        import video_edit

        video_edit.render(request, weights, ffmpeg, ff, info, output)
    elif engine in ("ltx", "a2v", "wan", "depth"):
        motion()
    elif engine in ("camera", "mix", "slice", "compose"):
        timeline()
    else:
        audio()


if __name__ == "__main__":
    main()
    for result in outputs:
        p = Path(result["file"])
        if p.suffix == ".png":
            from PIL import Image

            with Image.open(p) as img:
                img.verify()
        elif p.suffix == ".json":
            json.loads(p.read_text())
        elif not info(p)["streams"]:
            raise ValueError("Saída vazia.")
        with p.open("rb") as stream:
            result["digest"] = hashlib.file_digest(stream, "sha256").hexdigest()
    Path("complete.partial").write_text(json.dumps(outputs))
    os.replace("complete.partial", "complete.json")

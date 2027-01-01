"""Frame-exact offline edits. Only the generated window goes into the master."""

from fractions import Fraction
from pathlib import Path
import subprocess
import sys


def geometry(probe):
    streams = probe["streams"]
    video = [s for s in streams if s["codec_type"] == "video"]
    if len(video) != 1:
        raise ValueError("Use uma tomada com uma única pista de vídeo.")
    s = video[0]
    if (
        Fraction(s["avg_frame_rate"]) != 24
        or Fraction(s["r_frame_rate"]) != 24
        or s["pix_fmt"] != "yuv420p"
        or s.get("sample_aspect_ratio", "1:1") not in ("1:1", "N/A")
        or any(int(t.get("rotation", 0)) for t in s.get("side_data_list", []))
    ):
        raise ValueError("Use a tomada a 24 fps, YUV420p, sem rotação e com pixels quadrados.")
    return int(s["nb_read_frames"]), s["width"], s["height"]


def window(op, count, start, frames):
    """Return source range, model edit indices and first generated pixel frame.

    Keep 25 frames around edits when possible. MLX expects 1+8n frames.
    Latent 0 covers frame 0, latent k covers [8k-7, 8k+1).
    """
    if not 25 <= count <= 2160 or not 8 <= frames <= 96:
        raise ValueError("Use uma fonte de 25 a 2160 quadros e um intervalo de 8 a 96 quadros.")
    if op == "extend":
        if start or frames % 8 or count + frames > 2160:
            raise ValueError("Para estender, omita start e acrescente blocos de 8 quadros até 90 s no total.")
        return count - 25, 25, ["--extend-frames", str(frames // 8)], 25
    if op != "retake" or start < 0 or start + frames > count:
        raise ValueError("Confira o intervalo a refazer a partir de start.")
    left = max(0, start - 25)
    right = min(count, start + frames + 25)
    offset = start - left
    length = right - left
    padded = 1 + 8 * ((length + 6) // 8)
    first = (offset + 7) // 8
    stop = (offset + frames + 6) // 8 + 1
    return left, padded, ["--start", str(first), "--end", str(stop), "--no-regen-audio"], offset


def generate(engine, model, prompt, seed, arguments):
    from ltx_pipelines_mlx import cli

    sys.argv = [
        "ltx-2-mlx", engine, "--distilled", "--low-ram", "--model", str(model),
        "--video", "context.mp4", "--seed", str(seed), "--prompt", " " + prompt,
        *arguments, "--output", "generated.mp4",
    ]
    cli.main()


def hashes(ffmpeg, path):
    result = subprocess.check_output(
        [ffmpeg, "-nostdin", "-v", "error", "-protocol_whitelist", "file",
         "-i", str(path), "-map", "0:v:0", "-f", "framemd5", "-"],
        text=True,
    )
    return [row.split(",")[-1] for row in result.splitlines() if not row.startswith("#")]


def render(request, weights, ffmpeg, ff, info, output):
    clip = request["files"]["clip"]
    op = request["engine"]
    frames, start = request["frames"], request["start"]
    count, w, h = geometry(info(clip))
    if w % 64 or h % 64 or not 128 <= min(w, h) or w * h > 1280 * 704 or max(w, h) > 1920:
        raise ValueError("Use dimensões múltiplas de 64, entre 128 e 1920 e até 901120 pixels.")
    selection = request.get("selection")
    if selection:
        if op != "retake" or (start, frames) != (selection["start"], selection["frames"]):
            raise ValueError("O intervalo da máscara mudou.")
        if any(s["codec_type"] not in ("audio","video") or s.get("color_transfer") in ("smpte2084","arib-std-b67")
               or s.get("color_primaries") == "bt2020" for s in info(clip)["streams"]):
            raise ValueError("Selecione um clipe SDR com vídeo e áudio.")
        if (w,h)!=(selection["width"],selection["height"]):
            raise ValueError("A geometria da seleção mudou.")
    left, length, arguments, offset = window(op, count, start, frames)
    # Isolate a local silent input for MLX. Both paths decode a full VAE window.
    ff("-i", clip, "-an", "-vf",
       f"trim=start_frame={left}:end_frame={min(count, left + length)},"
       f"setpts=N/(24*TB),tpad=stop_mode=clone:stop={max(0, left + length - count)}",
       "-c:v", "libx264", "-qp", 0, "context.mp4")
    if geometry(info("context.mp4")) != (length, w, h):
        raise ValueError("Janela de contexto incompleta.")
    output("Contexto de movimento", "context.mp4")
    generate(op, weights / "ltx", request["prompt"], request["seed"], arguments)
    expected = length + (frames if op == "extend" else 0)
    if geometry(info("generated.mp4")) != (expected, w, h):
        raise ValueError("Duração ou resolução inesperada na geração LTX.")
    # Never publish the incidental synthesized audio from MLX's preview mux.
    ff("-i", "generated.mp4", "-map", "0:v:0", "-c:v", "copy", "model.mp4")
    Path("generated.mp4").unlink()
    output("Intermediário sem composição · janela do modelo", "model.mp4")
    ff("-i", "model.mp4", "-an", "-vf",
       f"trim=start_frame={offset}:end_frame={offset + frames},setpts=N/(24*TB)",
       "-c:v", "libx264", "-qp", 0, "patch.mp4")
    if geometry(info("patch.mp4")) != (frames, w, h):
        raise ValueError("Trecho gerado incompleto.")
    if selection and selection["strokes"]:
        import edit_mask
        import json
        receipt = edit_mask.composite_patch(selection, ffmpeg, ff, clip, count, w, h)
        has_audio = any(s["codec_type"] == "audio" for s in info(clip)["streams"])
        receipt["audioPreserved"] = has_audio
        Path("mask-review.json").write_text(json.dumps(receipt))
        output("Proteção verificada · composição após Retake", "mask-review.json")
    output("Variação do intervalo" if op == "retake" else "Continuação", "patch.mp4")
    at = start if op == "retake" else count
    stop = at + frames
    parts = []
    labels = []
    for i, (stream, a, b) in enumerate(((0, 0, at), (1, 0, frames), (0, stop, count))):
        if a >= b:
            continue
        parts.append(f"[{stream}:v]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[p{i}]")
        labels.append(f"[p{i}]")
    parts.append("".join(labels) + f"concat=n={len(labels)}:v=1:a=0[v]")
    ff("-i", clip, "-i", "patch.mp4", "-filter_complex", ";".join(parts),
       "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-qp", 0, "-c:a", "copy", "take.mp4")
    before = hashes(ffmpeg, clip)
    after = hashes(ffmpeg, "take.mp4")
    result = before[:at] + hashes(ffmpeg, "patch.mp4") + before[stop:]
    if after != result or len(before) != count or geometry(info("take.mp4")) != (len(result), w, h):
        raise ValueError("A montagem alterou quadros protegidos ou a duração.")
    if after[at:stop] == before[at:stop]:
        raise ValueError("O trecho solicitado ficou idêntico ao original.")
    if selection:
        def audio_sha(path):
            return subprocess.check_output([ffmpeg,"-nostdin","-v","error","-protocol_whitelist","file",
                                            "-i",path,"-map","0:a","-c:a","copy","-f","streamhash","-"])
        if any(s["codec_type"]=="audio" for s in info(clip)["streams"]) and audio_sha(clip)!=audio_sha("take.mp4"):
            raise ValueError("O áudio protegido mudou.")
    output("Versão com quadros protegidos", "take.mp4")

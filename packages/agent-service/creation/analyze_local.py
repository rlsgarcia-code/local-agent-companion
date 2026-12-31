"""Basic local observations. Never infer a person's identity from a request title."""

from pathlib import Path
import subprocess
import json
import sys

file, kind = sys.argv[1:]
meta, labels = {}, []
if kind in ("video", "audio"):
    raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            file,
        ],
        timeout=12,
    )
    info = json.loads(raw)
    meta["seconds"] = round(float(info["format"]["duration"]), 3)
    labels.extend(
        [
            "com som"
            if any(s["codec_type"] == "audio" for s in info["streams"])
            else "sem som"
        ]
    )
    if kind == "video":
        stream = next(s for s in info["streams"] if s["codec_type"] == "video")
        meta.update(
            width=stream["width"], height=stream["height"], fps=stream["avg_frame_rate"],
            **({"frames": int(stream["nb_frames"])} if stream.get("nb_frames", "").isdigit() else {}),
        )
        labels.append("vídeo " + stream["codec_name"])
    else:
        meta["sampleRate"] = int(info["streams"][0]["sample_rate"])
        labels.append("áudio " + info["streams"][0]["codec_name"])
if kind == "image":
    dimensions = subprocess.check_output(
        ["/usr/bin/sips", "-g", "pixelWidth", "-g", "pixelHeight", file], text=True
    )
    w, h = [
        int(line.split(":")[-1]) for line in dimensions.splitlines() if "pixel" in line
    ]
    meta.update(width=w, height=h)
if kind in ("video", "image"):
    labels.append(
        "quadrado"
        if meta["width"] == meta["height"]
        else "horizontal"
        if meta["width"] > meta["height"]
        else "vertical"
    )
    seek = ["-ss", str(meta["seconds"] / 2)] if kind == "video" else []
    rgb = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-protocol_whitelist",
            "file",
            *seek,
            "-i",
            file,
            "-frames:v",
            "1",
            "-vf",
            "scale=12:12",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
        ],
        timeout=15,
    )
    if len(rgb) == 432:
        r, g, b = [sum(rgb[k::3]) / 144 for k in range(3)]
        labels.append(
            "baixa luminosidade"
            if (r + g + b) / 3 < 90
            else "alta luminosidade"
            if (r + g + b) / 3 > 180
            else "luz média"
        )
        labels.append(
            "tons quentes"
            if r - b > 25
            else "tons frios"
            if b - r > 25
            else "tons neutros"
        )
print(json.dumps(dict(observed=labels, metadata=meta)))

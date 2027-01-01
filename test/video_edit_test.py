"""FFmpeg real, codificador substituto e intervalos nas bordas da grade LTX."""
import os
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch
import importlib.util

here = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(here / "packages/agent-service/creation"))
import video_edit as edit


def ff(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-n", *map(str, args)], check=True)


def info(file):
    return json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_streams", "-count_frames", "-of", "json", file]
    ))


def verify_invalid(*args):
    try:
        edit.window(*args)
    except ValueError:
        return
    raise AssertionError(args)


for length in (25, 43, 48, 49, 96, 145, 2160):
    for size in range(8, min(length, 96) + 1):
        for start in (0, 1, 8, 25, 26, length // 2, length - size):
            if start + size > length:
                continue
            left, count, args, offset = edit.window("retake", length, start, size)
            assert left + offset == start and count >= offset + size and count % 8 == 1
            first, end = int(args[1]), int(args[3])
            assert 0 <= first < end <= 1 + (count - 1) // 8
            assert max(0, first * 8 - 7) <= offset and (end - 1) * 8 >= offset + size - 1

for args in (
    ("retake", 49, 45, 8), ("retake", 200, 8, 97), ("retake", 49, -1, 8),
    ("extend", 24, 0, 8), ("extend", 2160, 0, 8), ("extend", 40, 0, 10),
    ("extend", 40, 3, 8), ("wrong", 48, 0, 8),
):
    verify_invalid(*args)


def samples(file):
    return subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", file, "-map", "0:a", "-c:a", "copy", "-f", "adts", "-"]
    )


def simulate(op, model, prompt, seed, flags):
    assert not any(s["codec_type"] == "audio" for s in info("context.mp4")["streams"])
    effect = "negate"
    if op == "extend":
        assert flags[0] == "--extend-frames"
        effect += f",tpad=stop_mode=clone:stop={8*int(flags[1])}"
    ff("-i", "context.mp4", "-vf", effect, "-qp", 0, "-c:v", "libx264", "generated.mp4")


original = Path.cwd()
with tempfile.TemporaryDirectory() as base:
    root = Path(base)
    source = root / "input.mp4"
    ff("-f", "lavfi", "-i", "testsrc2=duration=2:size=128x192:rate=24",
       "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo:d=2", "-c:a", "aac", "-c:v", "libx264", source)
    for action, first, count in (("retake", 0, 9), ("retake", 7, 17), ("retake", 32, 16),
                                 ("retake", 0, 48), ("extend", 0, 24)):
        with tempfile.TemporaryDirectory(dir=root) as stage, patch.object(edit, "generate", simulate):
            try:
                os.chdir(stage)
                seen = []
                req = dict(files={"clip": str(source)}, engine=action, seed=1, prompt="test",
                           start=first, frames=count)
                # The same composite used after MLX must protect real decoded samples.
                masked = first == 7 and importlib.util.find_spec("numpy") and importlib.util.find_spec("PIL")
                if masked:
                    req["selection"] = dict(
                        width=128,height=192,start=first,frames=count,feather=2,margin=0,invert=False,
                        strokes=[dict(tool="box",radius=.01,protect=False,
                                      keys=[dict(at=first,points=[[.1,.1],[.6,.7]]),
                                            dict(at=first+10,points=[[.2,.1],[.7,.7]])]),
                                 dict(tool="brush",radius=.05,protect=True,
                                      keys=[dict(at=first,points=[[.4,.25],[.4,.5]])])])
                edit.render(req, root, "ffmpeg", ff, info, lambda label, file: seen.append(file))
                expected = ["context.mp4","model.mp4"]
                if masked:
                    expected.append("mask-review.json")
                    report=json.loads(Path("mask-review.json").read_text())
                    assert report["protected"] and report["audioPreserved"] and report["changed"] == list(range(first,first+count))
                assert seen == expected + ["patch.mp4","take.mp4"]
                assert edit.geometry(info("take.mp4")) == (48 + (count if action == "extend" else 0), 128, 192)
                assert samples("take.mp4") == samples(source)
            finally:
                os.chdir(original)
print("retake, extend, audio, protected frame hashes, bounds OK")

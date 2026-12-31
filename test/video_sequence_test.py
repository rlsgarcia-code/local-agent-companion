from pathlib import Path
from fractions import Fraction
import json
import os
import shutil
import subprocess
import sys
import tempfile
from unittest.mock import patch

repo = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(repo / "packages/agent-service/creation"))
import video_sequence as seq

root = repo
ffmpeg = "ffmpeg"
probe = "ffprobe"


for block in (4, 8):
    for count in range(8, 2161, block):
        parts = list(seq.windows(count, block))
        assert len(parts) == (count + 119) // 120
        assert parts[0][0] == 0 and parts[-1][1] == count
        assert all(a == b for (_, a), (b, _) in zip(parts, parts[1:]))
        lengths = [b - a for a, b in parts]
        assert all(n <= 120 and n % block == 0 for n in lengths)
        assert max(lengths) - min(lengths) <= block
assert list(seq.windows(144)) == [(0, 72), (72, 144)]
assert len(list(seq.windows(2160))) == 18


def ff(*args):
    subprocess.run(
        [ffmpeg, "-nostdin", "-v", "error", "-n", *map(str, args)], check=True
    )


def info(p):
    return json.loads(
        subprocess.check_output(
            [
                probe,
                "-v",
                "error",
                "-count_frames",
                "-show_streams",
                "-of",
                "json",
                str(p),
            ]
        )
    )


def raw(p):
    return subprocess.check_output(
        [
            ffmpeg,
            "-v",
            "error",
            "-i",
            str(p),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gray",
            "pipe:1",
        ]
    )


# Exercise the actual FFmpeg path with a controlled model double.
with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as assets:
    os.chdir(tmp)
    path = Path.cwd()
    ff(
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=128x128:r=24",
        "-frames:v",
        169,
        "-crf",
        10,
        "guide.mp4",
    )
    ff("-i", "guide.mp4", "-frames:v", 1, "start.png")
    os.link("start.png", Path(assets, "start.png"))
    os.link("guide.mp4", Path(assets, "guide.mp4"))
    request = dict(
        engine="ltx",
        frames=168,
        prompt="A continuous shot.",
        segmentPrompts=["First camera angle", "Second camera angle"],
        seed=2147483647,
        width=128,
        height=128,
        files=dict(base=str(Path(assets, "start.png")), guide=str(Path(assets, "guide.mp4"))),
    )
    actual = subprocess.run
    history = []

    def child(args, **kw):
        if args[0] != sys.executable:
            return actual(args, **kw)
        r = json.loads(kw["input"])
        i = len(history)
        history.append(r["seed"])
        assert "segmentPrompts" not in r
        assert r["controlDigest"] == seq.digest(Path(r["files"]["guide"]))
        assert r["prompt"] == request["segmentPrompts"][int(r["seed"] == 0)]
        assert r["frames"] in (88, 80) and r["sequencePart"]
        if i == 1:
            raise InterruptedError()
        local = kw["cwd"]
        (local / "control.json").write_text(json.dumps({"guide": r["controlDigest"]}))
        if r["seed"] == 0:
            assert (
                Path(r["files"]["base"]).read_bytes()
                == Path("guard-01.png").read_bytes()
            )
        ff("-i", r["files"]["guide"], "-c", "copy", local / "model.mp4")
        ff(
            "-i",
            local / "model.mp4",
            "-frames:v",
            r["frames"],
            "-crf",
            14,
            local / "take.mp4",
        )

    with patch("subprocess.run", child):
        try:
            seq.render(request, root, ff, info, lambda *x: None)
        except InterruptedError:
            pass
        assert history == [2147483647, 0] and not Path("take.mp4").exists()
        seq.render(request, root, ff, info, lambda *x: None)
        assert history == [2147483647, 0, 0]
        a, b = raw("take.mp4"), raw("guide.mp4")
        assert len(a) == 168 * 128 * 128
        assert sum(abs(x - y) for x, y in zip(a, b)) / len(a) < 2
        print("guide, guard, resume, fps, frame count OK", flush=True)
        Path("take.mp4").unlink()
        Path("part-01.mp4").write_bytes(b"corrupt")
        seq.render(request, root, ff, info, lambda *x: None)
        assert history[-2:] == [2147483647, 0]
        print("corrupted prefix regenerated OK")
        Path("take.mp4").unlink()
        request["segmentPrompts"][1] = "New direction"
        seq.render(request, root, ff, info, lambda *x: None)
        assert history == [2147483647, 0, 0, 2147483647, 0, 0]
        summary = json.loads(Path("sequence.json").read_text())
        assert [p["prompt"] for p in summary["parts"]] == request["segmentPrompts"]
        a, b = summary["parts"]
        assert summary["continuity"]["review"] == "pending"
        assert [j["frame"] for j in summary["continuity"]["joins"]] == [b["start"]]
        assert (a["controlStart"], a["controlStop"]) == (0, 89)
        assert (b["controlStart"], b["controlStop"]) == (88, 169)
        assert a["transition"] == b["initial"]
        assert summary["inputs"]["guide"] == seq.digest(Path("guide.mp4"))
        assert a["control"] != b["control"]
        assert all(x["inference"]["guide"] == x["control"] for x in (a, b))
        assert summary["output"] == seq.digest(Path("take.mp4"))
        Path("take.mp4").unlink()
        marker = Path("part-02.json")
        corrupt = json.loads(marker.read_text())
        corrupt["inference"]["guide"] = a["control"]
        marker.write_text(json.dumps(corrupt))
        n = len(history)
        seq.render(request, root, ff, info, lambda *x: None)
        assert history[n:] == [0]
        assert json.loads(marker.read_text())["inference"]["guide"] == b["control"]
        print("divergent guide receipt regenerated OK")
        del request["segmentPrompts"]

    # Same framing and blocking on return. Keep the previous guard for the
    # start while guiding the end with the original, authorized reference.
    import numpy as np

    a = np.zeros(4096, dtype=np.uint8)
    a[:1000] = 255
    b = np.roll(a, 2000)
    assert seq.matches(a, a) and not seq.matches(a, b)
    assert not seq.matches(a * 0, a * 0)
    assert not seq.matches(a, a // 2)
    root = Path(assets)
    (root / "bin").mkdir()
    (root / "bin/ffmpeg").symlink_to(shutil.which("ffmpeg"))
    sample = seq.guide_boundaries(root, "guide.mp4", list(seq.windows(168)))
    assert sample.shape == (3, 4096) and sample[0].std() > 0
    request.update(cameraSource="fixed", segmentPrompts=["Repeat", "Repeat"])
    Path("take.mp4").unlink()

    def recurring(args, **kw):
        if args[0] != sys.executable:
            return actual(args, **kw)
        job = json.loads(kw["input"])
        ref = job.get("continuityReference")
        if job["seed"] == 0:
            assert ref == request["files"]["base"]
            assert Path(job["files"]["base"]).name == "guard-01.png"
        else:
            assert not ref
        child(args, **kw)
        if ref:
            data = dict(guide=job["controlDigest"], reference=dict(frame=80, sha256=seq.digest(Path(ref))))
            (kw["cwd"] / "control.json").write_text(json.dumps(data))

    with patch.object(seq, "guide_boundaries", return_value=[a,b,a]), patch("subprocess.run", recurring):
        seq.render(request, root, ff, info, lambda *x: None)
        assert json.loads(marker.read_text())["reference"]["frame"] == 0
        Path("take.mp4").unlink()
        state = json.loads(marker.read_text())
        state["inference"].pop("reference")
        marker.write_text(json.dumps(state))
        n = len(history)
        seq.render(request, root, ff, info, lambda *x: None)
        assert history[n:] == [0]
    print("Recurring guide, original identity and verified resume OK")
    del request["segmentPrompts"]

    # Largest output set. Simulate only the model, not packaging or time stamps.
    Path("take.mp4").unlink()
    ff("-i", "guide.mp4", "-frames:v", 121, "-c:v", "copy", "native.mp4")
    ff("-i", "native.mp4", "-frames:v", 120, "-crf", 14, "trim.mp4")
    request.update(engine="wan", frames=2160, files={})
    outputs = []

    def wan(args, **kw):
        if args[0] != sys.executable:
            return actual(args, **kw)
        inputs = json.loads(kw["input"])
        assert inputs["frames"] == 120 and inputs["prompt"] == request["prompt"]
        n = len(outputs)
        if n:
            assert Path(inputs["files"]["base"]).name == f"guard-{n:02}.png"
        else:
            assert inputs["files"] == {}
        os.link("native.mp4", kw["cwd"] / "model.mp4")
        os.link("trim.mp4", kw["cwd"] / "take.mp4")

    with patch("subprocess.run", wan):
        seq.render(request, root, ff, info, lambda title, p: outputs.append(p))
    assert len(outputs) == 20 and outputs[-1] == "take.mp4"
    assert Fraction(info("take.mp4")["streams"][0]["duration"]) == 90
    print("90 seconds / 18 windows / 2160 frames OK")

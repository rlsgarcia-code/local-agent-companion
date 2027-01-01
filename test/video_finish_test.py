"""Mac offline proof with real FFmpeg, known protected samples and three non-musical clicks."""

from pathlib import Path
import hashlib
import json
import os
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "packages/agent-service/creation"))
import video_finish as worker


def ff(*args):
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-n", *map(str, args)], check=True
    )


def info(path):
    return json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-loglevel",
                "error",
                "-count_frames",
                "-show_streams",
                "-of",
                "json",
                path,
            ]
        )
    )


def fingerprint(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(source, folder, operation, **params):
    files = {"clip": str(source)}
    masked=params.pop("masked",False)
    settings = dict(operation=operation, **params)
    req = dict(start=0, frames=72, width=192, height=128, files=files, finish=settings)
    if operation in ("timing", "erase", "light", "overlay"):
        req.update(region=[[0, 0, 0.25, 0.25]])
    if operation in ("erase", "overlay", "light", "palette"):
        req.update(start=48, frames=24)
    if operation == "light":
        settings.update(destination=[0.5, 0.5])
    if operation == "overlay":
        files["replacement"] = str(folder / "sample.png")
    if operation == "palette":
        files["style"] = str(folder / "sample.png")
    if operation == "timing":
        files["audio"] = str(folder / "pulses.wav")
    if operation == "trajectory":
        settings["points"] = [[0.1, 0.5], [0.5, 0.25], [0.8, 0.8]]
    if operation == "delivery":
        req.update(width=256, height=448)
    if masked:
        req.pop("region")
        settings.pop("destination",None)
        req["selection"] = dict(
            width=192,height=128,start=48,frames=24,feather=3,margin=2,invert=False,
            strokes=[
                dict(tool="box",protect=False,radius=.05,keys=[
                    dict(at=48,points=[[.1,.1],[.4,.6]]),
                    dict(at=71,points=[[.4,.2],[.7,.7]])
                ]),
                dict(tool="brush",protect=True,radius=.03,keys=[dict(at=48,points=[[.25,.1],[.25,.5]])]),
            ]
        )
    with tempfile.TemporaryDirectory(dir=folder) as session:
        os.chdir(session)
        try:
            worker.render(req, "ffmpeg", ff, info, lambda *_: None)
            report = json.loads(Path("review.json").read_text())
            assert report["sha256"] == fingerprint(Path("take.mp4"))
            assert report["sources"]["clip"] == fingerprint(source)
            if masked:
                assert report["marks"]==2 and report["verifiedProtectedPixels"]
            assert report["frames"] == 72 and report["artisticReview"] == "pending"
            if operation == "delivery":
                assert worker.geometry(info("take.mp4")) == (72, 256, 448)
            else:
                assert report["verifiedProtectedPixels"]
            if operation != "trajectory":
                assert report["audio"] and "SHA256=" in report["audio"]
            if operation == "timing":
                assert report["events"] == [12, 36, 60]
                assert report["changed"] == (
                    [60] if settings["event"] == "last" else [12, 36, 60]
                )
            if operation in ("erase", "light", "overlay", "palette"):
                assert report["changed"] == list(range(48, 72))
            print(operation, settings.get("event", ""), "OK")
        finally:
            os.chdir(folder)


start = Path.cwd()
with tempfile.TemporaryDirectory() as td:
    folder = Path(td)
    try:
        os.chdir(folder)
        ff(
            "-f",
            "lavfi",
            "-i",
            r"aevalsrc=if(lt(mod(n+24000\,48000)\,10)\,0.8\,0):s=48000:d=4",
            "pulses.wav",
        )
        source = folder / "event.mp4"
        ff(
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=192x128:duration=3:rate=24",
            "-i",
            "pulses.wav",
            "-t",
            3,
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            source,
        )
        ff("-f", "lavfi", "-i", "color=red:size=192x128", "-frames:v", 1, "sample.png")
        ff(
            "-f",
            "lavfi",
            "-i",
            "color=blue:size=192x128",
            "-frames:v",
            1,
            "arrival.png",
        )
        shot = dict(
            files=dict(
                base=str(folder / "sample.png"), endFrame=str(folder / "arrival.png")
            ),
            width=192,
            height=128,
            frames=48,
            cutAt=24,
            strength=0,
        )
        worker.storyboard(shot, ff, info, lambda *_: None)
        assert json.loads(Path("cut.json").read_text())["cutAt"] == 24
        data = worker.calls(
            "ffmpeg",
            "take.mp4",
            "-vf",
            "scale=1:1",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
        )
        assert len(data) == 48 * 3
        assert all(data[i * 3] > 200 and data[i * 3 + 2] < 40 for i in range(24))
        assert all(data[i * 3] < 40 and data[i * 3 + 2] > 200 for i in range(24, 48))
        print("cut · 24+24 OK")
        initial = fingerprint(source)
        for operation in [
            "erase",
            "overlay",
            "light",
            "palette",
            "trajectory",
            "delivery",
        ]:
            verify(source, folder, operation)
        for op in ("light","erase","overlay"):
            verify(source,folder,op,masked=True)
        for event in ["all", "last"]:
            verify(source, folder, "timing", event=event)
        assert fingerprint(source) == initial
    finally:
        os.chdir(start)

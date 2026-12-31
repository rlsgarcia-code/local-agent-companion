"""Two isolated passes. A shared frame does not make spatial conditioning simultaneous."""

from pathlib import Path
import json
import subprocess
import sys

from video_sequence import verify, digest, review_joins


def render(request, root, ffmpeg, ff, info, output):
    files = request["files"]
    at, frames = request["handoffAt"], request["frames"]
    # Reuse the exact grants checked by the job. Never expose audio or a wider interval.
    stream = next(
        s for s in info(files["guide"])["streams"] if s["codec_type"] == "video"
    )
    if int(stream["nb_read_frames"]) not in (frames, frames + 1):
        raise ValueError("Confira a duração autorizada.")
    verify(Path(files["guide"]), int(stream["nb_read_frames"]), request, info)
    ff(
        "-i",
        files["guide"],
        "-vf",
        f"trim=end_frame={at+1},setpts=N/(24*TB)",
        "-an",
        "-c:v",
        "libx264",
        "-qp",
        0,
        "control.mp4",
    )
    verify(Path("control.mp4"), at + 1, request, info)
    output("Sinal até a emenda", "control.mp4")
    root_files = Path.cwd()
    report = dict(
        transition=at,
        fps=24,
        frames=frames,
        sourceGuide=digest(Path(files["guide"])),
        sourceInterval=[0, at + 1],
        guideAppliedAfterHandoff=False,
        concession=request["brief"]["concession"],
        review="pending",
        passes=[],
    )
    for i, (a, b) in enumerate(((0, at + 1), (at, frames))):
        folder = Path(f"pass-{i}")
        folder.mkdir()
        child = {
            k: v
            for k, v in request.items()
            if k
            not in (
                "handoffAt",
                "handoffPrompts",
                "brief",
                "inputs",
                "cameraSource",
                "controlStrength",
                "roles",
                "adapterScale",
            )
        }
        if i == 0:
            child["files"] = dict(
                base=files["base"], guide=str(root_files / "control.mp4")
            )
            child.update(
                {
                    k: request[k]
                    for k in (
                        "cameraSource",
                        "controlStrength",
                        "roles",
                        "adapterScale",
                    )
                    if k in request
                }
            )
            child["controlDigest"] = digest(Path("control.mp4"))
        else:
            child["files"] = dict(
                base=str(root_files / "exit.png"), endFrame=files["endFrame"]
            )
        child.update(
            prompt=request["handoffPrompts"][i],
            frames=b - a,
            seed=(request["seed"] + i) % 2**31,
        )
        subprocess.run(
            [
                sys.executable,
                "-IBu",
                str(Path(__file__).with_name("worker.py")),
                str(root),
            ],
            cwd=folder,
            input=json.dumps(child),
            text=True,
            check=True,
        )
        name = f"pass-{i}.mp4"
        (folder / "take.mp4").replace(name)
        verify(Path(name), b - a, request, info)
        output("Passe com guia" if not i else "Passe com destino", name)
        entry = dict(
            start=a,
            stop=b,
            seed=child["seed"],
            prompt=child["prompt"],
            video=digest(Path(name)),
        )
        if not i:
            receipt = json.loads((folder / "control.json").read_text())
            if receipt["guide"] != child["controlDigest"]:
                raise ValueError("O guia da primeira passagem mudou.")
            entry["inference"] = receipt
            ff("-i", name, "-vf", f"select=eq(n\\,{at})", "-frames:v", 1, "exit.png")
            output("Quadro compartilhado", "exit.png")
        for result in json.loads((folder / "complete.json").read_text()):
            if result["file"] == "take.mp4":
                continue
            target = f'{i}-{result["file"]}'
            (folder / result["file"]).replace(target)
            output(f"{i+1} · {result['title']}", target)
        report["passes"].append(entry)
    # Omit the duplicate first frame of pass 2.
    ff(
        "-i",
        "pass-0.mp4",
        "-i",
        "pass-1.mp4",
        "-filter_complex",
        "[0:v]setpts=N/(24*TB)[a];[1:v]trim=start_frame=1,setpts=N/(24*TB)[b];[a][b]concat=n=2:v=1:a=0[v]",
        "-map",
        "[v]",
        "-an",
        "-c:v",
        "libx264",
        "-qp",
        0,
        "take.mp4",
    )
    verify(Path("take.mp4"), frames, request, info)
    report.update(
        continuity=review_joins(ff, [at + 1], frames),
        transitionImage=digest(Path("exit.png")),
        final=digest(Path("take.mp4")),
    )
    Path("handoff.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    output("Emenda · papéis e concessão", "handoff.json")
    output("Prévia em etapas", "take.mp4")

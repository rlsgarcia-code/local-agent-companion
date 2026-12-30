"""Provision a local profile from an explicitly selected directory of weights."""

import hashlib
import re
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from uuid import uuid4

assets = Path(__file__).resolve().parent
root = Path(sys.argv[1]).resolve()
config = json.load(sys.stdin)
manifest = json.loads((assets / "models.json").read_bytes())
origin = Path(config["source"]).resolve()
env = config["env"]
lock = assets / "locks" / (env + ".txt")
assert lock.parent == assets / "locks" and lock.is_file()
root.mkdir(parents=True, exist_ok=True, mode=0o700)


def verify(path, stamp):
    if path.stat().st_size != stamp[0]:
        return False
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest() == stamp[1]


def install(name):
    folder = root / "weights" / name
    folder.parent.mkdir(exist_ok=True)
    backup = folder.with_suffix(".previous")
    if backup.exists() and not folder.exists():
        backup.rename(folder)
    for old in folder.parent.glob(".pending-" + name + "-*"):
        shutil.rmtree(old, ignore_errors=True)
    temp = folder.parent / (".pending-" + name + "-" + str(uuid4()))
    temp.mkdir(mode=0o700)
    try:
        for rel, stamp in manifest[name].items():
            local = folder / rel
            src = (
                local
                if local.is_file() and verify(local, stamp)
                else origin / name / rel
            )
            if (
                not src.is_file()
                or not src.resolve().is_relative_to(origin)
                and src != local
            ):
                raise ValueError(f"Falta o arquivo {name}/{rel}")
            dest = temp / rel
            dest.parent.mkdir(exist_ok=True, parents=True)
            print("Conferindo " + name + "/" + rel, flush=True)
            shutil.copyfile(src, dest)
            if not verify(dest, stamp):
                raise ValueError(f"Revisão incompatível em {name}/{rel}")

        if folder.exists():
            if backup.exists():
                shutil.rmtree(backup)
            folder.rename(backup)
        try:
            temp.rename(folder)
        except BaseException:
            if backup.exists():
                backup.rename(folder)
            raise
    finally:
        shutil.rmtree(temp, ignore_errors=True)
    if backup.exists():
        shutil.rmtree(backup)


required = sum(
    stamp[0] for model in config["models"] for stamp in manifest[model].values()
)
if shutil.disk_usage(root).free < required + 2 * 1024**3:
    raise ValueError(
        "Espaço insuficiente para preparar o perfil. A versão instalada está preservada."
    )

bin_dir = root / "bin"
bin_dir.mkdir(exist_ok=True)
for app in ("ffmpeg", "ffprobe"):
    path = bin_dir / app
    if not path.exists():
        path.symlink_to("/opt/homebrew/bin/" + app)
    subprocess.run([str(path), "-version"], check=True, stdout=subprocess.DEVNULL)
profiles = root / "env"
profiles.mkdir(exist_ok=True)
live = profiles / env
backup = profiles / (env + ".previous")
if not live.exists() and backup.exists():
    backup.rename(live)
temp = profiles / (".building-" + env)
shutil.rmtree(temp, ignore_errors=True)
python = temp / "bin/python"
uv = next(
    (
        p
        for p in ("/opt/homebrew/bin/uv", str(Path.home() / ".local/bin/uv"))
        if Path(p).exists()
    ),
    None,
)
if not uv:
    raise ValueError("Instale uv e Python 3.12.")
if not shutil.which("ffmpeg", path=str(bin_dir)):
    raise ValueError("Instale FFmpeg.")
if not re.fullmatch(r"[0-9a-f]{64}", config["revision"]):
    raise ValueError("Falta a revisão do motor.")
print("Conferindo dependências · " + env, flush=True)
subprocess.run(
    [uv, "venv", "--relocatable", "--python", sys.executable, python.parent.parent],
    check=True,
)
subprocess.run(
    [uv, "pip", "install", "--python", python, "--no-deps", "-r", lock], check=True
)
subprocess.run([python, "-IB", "-c", "import " + config["check"]], check=True)
for name in config["models"]:
    install(name)
if backup.exists():
    shutil.rmtree(backup)
# Different models can share one environment. A revision includes the lock
# and the manifest entries, so stale stamps cannot activate changed profiles.
if live.exists():
    for stamp in live.glob("ready-*"):
        if stamp.is_file() and re.fullmatch("ready-[a-f0-9]{64}", stamp.name):
            (temp / stamp.name).touch()
    live.rename(backup)
try:
    temp.rename(live)
    subprocess.run(
        [live / "bin/python", "-IB", "-c", "import " + config["check"]], check=True
    )
    (live / ("ready-" + config["revision"])).touch()
except BaseException:
    shutil.rmtree(live, ignore_errors=True)
    if backup.exists():
        backup.rename(live)
    raise

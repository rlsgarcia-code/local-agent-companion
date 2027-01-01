"""Offline, box-seeded foreground selection. Return editable vector keys, never media paths."""

import json
import subprocess
import sys
from pathlib import Path
from PIL import Image

import cv2 as cv
import numpy as np


class Lost(ValueError):
    """The current frame needs a human correction."""


def outline(mask, previous=None):
    contours, _ = cv.findContours(mask, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)
    if not contours:
        raise Lost("Nenhum objeto separado do fundo.")
    contour = max(contours, key=cv.contourArea)
    area = cv.contourArea(contour)
    if area < 24 or area < 0.72 * np.count_nonzero(mask):
        raise Lost("Enquadre apenas um objeto com uma pequena borda de fundo.")
    # Same winding, spacing and phase on each key, for linear interpolation.
    ring = np.vstack((contour[:, 0], contour[0, 0]))
    dist = np.r_[0.0, np.linalg.norm(np.diff(ring, axis=0), axis=1).cumsum()]
    samples = np.linspace(0, dist[-1], 40, endpoint=False)
    points = np.stack([np.interp(samples, dist, axis) for axis in ring.T], axis=1)
    if previous is not None:
        offset = min(
            range(len(points)), key=lambda k: np.square(np.roll(points, k, axis=0) - previous).sum()
        )
        points = np.roll(points, offset, axis=0)
    return points


def isolate(image, box, prior=None):
    x, y, w, h = box
    if min(w, h) < 7 or w * h > image.shape[0] * image.shape[1] * 0.97:
        raise Lost("Inclua o objeto inteiro e um pouco de fundo na caixa.")
    labels = np.zeros(image.shape[:2], np.uint8)
    labels[y : y + h, x : x + w] = cv.GC_PR_FGD
    if prior is not None:
        labels[y : y + h, x : x + w] = cv.GC_PR_BGD
        labels[prior > 0] = cv.GC_PR_FGD
    try:
        cv.grabCut(image, labels, None, None, None, 3 if prior is None else 2, cv.GC_INIT_WITH_MASK)
    except cv.error as exc:
        raise Lost("Não foi possível distinguir o contorno.") from exc
    fg = (labels & 1).astype(np.uint8)
    if fg.sum() < 24 or fg.sum() > 0.98 * w * h:
        raise Lost("Contorno incerto. Ajuste a caixa ou use o laço.")
    if prior is not None:
        union = np.count_nonzero(fg | prior)
        if np.count_nonzero(fg & prior) < 0.52 * union:
            raise Lost("Contorno divergente.")
    return fg


def propagate(old, new, mask):
    height, width = mask.shape
    x, y, w, h = cv.boundingRect(mask)
    pad = min(48, max(8, max(w, h) // 2))
    left, top = max(0, x - pad), max(0, y - pad)
    window = new[top : y + h + pad, left : x + w + pad]
    template = old[y : y + h, x : x + w]
    if template.std(axis=(0, 1)).max() < 3:
        raise Lost("Sem textura.")
    scores = cv.matchTemplate(window, template, cv.TM_SQDIFF)
    error, _, (u, v), _ = cv.minMaxLoc(scores)
    if error > 38**2 * template.size:
        raise Lost("Corte ou oclusão.")
    scores[max(0, v - 3) : v + 4, max(0, u - 3) : u + 4] = np.inf
    if scores.min() < error * 1.15 + template.size:
        raise Lost("Posição ambígua.")
    x2, y2 = left + u, top + v
    prior = np.zeros_like(mask)
    prior[y2 : y2 + h, x2 : x2 + w] = mask[y : y + h, x : x + w]
    border = max(3, min(w, h) // 4)
    a, b = max(0, x2 - border), max(0, y2 - border)
    box = a, b, min(width, x2 + w + border) - a, min(height, y2 + h + border) - b
    return isolate(new, box, prior)


def track(images, box, start, direction):
    keys = []
    previous = None
    for i, image in enumerate(images):
        height, width = image.shape[:2]
        scale = np.array([width - 1, height - 1])
        at = start + i * direction
        try:
            if i == 0:
                (x, y), (u, v) = np.rint(np.array(box) * scale).astype(int)
                mask = isolate(image, (int(x), int(y), int(u - x + 1), int(v - y + 1)))
            else:
                mask = propagate(old, image, mask)
            previous = outline(mask, previous)
        except Lost as exc:
            return {"keys": keys, "issue": at, "detail": str(exc)}
        keys.append({"at": at, "points": (previous / scale).round(6).tolist()})
        old = image
    return {"keys": keys}


def read_frames(ffmpeg, path, kind, params):
    if kind == "image":
        with Image.open(path) as img:
            img.thumbnail((768, 768))
            yield np.asarray(img.convert("RGB"))
        return
    start, end = sorted([params["at"], params["until"]])
    ratio = min(1, 640 / max(params["width"], params["height"]))
    w, h = [max(1, round(params[k] * ratio)) for k in ("width", "height")]
    filt = f"trim=start_frame={start}:end_frame={end + 1},scale={w}:{h}"
    raw = subprocess.check_output(
        [
            ffmpeg,
            "-nostdin",
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            path,
            "-map",
            "0:v:0",
            "-vf",
            filt,
            "-an",
            "-fps_mode",
            "passthrough",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "pipe:1",
        ],
        timeout=18,
    )
    frames = np.frombuffer(raw, np.uint8).reshape(end - start + 1, h, w, 3)
    yield from frames if start == params["at"] else frames[::-1]


if __name__ == "__main__":
    cv.setNumThreads(1)
    cv.setRNGSeed(0)
    root, source, kind, request = sys.argv[1:]
    data = json.loads(request)
    direction = 1 if data["until"] >= data["at"] else -1
    print(
        json.dumps(
            track(
                read_frames(Path(root) / "bin" / "ffmpeg", source, kind, data),
                data["box"],
                data["at"],
                direction,
            )
        )
    )

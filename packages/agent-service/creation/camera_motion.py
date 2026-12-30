"""Estimate only global 2D translation, never copy reference pixels to the take."""

import json
from pathlib import Path

import cv2
import numpy as np


def track(clip, base, width, height, frames):
    stream = cv2.VideoCapture(str(clip))
    positions = [(0.0, 0.0)]
    reliable = 0
    try:
        previous = None
        for _ in range(frames):
            ok, frame = stream.read()
            if not ok:
                raise ValueError(
                    "A referência é mais curta que o intervalo selecionado."
                )
            current = cv2.cvtColor(cv2.resize(frame, (320, 192)), cv2.COLOR_BGR2GRAY)
            if previous is not None:
                delta = translation(previous, current)
                if delta is not None:
                    reliable += 1
                dx, dy = delta if delta is not None else (0, 0)
                x, y = positions[-1]
                positions.append((x + dx / 320, y + dy / 192))
            previous = current
    finally:
        stream.release()
    if reliable * 2 < frames - 1:
        raise ValueError(
            "Poucos pontos em comum para determinar a câmera. Escolha outro trecho."
        )
    offsets = np.asarray(positions) * [width, height]
    zoom = 1 + 2 * np.max(np.abs(positions))
    if zoom > 2:
        raise ValueError("A trajetória exige recorte maior que 2×. Reduza o intervalo.")
    Path("camera.json").write_text(
        json.dumps(
            dict(fps=24, zoom=zoom, translations=offsets.tolist(), valid=reliable)
        )
    )
    image = cv2.imread(str(base))
    if image is None:
        raise ValueError("Confira o quadro inicial.")
    ih, iw = image.shape[:2]
    scale = max(width / iw, height / ih) * zoom
    writer = cv2.VideoWriter(
        "take.mp4", cv2.VideoWriter_fourcc(*"avc1"), 24, (width, height)
    )
    try:
        if not writer.isOpened():
            raise ValueError("O perfil requer um codificador H.264.")
        for x, y in offsets:
            matrix = np.array(
                [
                    [scale, 0, (width - iw * scale) / 2 + x],
                    [0, scale, (height - ih * scale) / 2 + y],
                ]
            )
            writer.write(
                cv2.warpAffine(
                    image, matrix, (width, height), borderMode=cv2.BORDER_REPLICATE
                )
            )
    finally:
        writer.release()


def translation(previous, current):
    corners = cv2.goodFeaturesToTrack(previous, 180, 0.015, 6)
    if corners is None or len(corners) < 12:
        return None
    updated, status, _ = cv2.calcOpticalFlowPyrLK(previous, current, corners, None)
    if updated is None:
        return None
    valid = status.ravel() == 1
    if valid.sum() < 12:
        return None
    shifts = (updated - corners)[valid, 0, :]
    median = np.median(shifts, axis=0)
    support = np.linalg.norm(shifts - median, axis=1) < 2
    if support.mean() < 0.6:
        return None
    return np.median(shifts[support], axis=0)

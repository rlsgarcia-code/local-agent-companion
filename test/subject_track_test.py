"""Run in Companion's offline SD environment on the Mac."""

import sys
import unittest
from pathlib import Path

import cv2 as cv
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "packages/agent-service/creation"))
from subject_track import track
from edit_mask import raster


def scene(i):
    rgb = np.full((128, 192, 3), (12, 21, 37), np.uint8)
    cv.ellipse(rgb, (44 + i * 3, 60), (20 + i // 3, 17), 0, 0, 360, (238, 146, 39), -1)
    cv.circle(rgb, (41 + i * 3, 56), 4, (255, 255, 255), -1)
    return rgb


class SubjectTrackTest(unittest.TestCase):
    def setUp(self):
        cv.setNumThreads(1)
        cv.setRNGSeed(0)
        self.box = [[0.06, 0.23], [0.39, 0.71]]

    def test_deforming_subject_and_mask(self):
        frames = [scene(i) for i in range(16)]
        result = track(frames, self.box, 8, 1)
        self.assertNotIn("issue", result)
        stroke = dict(tool="lasso", keys=result["keys"], protect=False)
        self.assertEqual(len(stroke["keys"]), 16)
        selection = dict(
            width=192,
            height=128,
            strokes=[stroke],
            invert=False,
            margin=0,
            feather=0,
            start=8,
            frames=16,
        )
        for i, rgb in enumerate(frames):
            mask = np.asarray(raster(selection, 8 + i, (192, 128))) > 0
            truth = rgb[:, :, 0] > 100
            self.assertGreater(np.sum(mask & truth) / np.sum(mask | truth), 0.96)
        self.assertGreater(
            np.ptp(np.array(stroke["keys"][-1]["points"])[:, 0]),
            np.ptp(np.array(stroke["keys"][0]["points"])[:, 0]),
        )

    def test_stop_on_occlusion_and_keep_previous_keys(self):
        out = track([scene(0), scene(1), np.zeros_like(scene(2))], self.box, 11, -1)
        self.assertEqual(out["issue"], 9)
        self.assertEqual([key["at"] for key in out["keys"]], [11, 10])

    def test_blank_image_is_not_a_mask(self):
        result = track([np.zeros_like(scene(0))], self.box, 0, 1)
        self.assertEqual(result["keys"], [])
        self.assertEqual(result["issue"], 0)


if __name__ == "__main__":
    unittest.main()

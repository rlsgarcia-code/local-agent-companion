"""Run in the same environment used by the local finishing profile."""

import sys
import unittest
from pathlib import Path

from PIL import Image
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "packages/agent-service/creation"))
import edit_mask


def area(a, b, protect=False):
    return dict(tool="box", protect=protect, radius=0.02, keys=[dict(at=8, points=[a, b])])


def recipe(*strokes):
    return dict(
        start=8,
        frames=16,
        width=128,
        height=128,
        usage="edit",
        strokes=list(strokes),
        feather=0,
        margin=0,
        invert=False,
    )


class TestMask(unittest.TestCase):
    def test_motion_protection_and_timing(self):
        moving = area([0, 0.1], [0.3, 0.9])
        moving["keys"].append(dict(at=18, points=[[0.5, 0.1], [0.8, 0.9]]))
        mask = recipe(moving, area([0.41, 0], [0.47, 1], True))
        self.assertEqual(edit_mask.points_at(moving, 13)[0][0], 0.25)
        for frame in (7, 24):
            self.assertIsNone(edit_mask.raster(mask, frame, (128, 128)).getbbox())
        mask.update(margin=3, feather=6)
        alpha = edit_mask.raster(mask, 13, (128, 128))
        self.assertEqual(alpha.getpixel((55, 65)), 0)
        self.assertEqual(alpha.getpixel((0, 20)), 0)
        self.assertGreater(alpha.getpixel((43, 70)), 0)
        mask.update(invert=True)
        matte = edit_mask.raster(mask, 13, (128, 128))
        self.assertEqual(matte.getpixel((55, 65)), 0)
        self.assertGreater(matte.getpixel((2, 3)), 0)
        with self.assertRaises(ValueError):
            edit_mask.raster(mask, 13, (192, 128))

    def test_contiguous_colour_and_lock(self):
        im = Image.new("RGB", (128, 128), "#642f35")
        im.paste("#f8f8f8", (44, 0, 70, 128))
        a = dict(tool="sample", protect=False, radius=0.02, keys=[dict(at=8, points=[[0.1, 0.1]])])
        matte = edit_mask.raster(recipe(a), 8, im.size, im)
        self.assertEqual(matte.getpixel((10, 3)), 255)
        self.assertEqual(matte.getpixel((55, 8)), 0)
        self.assertEqual(matte.getpixel((111, 9)), 0)
        cover = area([0, 0], [1, 1], True)
        with self.assertRaisesRegex(ValueError, "vazia"):
            edit_mask.raster(recipe(a, cover), 8, im.size, im)

    def test_preview_matte_equals_render_and_has_no_source_pixels(self):
        import tempfile
        import io

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "source.png"
            image = Image.new("RGB", (128, 128), "red")
            image.save(path)
            selection = recipe(area([0.1, 0.1], [0.7, 0.7]), area([0.2, 0.2], [0.4, 0.4], True))
            selection.update(margin=3, feather=6)
            buf = edit_mask.preview(dict(path=str(path), kind="image", selection=selection, at=10))
            expected = edit_mask.raster(selection, 10, (128, 128), image)
            with Image.open(io.BytesIO(buf)) as actual:
                self.assertEqual(actual.mode, "L")
                self.assertEqual(actual.tobytes(), expected.tobytes())

    def test_shared_chroma_and_rounding(self):
        matte = recipe(area([0, 0], [0.8, 1]), area([0, 0], [0.001, 0.001], True))
        y = np.zeros((128, 128), dtype=np.uint8)
        a, b, c = edit_mask.weights(matte, 8, 128, 128, y)
        self.assertEqual(a[0, 1], 255)
        self.assertEqual(a[0, 0], 0)
        self.assertEqual(b[0, 0], 0)
        self.assertEqual(c[0, 0], 0)
        self.assertEqual(c[0, 2], 255)
        old = np.arange(256, dtype="uint8")
        self.assertTrue(np.array_equal(old, edit_mask.blend(old, old, old)))
        self.assertTrue(np.array_equal(old, edit_mask.blend(old, 255 - old, old * 0)))


if __name__ == "__main__":
    unittest.main()

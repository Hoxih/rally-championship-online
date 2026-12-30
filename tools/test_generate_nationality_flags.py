"""Pixel-level checks for the self-contained, original nationalities pack."""
import unittest
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


class FlagPackTests(unittest.TestCase):
    def test_every_manifest_sprite_matches_the_embedded_pack(self):
        root = ROOT / 'assets/flags'
        manifest = json.loads((root / 'nationalities.json').read_text())
        self.assertEqual([c['id'] for c in manifest], list(range(40, 54)))
        self.assertEqual(len({c['iso'] for c in manifest}), 14)
        self.assertNotIn('MX', [c['iso'] for c in manifest])
        raw = bytearray()
        for entry in manifest:
            image = Image.open(root / (entry['iso'] + '.png')).convert('RGBA')
            self.assertEqual(image.size, (25, 23))
            self.assertEqual(image.getbbox(), (1, 4, 24, 19))
            raw.extend(image.tobytes())
        self.assertEqual(bytes(raw), (root / 'latin_america.rgba').read_bytes())

    def test_chile_has_transparency_canton_star_and_two_stripes(self):
        path = ROOT / 'assets/flags/CL.png'
        self.assertTrue(path.is_file(), 'Chile sprite must be generated')
        im = Image.open(path).convert('RGBA')
        self.assertEqual(im.size, (25, 23))
        self.assertEqual(im.getpixel((0, 0))[3], 0)
        # Sprite body: x=1..23, y=4..18. The white star is in its blue canton.
        r, g, b, a = im.getpixel((2, 5))
        self.assertGreater(b, r * 2)
        self.assertEqual(a, 255)
        self.assertTrue(all(c > 190 for c in im.getpixel((5, 7))[:3]))
        self.assertTrue(all(c > 190 for c in im.getpixel((18, 7))[:3]))
        r, g, b, a = im.getpixel((18, 16))
        self.assertGreater(r, 150)
        self.assertGreater(r, g * 3)
        self.assertGreater(r, b * 3)
        self.assertEqual(a, 255)


if __name__ == '__main__':
    unittest.main()

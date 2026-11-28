import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from build import media_json, read_bundle

FIXTURE_IMAGE = "data:image/webp;base64,AA=="


def fixture():
    return {
        "schema": "estan-composer-media/1",
        "images": {"0": {"uri": FIXTURE_IMAGE}, "1": {"uri": FIXTURE_IMAGE}},
        "clips": [{
            "id": "example",
            "name": "Example portrait",
            "size": [10, 10],
            "events": [
                {"i": 1, "hit": False},
                {"i": 0, "hit": True, "dst": [0, 0, 5, 5], "src": [0, 0, 0.5, 0.5], "patch": FIXTURE_IMAGE},
            ],
        }],
    }


class ComposerBuildTests(unittest.TestCase):
    def test_media_round_trip_and_inert_mount(self):
        data = fixture()
        data["clips"][0]["name"] = "Name </script> __JS__"
        safe = media_json(json.dumps(data))
        self.assertNotIn("<", safe)
        self.assertEqual(json.loads(safe), data)

    def test_rejects_external_images(self):
        data = fixture()
        data["images"]["0"]["uri"] = "https://example.invalid/photo.webp"
        with self.assertRaises(ValueError):
            media_json(json.dumps(data))

    def test_rejects_out_of_bounds_and_repeated_encounters(self):
        data = fixture()
        data["clips"][0]["events"][1]["src"] = [0.8, 0, 0.5, 0.5]
        with self.assertRaises(ValueError):
            media_json(json.dumps(data))
        data = fixture()
        data["clips"][0]["events"][1]["i"] = 1
        with self.assertRaises(ValueError):
            media_json(json.dumps(data))

    def test_reads_only_media_block_from_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.zip"
            with ZipFile(path, "w") as f:
                f.writestr("Estan-Composer.html", '<script type="application/json" id="media">{"ok":true}</script>')
                f.writestr("../not-extracted.txt", "unused")
            self.assertEqual(json.loads(read_bundle(path)), {"ok": True})
            self.assertFalse((Path(tmp).parent / "not-extracted.txt").exists())


if __name__ == "__main__":
    unittest.main()

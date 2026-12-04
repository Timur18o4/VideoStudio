import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from app import Studio


class TextVideo(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.studio = Studio(Path(temp.name))
        self.values = dict(scene="Die Schichten eines Burgers schweben.", style="Rotes Studio.",
                           seconds=12, images=[], has_start_image=False)

    def test_text_clip_uses_style_and_model_audio_without_a_reference(self):
        for direct in (True, False):
            values = dict(self.values, direct_prompt=direct)
            preview = self.studio.preview_prompt(values)["prompt"]
            with patch.object(self.studio.runner, "start") as start:
                self.studio.create(values)
            job, settings, audible = start.call_args.args
            self.assertTrue(audible)
            self.assertEqual(preview, settings["prompt"])
            self.assertIn(values["style"], preview)
            self.assertNotIn("starting image", preview)
            self.assertEqual(settings["image_prompt_type"], "")
            self.assertNotIn("image_start", settings)
            self.assertNotIn("image_end", settings)
            self.assertFalse((self.studio.data / "jobs" / job / "bild-1.jpg").exists())

    def test_episode_retains_style_and_uses_selected_aspect(self):
        library = self.studio.library
        recipe = library.recipe({"shots": [self.values], "output": {"aspect": "9:16"}})
        profile, shots = library.plan(recipe, self.studio.data / "jobs" / "example")
        self.assertEqual((profile["width"], profile["height"]), (480, 854))
        self.assertEqual(shots[0]["frames"], 288)
        self.assertTrue(shots[0]["audible"])
        self.assertIn(self.values["style"], shots[0]["settings"]["prompt"])

    def test_automatic_text_aspect_and_style_limit(self):
        recipe = self.studio.library.recipe({"shots": [self.values]})
        profile, _ = self.studio.library.plan(recipe, self.studio.data / "jobs" / "example")
        self.assertEqual((profile["width"], profile["height"]), (854, 480))
        for style in (123, "x" * 1601):
            with self.assertRaises(ValueError):
                self.studio.create(dict(self.values, style=style))

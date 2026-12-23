import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "scripts" / "run-kraken-arabic-lines.py"
SPEC = importlib.util.spec_from_file_location("kraken_arabic_lines", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ArabicKrakenMetricsTests(unittest.TestCase):
    def test_kraken_command_uses_explicit_input_output_pairs(self):
        command = MODULE.build_kraken_command(
            Path("/tmp/lines"),
            ["line one.png", "line-two.png"],
            Path("/tmp/model.safetensors"),
        )
        self.assertEqual(
            command,
            [
                "kraken",
                "-i",
                "/tmp/lines/line one.png",
                "/tmp/lines/line one.png.txt",
                "-i",
                "/tmp/lines/line-two.png",
                "/tmp/lines/line-two.png.txt",
                "--device",
                "cpu",
                "--precision",
                "32-true",
                "ocr",
                "-m",
                "/tmp/model.safetensors",
                "--no-segmentation",
                "--base-dir",
                "R",
            ],
        )

    def test_unicode_code_points_and_arabic_diacritics_are_preserved(self):
        self.assertEqual(MODULE.edit_distance(list("😀"), []), 1)
        scored = MODULE.score_text("السَّلَام عليكم", "السلام عليكم")
        self.assertEqual(scored["normalized"]["characterErrors"], 3)
        self.assertGreater(scored["normalized"]["characterErrorRate"], 0)

    def test_normalization_only_applies_nfc_and_whitespace(self):
        self.assertEqual(MODULE.normalize_text("  بِسْمِ   اللهِ "), "بِسْمِ اللهِ")
        self.assertNotEqual(
            MODULE.normalize_text("السَّلَام"),
            MODULE.normalize_text("السلام"),
        )

    def test_identical_arabic_output_has_zero_error(self):
        value = "السَّلَام عليكم"
        scored = MODULE.score_text(value, value)
        self.assertEqual(scored["diplomatic"]["characterErrorRate"], 0)
        self.assertEqual(scored["normalized"]["wordErrorRate"], 0)

    def test_summary_keeps_weighted_metrics_and_empty_predictions(self):
        records = [
            {
                "image": "one.png",
                "prediction": "سلام",
                "error": None,
                "metrics": MODULE.score_text("سلام", "سلام"),
            },
            {
                "image": "two.png",
                "prediction": "",
                "error": None,
                "metrics": MODULE.score_text("مرحبا", ""),
            },
        ]
        summary = MODULE.summarize(records)
        self.assertEqual(summary["lineCount"], 2)
        self.assertEqual(summary["failedLines"], 0)
        self.assertEqual(summary["emptyPredictions"], 1)
        self.assertEqual(summary["corpusWeighted"]["normalizedCER"]["errorRate"], 5 / 9)


if __name__ == "__main__":
    unittest.main()

from __future__ import annotations

import importlib.util
from pathlib import Path
import unittest


SCRIPT = Path(__file__).parents[1] / "scripts" / "run-kraken.py"
SPEC = importlib.util.spec_from_file_location("pdf_utils_kraken_metrics", SCRIPT)
assert SPEC is not None and SPEC.loader is not None
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class LineAlignmentTests(unittest.TestCase):
    def test_separates_one_to_one_substitution(self):
        result = MODULE.align_lines(["ALPHA", "BETA"], ["ALPHA", "GAMMA"])
        counts = result["counts"]
        self.assertEqual(counts["matchedLines"], 1)
        self.assertEqual(counts["oneToOneSubstitutionBlocks"], 1)
        self.assertEqual(counts["lineBoundaryMismatchBlocks"], 0)

    def test_flags_one_to_many_boundary_mismatch(self):
        result = MODULE.align_lines(["ALPHA", "BETA"], ["ALPHA", "BE", "TA"])
        counts = result["counts"]
        self.assertEqual(counts["lineBoundaryMismatchBlocks"], 1)
        self.assertEqual(counts["insertedLines"], 0)
        self.assertEqual(counts["deletedLines"], 0)

    def test_reports_insertions_and_deletions_separately(self):
        inserted = MODULE.align_lines(["ALPHA"], ["ALPHA", "EXTRA"])
        deleted = MODULE.align_lines(["ALPHA", "EXTRA"], ["ALPHA"])
        self.assertEqual(inserted["counts"]["insertedLines"], 1)
        self.assertEqual(deleted["counts"]["deletedLines"], 1)
        self.assertEqual(inserted["counts"]["lineBoundaryMismatchBlocks"], 0)
        self.assertEqual(deleted["counts"]["lineBoundaryMismatchBlocks"], 0)

    def test_identical_sequences_have_no_differences(self):
        result = MODULE.align_lines(["ALPHA", "BETA"], ["ALPHA", "BETA"])
        self.assertEqual(result["counts"]["matchedLines"], 2)
        self.assertEqual(result["differences"], [])


if __name__ == "__main__":
    unittest.main()

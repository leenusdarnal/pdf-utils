from __future__ import annotations

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).parents[1] / "scripts" / "evaluate-reading-order.py"
SPEC = importlib.util.spec_from_file_location("evaluate_reading_order", SCRIPT)
assert SPEC is not None and SPEC.loader is not None
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ReadingOrderTests(unittest.TestCase):
    def test_pairwise_score_counts_inversions(self) -> None:
        result = MODULE.pairwise_score(
            ["a", "b", "c", "d"],
            ["a", "c", "b", "d"],
        )
        self.assertEqual(result["comparablePairs"], 6)
        self.assertEqual(result["correctPrecedencePairs"], 5)
        self.assertEqual(result["incorrectPrecedencePairs"], 1)
        self.assertAlmostEqual(result["pairwisePrecedenceAccuracy"], 5 / 6)

    def test_pairwise_score_reports_unmatched_lines(self) -> None:
        result = MODULE.pairwise_score(["a", "b", "c"], ["c", "a", "extra"])
        self.assertEqual(result["matchedLineCount"], 2)
        self.assertEqual(result["referenceOnlyLineIds"], ["b"])
        self.assertEqual(result["candidateOnlyLineIds"], ["extra"])
        self.assertEqual(result["comparablePairs"], 1)
        self.assertEqual(result["incorrectPrecedencePairs"], 1)

    def test_pairwise_score_is_null_without_comparable_pairs(self) -> None:
        result = MODULE.pairwise_score(["a"], ["a"])
        self.assertEqual(result["comparablePairs"], 0)
        self.assertIsNone(result["pairwisePrecedenceAccuracy"])

    def test_extract_lines_uses_serialized_ids_and_text(self) -> None:
        xml = """<alto xmlns="http://www.loc.gov/standards/alto/ns-v4#">
          <Layout><Page WIDTH="100" HEIGHT="100"><PrintSpace>
            <TextBlock><TextLine HPOS="1" VPOS="2" WIDTH="30" HEIGHT="8">
              <String CONTENT="First"/><SP/><String CONTENT="line"/>
            </TextLine></TextBlock>
          </PrintSpace></Page></Layout>
        </alto>"""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "page.xml"
            path.write_text(xml, encoding="utf-8")
            lines = MODULE.extract_lines(path)
        self.assertEqual(len(lines), 1)
        self.assertEqual(lines[0]["id"], "line-0001")
        self.assertEqual(lines[0]["text"], "First line")
        self.assertEqual(lines[0]["bounds"], {"x": 1, "y": 2, "width": 30, "height": 8})

    def test_review_manifest_is_hash_pinned(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "order.json"
            path.write_text(json.dumps({
                "imageSha256": "image",
                "altoSha256": "alto",
                "lineIds": ["line-0001"],
            }), encoding="utf-8")
            result = MODULE.read_order(path, "image", "alto", {"line-0001"})
            self.assertEqual(result, ["line-0001"])
            with self.assertRaisesRegex(ValueError, "imageSha256"):
                MODULE.read_order(path, "wrong", "alto", {"line-0001"})


if __name__ == "__main__":
    unittest.main()

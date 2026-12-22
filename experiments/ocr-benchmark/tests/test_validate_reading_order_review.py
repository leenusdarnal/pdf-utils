from __future__ import annotations

import hashlib
import importlib.util
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).parents[1] / "scripts" / "validate-reading-order-review.py"
SPEC = importlib.util.spec_from_file_location("validate_reading_order_review", SCRIPT)
assert SPEC is not None and SPEC.loader is not None
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def fixtures():
    inventory = {
        "schemaVersion": 1,
        "imageSha256": "image-hash",
        "altoSha256": "alto-hash",
        "lines": [{"id": item} for item in ["a", "c", "b", "d"]],
    }
    def line(item, region, order, x):
        return {
            "id": item, "regionId": region, "orderWithinRegion": order,
            "detectionStatus": "confirmed",
            "polygon": [[x, 10], [x + 8, 10], [x + 8, 18], [x, 18]],
            "bounds": {"x": x, "y": 10, "width": 8, "height": 8},
        }
    review = {
        "schemaVersion": 1,
        "status": "reviewed",
        "fixtureId": "fixture-1",
        "source": {
            "imageSha256": "image-hash", "altoSha256": "alto-hash",
            "imageWidth": 100, "imageHeight": 100,
        },
        "annotation": {
            "format": "PAGE-XML", "tool": "eScriptorium 1.0",
            "reviewedAt": "2026-12-22", "reviewer": "reviewer-a",
            "secondReviewer": "reviewer-b",
            "adjudication": {"required": True, "completed": True, "notes": ""},
        },
        "regions": [
            {"id": "body-left", "order": 1, "orderingGroup": "body",
             "ordered": True, "lineIds": ["a", "b"]},
            {"id": "body-right", "order": 2, "orderingGroup": "body",
             "ordered": True, "lineIds": ["c", "d"]},
            {"id": "labels", "order": 1, "orderingGroup": None,
             "ordered": False, "lineIds": []},
        ],
        "lines": [
            line("a", "body-left", 1, 10),
            line("b", "body-left", 2, 20),
            line("c", "body-right", 1, 30),
            line("d", "body-right", 2, 40),
        ],
        "unmatchedOrUnresolved": [],
        "reviewedTotalOrder": {
            "eligible": False,
            "reason": "Independent labels are unordered",
            "lineIds": [],
        },
        "qualityControl": {
            "allInventoryLinesAccountedFor": True,
            "geometryCheckedAgainstRaster": True,
            "regionReferencesValidated": True,
            "readingOrderReimportVerified": True,
            "secondReviewCompleted": True,
            "disagreementsBeforeAdjudication": [],
            "finalAnnotationSha256": "a" * 64,
        },
    }
    return inventory, review


class ReviewValidationTests(unittest.TestCase):
    def test_scores_only_comparable_ordering_group(self):
        inventory, review = fixtures()
        report = MODULE.validate_and_score(inventory, review)
        self.assertEqual(report["orderingGroupCount"], 1)
        self.assertEqual(report["unorderedRegionIds"], ["labels"])
        result = report["comparisons"]["body"]
        self.assertEqual(result["comparablePairs"], 6)
        self.assertEqual(result["incorrectPrecedencePairs"], 1)

    def test_rejects_source_hash_mismatch(self):
        inventory, review = fixtures()
        review["source"]["imageSha256"] = "wrong"
        with self.assertRaisesRegex(ValueError, "imageSha256"):
            MODULE.validate_and_score(inventory, review)

    def test_verifies_actual_source_image_and_alto_bytes(self):
        inventory, review = fixtures()
        with tempfile.TemporaryDirectory() as directory:
            image = Path(directory) / "source.webp"
            alto = Path(directory) / "source.xml"
            image.write_bytes(b"pinned image bytes")
            alto.write_bytes(b"pinned ALTO bytes")
            inventory["imageSha256"] = hashlib.sha256(image.read_bytes()).hexdigest()
            inventory["altoSha256"] = hashlib.sha256(alto.read_bytes()).hexdigest()
            review["source"]["imageSha256"] = inventory["imageSha256"]
            review["source"]["altoSha256"] = inventory["altoSha256"]
            report = MODULE.validate_and_score(inventory, review, image, alto)
            self.assertEqual(report["imageSha256"], inventory["imageSha256"])

    def test_rejects_changed_source_bytes(self):
        inventory, review = fixtures()
        with tempfile.TemporaryDirectory() as directory:
            image = Path(directory) / "source.webp"
            alto = Path(directory) / "source.xml"
            image.write_bytes(b"changed image bytes")
            alto.write_bytes(b"pinned ALTO bytes")
            with self.assertRaisesRegex(ValueError, "source image bytes"):
                MODULE.validate_and_score(inventory, review, image, alto)

    def test_rejects_unreviewed_template(self):
        inventory, review = fixtures()
        review["status"] = "unreviewed-template"
        with self.assertRaisesRegex(ValueError, "status"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_missing_inventory_line(self):
        inventory, review = fixtures()
        review["lines"].pop()
        review["regions"][1]["lineIds"].pop()
        with self.assertRaisesRegex(ValueError, "every inventory line"):
            MODULE.validate_and_score(inventory, review)

    def test_accepts_inventory_line_explicitly_marked_unresolved(self):
        inventory, review = fixtures()
        review["lines"].pop()
        review["regions"][1]["lineIds"].pop()
        review["unmatchedOrUnresolved"].append({
            "id": "d", "status": "unresolved",
            "issue": "false-positive", "reason": "Cannot verify against raster",
        })
        report = MODULE.validate_and_score(inventory, review)
        self.assertEqual(report["unresolvedInventoryLineIds"], ["d"])

    def test_rejects_duplicate_line_order(self):
        inventory, review = fixtures()
        review["lines"][1]["orderWithinRegion"] = 1
        with self.assertRaisesRegex(ValueError, "duplicate line order"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_invalid_region_membership(self):
        inventory, review = fixtures()
        review["regions"][0]["lineIds"] = ["a"]
        with self.assertRaisesRegex(ValueError, "lineIds does not match"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_ambiguous_region_order_within_group(self):
        inventory, review = fixtures()
        review["regions"][1]["order"] = 1
        with self.assertRaisesRegex(ValueError, "duplicate region order"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_geometry_outside_source_raster(self):
        inventory, review = fixtures()
        review["lines"][0]["polygon"][0] = [101, 10]
        with self.assertRaisesRegex(ValueError, "outside source image"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_unconfirmed_detection_from_scoring(self):
        inventory, review = fixtures()
        review["lines"][0]["detectionStatus"] = "unresolved"
        with self.assertRaisesRegex(ValueError, "not confirmed"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_inventory_line_duplicated_as_unresolved(self):
        inventory, review = fixtures()
        review["unmatchedOrUnresolved"].append({
            "id": "a", "status": "unresolved", "issue": "uncertain",
            "reason": "Duplicate accounting",
        })
        with self.assertRaisesRegex(ValueError, "both reviewed and unresolved"):
            MODULE.validate_and_score(inventory, review)


    def test_rejects_boolean_image_dimensions(self):
        inventory, review = fixtures()
        review["source"]["imageWidth"] = True
        with self.assertRaisesRegex(ValueError, "imageWidth"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_boolean_region_order(self):
        inventory, review = fixtures()
        review["regions"][0]["order"] = True
        with self.assertRaisesRegex(ValueError, "positive integer order"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_boolean_line_order(self):
        inventory, review = fixtures()
        review["lines"][0]["orderWithinRegion"] = True
        with self.assertRaisesRegex(ValueError, "positive orderWithinRegion"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_malformed_region_object(self):
        inventory, review = fixtures()
        review["regions"][0] = "body"
        with self.assertRaisesRegex(ValueError, "every region must be an object"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_boolean_polygon_coordinates(self):
        inventory, review = fixtures()
        review["lines"][0]["polygon"][0] = [True, 10]
        with self.assertRaisesRegex(ValueError, "invalid polygon point"):
            MODULE.validate_and_score(inventory, review)

    def test_rejects_non_string_region_line_ids(self):
        inventory, review = fixtures()
        review["regions"][0]["lineIds"] = [["a"], "b"]
        with self.assertRaisesRegex(ValueError, "contain only line IDs"):
            MODULE.validate_and_score(inventory, review)


if __name__ == "__main__":
    unittest.main()

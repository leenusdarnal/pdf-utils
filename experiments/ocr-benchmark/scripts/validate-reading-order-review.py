#!/usr/bin/env python3
"""Validate and score hash-pinned, multi-region human reading-order reviews.

Research-only: no OCR is run and no production behavior is changed. Scores are
computed only within explicitly comparable ordering groups.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from itertools import combinations
from pathlib import Path
from typing import Any


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def positive_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def finite_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def score(reference: list[str], candidate: list[str]) -> dict[str, Any]:
    reference_set, candidate_set = set(reference), set(candidate)
    matched = reference_set & candidate_set
    ref = [item for item in reference if item in matched]
    pred = [item for item in candidate if item in matched]
    ref_pos = {item: index for index, item in enumerate(ref)}
    pred_pos = {item: index for index, item in enumerate(pred)}
    pairs = list(combinations(ref, 2))
    correct = sum(
        (ref_pos[left] < ref_pos[right]) == (pred_pos[left] < pred_pos[right])
        for left, right in pairs
    )
    total = len(pairs)
    return {
        "matchedLineCount": len(matched),
        "comparablePairs": total,
        "correctPrecedencePairs": correct,
        "incorrectPrecedencePairs": total - correct,
        "pairwisePrecedenceAccuracy": correct / total if total else None,
        "reviewedOnlyLineIds": sorted(reference_set - candidate_set),
        "serializedOnlyLineIds": sorted(candidate_set - reference_set),
    }


def validate_and_score(
    inventory: dict[str, Any], review: dict[str, Any],
    image_path: Path | None = None, alto_path: Path | None = None,
) -> dict[str, Any]:
    require(isinstance(inventory, dict), "inventory must be an object")
    require(isinstance(review, dict), "review record must be an object")
    require(inventory.get("schemaVersion") == 1, "Unsupported inventory schemaVersion")
    require(review.get("schemaVersion") == 1, "Unsupported review schemaVersion")
    require(review.get("status") == "reviewed", "Review status must be 'reviewed'")
    require(isinstance(review.get("fixtureId"), str) and review["fixtureId"]
            and not review["fixtureId"].startswith("<"), "fixtureId must be completed")

    source = review.get("source")
    require(isinstance(source, dict), "source must be an object")
    for key in ("imageSha256", "altoSha256"):
        require(source.get(key) == inventory.get(key), f"source.{key} does not match inventory")
    if image_path is not None:
        require(image_path.is_file(), f"source image does not exist: {image_path}")
        require(sha256(image_path) == inventory.get("imageSha256"),
                "source image bytes do not match inventory imageSha256")
    if alto_path is not None:
        require(alto_path.is_file(), f"ALTO source does not exist: {alto_path}")
        require(sha256(alto_path) == inventory.get("altoSha256"),
                "ALTO source bytes do not match inventory altoSha256")
    width, height = source.get("imageWidth"), source.get("imageHeight")
    require(positive_int(width), "source.imageWidth must be a positive integer")
    require(positive_int(height), "source.imageHeight must be a positive integer")

    annotation = review.get("annotation")
    require(isinstance(annotation, dict), "annotation must be an object")
    for key in ("format", "tool", "reviewedAt", "reviewer", "secondReviewer"):
        value = annotation.get(key)
        require(isinstance(value, str) and value.strip() and not value.startswith("<"),
                f"annotation.{key} must be completed")
    adjudication = annotation.get("adjudication")
    require(isinstance(adjudication, dict), "annotation.adjudication must be an object")
    require(adjudication.get("required") is True, "annotation.adjudication.required must be true")
    require(adjudication.get("completed") is True, "annotation.adjudication.completed must be true")

    qc = review.get("qualityControl")
    require(isinstance(qc, dict), "qualityControl must be an object")
    for key in ("allInventoryLinesAccountedFor", "geometryCheckedAgainstRaster",
                "regionReferencesValidated", "readingOrderReimportVerified",
                "secondReviewCompleted"):
        require(qc.get(key) is True, f"qualityControl.{key} must be true")
    annotation_hash = qc.get("finalAnnotationSha256")
    require(isinstance(annotation_hash, str) and len(annotation_hash) == 64
            and all(c in "0123456789abcdef" for c in annotation_hash.lower()),
            "qualityControl.finalAnnotationSha256 must be a SHA-256 hex digest")

    inventory_lines = inventory.get("lines")
    require(isinstance(inventory_lines, list) and inventory_lines,
            "inventory.lines must be a non-empty array")
    require(all(isinstance(line, dict) for line in inventory_lines),
            "every inventory line must be an object")
    valid_ids = [line.get("id") for line in inventory_lines]
    require(all(isinstance(item, str) and item for item in valid_ids),
            "every inventory line must have an ID")
    require(len(valid_ids) == len(set(valid_ids)), "inventory line IDs are not unique")
    valid_set = set(valid_ids)

    regions = review.get("regions")
    lines = review.get("lines")
    unresolved = review.get("unmatchedOrUnresolved")
    require(isinstance(regions, list) and regions, "regions must be a non-empty array")
    require(isinstance(lines, list), "lines must be an array")
    require(isinstance(unresolved, list), "unmatchedOrUnresolved must be an array")
    require(all(isinstance(region, dict) for region in regions),
            "every region must be an object")
    require(all(isinstance(line, dict) for line in lines),
            "every reviewed line must be an object")
    require(all(isinstance(item, dict) for item in unresolved),
            "every unresolved entry must be an object")

    region_by_id: dict[str, dict[str, Any]] = {}
    for region in regions:
        region_id = region.get("id")
        require(isinstance(region_id, str) and region_id and not region_id.startswith("<")
                and region_id not in region_by_id, "region IDs must be completed and unique")
        require(positive_int(region.get("order")),
                f"region {region_id} needs a positive integer order")
        require(isinstance(region.get("ordered"), bool),
                f"region {region_id} must declare whether it is ordered")
        group = region.get("orderingGroup")
        require(group is None or (isinstance(group, str) and group.strip()),
                f"region {region_id} has an invalid orderingGroup")
        require(isinstance(region.get("lineIds"), list),
                f"region {region_id}.lineIds must be an array")
        region_by_id[region_id] = region

    line_by_id: dict[str, dict[str, Any]] = {}
    for line in lines:
        line_id = line.get("id")
        require(isinstance(line_id, str) and line_id in valid_set,
                f"review line has unknown inventory ID: {line_id}")
        require(line_id not in line_by_id, f"duplicate reviewed line ID: {line_id}")
        require(line.get("detectionStatus") == "confirmed",
                f"line {line_id} is not confirmed; record it as unresolved instead of scoring it")
        region_id = line.get("regionId")
        require(region_id in region_by_id, f"line {line_id} references unknown region {region_id}")
        region = region_by_id[region_id]
        order = line.get("orderWithinRegion")
        if region["ordered"]:
            require(positive_int(order),
                    f"ordered line {line_id} needs a positive orderWithinRegion")
        polygon = line.get("polygon")
        require(isinstance(polygon, list) and len(polygon) >= 3,
                f"line {line_id} needs a reviewed polygon with at least three points")
        for point in polygon:
            require(isinstance(point, list) and len(point) == 2
                    and all(finite_number(coord) for coord in point),
                    f"line {line_id} has an invalid polygon point")
            require(0 <= point[0] <= width and 0 <= point[1] <= height,
                    f"line {line_id} polygon is outside source image bounds")
        bounds = line.get("bounds")
        require(isinstance(bounds, dict), f"line {line_id} needs reviewed bounds")
        x, y, w, h = (bounds.get(key) for key in ("x", "y", "width", "height"))
        require(all(finite_number(value) for value in (x, y, w, h))
                and x >= 0 and y >= 0 and w > 0 and h > 0
                and x + w <= width and y + h <= height,
                f"line {line_id} has invalid or out-of-bounds reviewed bounds")
        line_by_id[line_id] = line

    unresolved_inventory_ids: set[str] = set()
    unresolved_ids: set[str] = set()
    for item in unresolved:
        item_id = item.get("id")
        require(isinstance(item_id, str) and item_id and not item_id.startswith("<"),
                "unmatchedOrUnresolved entries need completed IDs")
        require(item_id not in unresolved_ids, f"duplicate unresolved ID: {item_id}")
        unresolved_ids.add(item_id)
        require(isinstance(item.get("status"), str) and item["status"].strip(),
                f"unresolved item {item_id} needs a status")
        require(isinstance(item.get("issue"), str) and item["issue"].strip(),
                f"unresolved item {item_id} needs an issue classification")
        if item_id in valid_set:
            unresolved_inventory_ids.add(item_id)

    require(not (set(line_by_id) & unresolved_inventory_ids),
            "an inventory line cannot be both reviewed and unresolved")
    require(set(line_by_id) | unresolved_inventory_ids == valid_set,
            "every inventory line must be reviewed or explicitly listed as unresolved")

    for region_id, region in region_by_id.items():
        expected = {line_id for line_id, line in line_by_id.items()
                    if line["regionId"] == region_id}
        declared = region["lineIds"]
        require(all(isinstance(item, str) for item in declared),
                f"region {region_id}.lineIds must contain only line IDs")
        require(len(declared) == len(set(declared)),
                f"region {region_id} contains duplicate line IDs")
        require(set(declared) == expected,
                f"region {region_id}.lineIds does not match line region assignments")
        orders = [line_by_id[line_id]["orderWithinRegion"] for line_id in declared
                  if region["ordered"]]
        require(len(orders) == len(set(orders)),
                f"region {region_id} has duplicate line order values")

    groups: dict[str, list[dict[str, Any]]] = {}
    unordered_regions = []
    for region in regions:
        group = region.get("orderingGroup")
        if not region["ordered"] or group is None:
            unordered_regions.append(region["id"])
            continue
        groups.setdefault(group, []).append(region)
    for group, group_regions in groups.items():
        region_orders = [region["order"] for region in group_regions]
        require(len(region_orders) == len(set(region_orders)),
                f"ordering group {group} has duplicate region order values")

    serialized = [line["id"] for line in inventory_lines]
    comparisons = {}
    for group, group_regions in sorted(groups.items()):
        group_regions.sort(key=lambda region: (region["order"], region["id"]))
        reviewed_order: list[str] = []
        for region in group_regions:
            reviewed_order.extend(sorted(
                region["lineIds"],
                key=lambda line_id: (line_by_id[line_id]["orderWithinRegion"], line_id),
            ))
        candidate = [line_id for line_id in serialized if line_id in set(reviewed_order)]
        comparisons[group] = score(reviewed_order, candidate)

    total_order = review.get("reviewedTotalOrder")
    require(isinstance(total_order, dict), "reviewedTotalOrder must be an object")
    require(isinstance(total_order.get("eligible"), bool),
            "reviewedTotalOrder.eligible must be a boolean")
    require(isinstance(total_order.get("lineIds"), list),
            "reviewedTotalOrder.lineIds must be an array")
    if total_order.get("eligible") is True:
        require(len(groups) == 1 and not unordered_regions,
                "reviewedTotalOrder cannot be eligible with multiple or unordered groups")
        declared_total = total_order.get("lineIds")
        expected_total = next(iter(groups.values()))
        flattened = []
        for region in sorted(expected_total, key=lambda item: item["order"]):
            flattened.extend(sorted(region["lineIds"],
                                    key=lambda line_id: line_by_id[line_id]["orderWithinRegion"]))
        require(all(isinstance(item, str) for item in declared_total),
                "reviewedTotalOrder.lineIds must contain only line IDs")
        require(declared_total == flattened,
                "reviewedTotalOrder.lineIds does not match reviewed region order")

    return {
        "schemaVersion": 1,
        "fixtureId": review["fixtureId"],
        "imageSha256": inventory["imageSha256"],
        "altoSha256": inventory["altoSha256"],
        "annotationSha256": annotation_hash,
        "lineCount": len(valid_ids),
        "reviewedLineCount": len(line_by_id),
        "unresolvedInventoryLineIds": sorted(unresolved_inventory_ids),
        "orderingGroupCount": len(comparisons),
        "unorderedRegionIds": sorted(unordered_regions),
        "comparisons": comparisons,
        "limitations": [
            "Serialized ALTO order is observed engine output, not expert ground truth.",
            "Scores compare precedence only within explicitly declared ordering groups.",
            "Unresolved, missing, split, merged, duplicate and recognition errors require separate review.",
            "A group with no comparable pairs yields null accuracy, not a pass.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, required=True)
    parser.add_argument("--review-record", type=Path, required=True)
    parser.add_argument("--image", type=Path, required=True,
                        help="exact source raster used to generate the inventory")
    parser.add_argument("--alto", type=Path, required=True,
                        help="exact ALTO file used to generate the inventory")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    inventory = json.loads(args.inventory.read_text(encoding="utf-8"))
    review = json.loads(args.review_record.read_text(encoding="utf-8"))
    try:
        report = validate_and_score(inventory, review, args.image, args.alto)
    except (KeyError, TypeError, ValueError) as error:
        raise SystemExit(f"Review validation failed: {error}") from error
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n",
                           encoding="utf-8")
    print(f"Wrote validated grouped reading-order report to {args.output}")


if __name__ == "__main__":
    main()

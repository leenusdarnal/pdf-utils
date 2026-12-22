#!/usr/bin/env python3
"""Validate and score hash-pinned, multi-region human reading-order reviews.

Research-only: no OCR is run and no production behavior is changed. Scores are
computed only within explicitly comparable ordering groups; independent groups
are never forced into a page-wide total order.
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


def validate_and_score(inventory: dict[str, Any], review: dict[str, Any]) -> dict[str, Any]:
    require(inventory.get("schemaVersion") == 1, "Unsupported inventory schemaVersion")
    require(review.get("schemaVersion") == 1, "Unsupported review schemaVersion")
    require(review.get("status") == "reviewed", "Review status must be 'reviewed'")
    source = review.get("source")
    require(isinstance(source, dict), "source must be an object")
    for key in ("imageSha256", "altoSha256"):
        require(source.get(key) == inventory.get(key), f"source.{key} does not match inventory")
    require(review.get("fixtureId") and not str(review["fixtureId"]).startswith("<"),
            "fixtureId must be a real fixture ID")
    annotation = review.get("annotation")
    require(isinstance(annotation, dict), "annotation must be an object")
    for key in ("tool", "reviewedAt", "reviewer", "secondReviewer"):
        value = annotation.get(key)
        require(isinstance(value, str) and value.strip() and not value.startswith("<"),
                f"annotation.{key} must be completed")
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
    valid_ids = [line.get("id") for line in inventory_lines]
    require(all(isinstance(item, str) and item for item in valid_ids),
            "every inventory line must have an ID")
    require(len(valid_ids) == len(set(valid_ids)), "inventory line IDs are not unique")
    valid_set = set(valid_ids)

    regions = review.get("regions")
    lines = review.get("lines")
    require(isinstance(regions, list) and regions, "regions must be a non-empty array")
    require(isinstance(lines, list), "lines must be an array")
    region_by_id: dict[str, dict[str, Any]] = {}
    for region in regions:
        region_id = region.get("id")
        require(isinstance(region_id, str) and region_id and region_id not in region_by_id,
                "region IDs must be non-empty and unique")
        require(isinstance(region.get("order"), int) and region["order"] > 0,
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
        region_id = line.get("regionId")
        require(region_id in region_by_id, f"line {line_id} references unknown region {region_id}")
        require(isinstance(line.get("orderWithinRegion"), int)
                and line["orderWithinRegion"] > 0,
                f"line {line_id} needs a positive orderWithinRegion")
        line_by_id[line_id] = line

    require(set(line_by_id) == valid_set,
            "every inventory line must appear exactly once in review.lines; classify unresolved detections explicitly")
    for region_id, region in region_by_id.items():
        expected = {line_id for line_id, line in line_by_id.items()
                    if line["regionId"] == region_id}
        declared = region["lineIds"]
        require(len(declared) == len(set(declared)),
                f"region {region_id} contains duplicate line IDs")
        require(set(declared) == expected,
                f"region {region_id}.lineIds does not match line region assignments")
        orders = [line_by_id[line_id]["orderWithinRegion"] for line_id in declared]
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

    return {
        "schemaVersion": 1,
        "fixtureId": review["fixtureId"],
        "imageSha256": inventory["imageSha256"],
        "altoSha256": inventory["altoSha256"],
        "annotationSha256": annotation_hash,
        "lineCount": len(valid_ids),
        "orderingGroupCount": len(comparisons),
        "unorderedRegionIds": sorted(unordered_regions),
        "comparisons": comparisons,
        "limitations": [
            "Serialized ALTO order is observed engine output, not expert ground truth.",
            "Scores compare precedence only within explicitly declared ordering groups.",
            "Missing, split, merged, duplicate and recognition errors require separate review.",
            "A review with no comparable pairs yields null accuracy, not a pass.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, required=True)
    parser.add_argument("--review-record", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    inventory = json.loads(args.inventory.read_text(encoding="utf-8"))
    review = json.loads(args.review_record.read_text(encoding="utf-8"))
    try:
        report = validate_and_score(inventory, review)
    except (KeyError, TypeError, ValueError) as error:
        raise SystemExit(f"Review validation failed: {error}") from error
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n",
                           encoding="utf-8")
    print(f"Wrote validated grouped reading-order report to {args.output}")


if __name__ == "__main__":
    main()

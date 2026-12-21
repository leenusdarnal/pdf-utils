#!/usr/bin/env python3
"""Export stable Kraken ALTO line IDs and score reviewed reading order.

This is an offline research utility. It does not run OCR or change production
behavior. IDs are tied to the exact ALTO and source-image hashes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import xml.etree.ElementTree as ET
from itertools import combinations
from pathlib import Path
from typing import Any


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def parse_points(value: str) -> list[list[int]]:
    points: list[list[int]] = []
    for pair in value.split():
        try:
            x, y = pair.split(",", 1)
            points.append([round(float(x)), round(float(y))])
        except (TypeError, ValueError):
            continue
    return points


def line_geometry(element: ET.Element) -> tuple[list[list[int]], dict[str, int]]:
    polygon = next(
        (node for node in element.iter() if local_name(node.tag) == "Polygon"),
        None,
    )
    points = parse_points(polygon.attrib.get("POINTS", "")) if polygon is not None else []
    if len(points) < 3:
        try:
            left = round(float(element.attrib["HPOS"]))
            top = round(float(element.attrib["VPOS"]))
            right = left + round(float(element.attrib["WIDTH"]))
            bottom = top + round(float(element.attrib["HEIGHT"]))
        except (KeyError, TypeError, ValueError) as error:
            raise ValueError("TextLine has neither a valid polygon nor ALTO bounds") from error
        points = [[left, top], [right, top], [right, bottom], [left, bottom]]
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    return points, {
        "x": min(xs), "y": min(ys),
        "width": max(xs) - min(xs), "height": max(ys) - min(ys),
    }


def extract_lines(alto_path: Path) -> list[dict[str, Any]]:
    root = ET.parse(alto_path).getroot()
    lines = []
    for element in root.iter():
        if local_name(element.tag) != "TextLine":
            continue
        points, bounds = line_geometry(element)
        text_parts = []
        for node in element.iter():
            name = local_name(node.tag)
            if name == "String":
                text_parts.append(node.attrib.get("CONTENT", node.text or ""))
            elif name == "SP":
                text_parts.append(" ")
        text = " ".join("".join(text_parts).split())
        lines.append({
            "id": f"line-{len(lines) + 1:04d}",
            "serializedIndex": len(lines),
            "text": text,
            "polygon": points,
            "bounds": bounds,
        })
    if not lines:
        raise ValueError("No usable TextLine elements found in ALTO")
    return lines


def read_order(path: Path, image_hash: str, alto_hash: str, valid_ids: set[str]) -> list[str]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("imageSha256") != image_hash:
        raise ValueError(f"{path}: imageSha256 does not match source image")
    if payload.get("altoSha256") != alto_hash:
        raise ValueError(f"{path}: altoSha256 does not match ALTO input")
    order = payload.get("lineIds")
    if not isinstance(order, list) or not order or not all(isinstance(item, str) for item in order):
        raise ValueError(f"{path}: lineIds must be a non-empty string array")
    if len(order) != len(set(order)):
        raise ValueError(f"{path}: lineIds contains duplicates")
    unknown = set(order) - valid_ids
    if unknown:
        raise ValueError(f"{path}: unknown line IDs: {', '.join(sorted(unknown))}")
    return order


def pairwise_score(reference: list[str], candidate: list[str]) -> dict[str, Any]:
    reference_set, candidate_set = set(reference), set(candidate)
    matched = reference_set & candidate_set
    ref = [item for item in reference if item in matched]
    pred = [item for item in candidate if item in matched]
    if len(ref) != len(matched) or len(pred) != len(matched):
        raise ValueError("Orders must contain each matched line at most once")
    ref_position = {item: index for index, item in enumerate(ref)}
    pred_position = {item: index for index, item in enumerate(pred)}
    pairs = list(combinations(ref, 2))
    correct = sum(
        (ref_position[left] < ref_position[right])
        == (pred_position[left] < pred_position[right])
        for left, right in pairs
    )
    total = len(pairs)
    return {
        "matchedLineCount": len(matched),
        "referenceOnlyLineIds": sorted(reference_set - candidate_set),
        "candidateOnlyLineIds": sorted(candidate_set - reference_set),
        "comparablePairs": total,
        "correctPrecedencePairs": correct,
        "incorrectPrecedencePairs": total - correct,
        "pairwisePrecedenceAccuracy": correct / total if total else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--alto", type=Path, required=True)
    parser.add_argument("--image", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--reviewed-order", type=Path)
    parser.add_argument("--candidate-order", type=Path)
    args = parser.parse_args()

    for path in (args.alto, args.image):
        if not path.is_file():
            raise SystemExit(f"Input file does not exist: {path}")
    args.output_dir.mkdir(parents=True, exist_ok=True)

    image_hash = sha256(args.image)
    alto_hash = sha256(args.alto)
    lines = extract_lines(args.alto)
    valid_ids = {line["id"] for line in lines}
    inventory = {
        "schemaVersion": 1,
        "imageSha256": image_hash,
        "altoSha256": alto_hash,
        "lineCount": len(lines),
        "lines": lines,
    }
    inventory_path = args.output_dir / "line-inventory.json"
    inventory_path.write_text(json.dumps(inventory, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    report: dict[str, Any] = {
        "schemaVersion": 1,
        "imageSha256": image_hash,
        "altoSha256": alto_hash,
        "serializedOrder": [line["id"] for line in lines],
        "inventory": inventory_path.name,
        "comparisons": {},
        "limitations": [
            "ALTO serialized order is observed output, not expert ground truth.",
            "Line IDs are stable only for this exact ALTO hash; regenerate and review if ALTO changes.",
            "This tool scores ordering of matched detected lines only; it does not score missing lines, splits, merges, region assignment, or recognition.",
            "Pairwise precedence accuracy is descriptive and is not a release-quality threshold.",
        ],
    }
    if args.reviewed_order:
        reviewed = read_order(args.reviewed_order, image_hash, alto_hash, valid_ids)
        report["comparisons"]["serializedVsReviewed"] = pairwise_score(
            reviewed, [line["id"] for line in lines]
        )
    if args.candidate_order:
        candidate = read_order(args.candidate_order, image_hash, alto_hash, valid_ids)
        if args.reviewed_order:
            reference = read_order(args.reviewed_order, image_hash, alto_hash, valid_ids)
            report["comparisons"]["candidateVsReviewed"] = pairwise_score(reference, candidate)
        else:
            report["comparisons"]["candidateVsSerialized"] = pairwise_score(
                [line["id"] for line in lines], candidate
            )
    report_path = args.output_dir / "reading-order-report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote line inventory to {inventory_path}")
    print(f"Wrote reading-order report to {report_path}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Diagnose Kraken page segmentation separately from line recognition.

This opt-in research tool never changes the application's production OCR path.
It runs the normal full-page pipeline, exports Kraken's ALTO segmentation,
then recognizes the resulting line crops with segmentation disabled. An
optional reviewed-crops JSON file lets a human replace automatic crop bounds.
"""

from __future__ import annotations

import argparse
from difflib import SequenceMatcher
import hashlib
import importlib.util
import json
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run_command(command: list[str]) -> float:
    started = time.perf_counter()
    subprocess.run(command, check=True, capture_output=True, text=True)
    return round((time.perf_counter() - started) * 1000, 2)


def load_metrics_module() -> Any:
    path = Path(__file__).with_name("run-kraken.py")
    spec = importlib.util.spec_from_file_location("pdf_utils_kraken_metrics", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load benchmark metrics from {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def parse_alto_lines(path: Path) -> list[list[tuple[int, int]]]:
    root = ET.parse(path).getroot()
    lines: list[list[tuple[int, int]]] = []
    for element in root.iter():
        if element.tag.rsplit("}", 1)[-1] != "TextLine":
            continue
        polygon = next(
            (
                child
                for child in element.iter()
                if child.tag.rsplit("}", 1)[-1] == "Polygon"
            ),
            None,
        )
        points = []
        if polygon is not None:
            for pair in polygon.attrib.get("POINTS", "").split():
                try:
                    x, y = pair.split(",", 1)
                    points.append((int(float(x)), int(float(y))))
                except (TypeError, ValueError):
                    continue
        if len(points) < 3:
            try:
                left = int(float(element.attrib["HPOS"]))
                top = int(float(element.attrib["VPOS"]))
                right = left + int(float(element.attrib["WIDTH"]))
                bottom = top + int(float(element.attrib["HEIGHT"]))
            except (KeyError, TypeError, ValueError):
                continue
            points = [(left, top), (right, top), (right, bottom), (left, bottom)]
        lines.append(points)
    return lines


def automatic_crops(
    polygons: list[list[tuple[int, int]]],
    image_size: tuple[int, int],
    padding: int,
) -> list[dict[str, int]]:
    width, height = image_size
    crops = []
    for index, points in enumerate(polygons, start=1):
        left = max(0, min(point[0] for point in points) - padding)
        top = max(0, min(point[1] for point in points) - padding)
        right = min(width, max(point[0] for point in points) + padding + 1)
        bottom = min(height, max(point[1] for point in points) + padding + 1)
        if right <= left or bottom <= top:
            continue
        crops.append(
            {
                "id": f"line-{index:04d}",
                "x": left,
                "y": top,
                "width": right - left,
                "height": bottom - top,
                "order": index,
            }
        )
    return crops


def reviewed_crops(
    path: Path, image_hash: str, image_size: tuple[int, int]
) -> list[dict[str, int]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("imageSha256") != image_hash:
        raise SystemExit("Reviewed crop manifest imageSha256 does not match the input.")
    crops = payload.get("crops")
    if not isinstance(crops, list) or not crops:
        raise SystemExit("Reviewed crop manifest must contain a non-empty crops array.")

    width, height = image_size
    seen: set[str] = set()
    normalized = []
    for item in crops:
        crop_id = str(item.get("id", "")).strip()
        x, y = int(item["x"]), int(item["y"])
        crop_width, crop_height = int(item["width"]), int(item["height"])
        order = int(item["order"])
        if not crop_id or crop_id in seen:
            raise SystemExit("Reviewed crop IDs must be non-empty and unique.")
        if x < 0 or y < 0 or crop_width <= 0 or crop_height <= 0:
            raise SystemExit(f"Invalid crop geometry for {crop_id}.")
        if x + crop_width > width or y + crop_height > height:
            raise SystemExit(f"Crop {crop_id} extends beyond the source image.")
        seen.add(crop_id)
        normalized.append(
            {
                "id": crop_id,
                "x": x,
                "y": y,
                "width": crop_width,
                "height": crop_height,
                "order": order,
            }
        )
    return sorted(normalized, key=lambda crop: (crop["order"], crop["id"]))


def write_overlay(
    image: Image.Image, polygons: list[list[tuple[int, int]]], output: Path
) -> None:
    overlay = image.convert("RGB")
    draw = ImageDraw.Draw(overlay)
    for index, points in enumerate(polygons, start=1):
        draw.polygon(points, outline="red", width=3)
        draw.text(points[0], str(index), fill="blue", stroke_width=2, stroke_fill="white")
    overlay.save(output)



def align_lines(expected: list[str], recognized: list[str]) -> dict[str, Any]:
    """Describe line-level differences without conflating recognition and segmentation.

    A 1:1 replacement is counted as a substitution. A replacement block with
    different line counts is a boundary-mismatch candidate, not proof of a
    particular split/merge cause. Insertions and deletions remain separate.
    """
    matcher = SequenceMatcher(a=expected, b=recognized, autojunk=False)
    differences = []
    counts = {
        "equalBlocks": 0,
        "matchedLines": 0,
        "insertionBlocks": 0,
        "insertedLines": 0,
        "deletionBlocks": 0,
        "deletedLines": 0,
        "replacementBlocks": 0,
        "oneToOneSubstitutionBlocks": 0,
        "lineBoundaryMismatchBlocks": 0,
        "expectedLineCount": len(expected),
        "recognizedLineCount": len(recognized),
    }
    for operation, a1, a2, b1, b2 in matcher.get_opcodes():
        expected_block = expected[a1:a2]
        recognized_block = recognized[b1:b2]
        if operation == "equal":
            counts["equalBlocks"] += 1
            counts["matchedLines"] += a2 - a1
            continue
        if operation == "insert":
            counts["insertionBlocks"] += 1
            counts["insertedLines"] += b2 - b1
        elif operation == "delete":
            counts["deletionBlocks"] += 1
            counts["deletedLines"] += a2 - a1
        elif operation == "replace":
            counts["replacementBlocks"] += 1
            if a2 - a1 == 1 and b2 - b1 == 1:
                counts["oneToOneSubstitutionBlocks"] += 1
            elif a2 - a1 != b2 - b1:
                counts["lineBoundaryMismatchBlocks"] += 1
        differences.append({
            "operation": operation,
            "expected": expected_block,
            "recognized": recognized_block,
        })
    return {"counts": counts, "differences": differences}

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--fixture-id", required=True)
    parser.add_argument("--image-dir", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--reviewed-crops", type=Path)
    parser.add_argument("--padding", type=int, default=5)
    parser.add_argument("--repeats", type=int, default=2)
    args = parser.parse_args()

    if args.repeats < 2:
        raise SystemExit("--repeats must be at least 2 to assess repeatability.")
    if args.padding < 0:
        raise SystemExit("--padding cannot be negative.")
    if not args.model.is_file():
        raise SystemExit("Model must be an existing, locally reviewed Kraken model file.")

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    fixture = next(
        (item for item in manifest["fixtures"] if item["id"] == args.fixture_id), None
    )
    if fixture is None:
        raise SystemExit(f"Fixture {args.fixture_id!r} is not in the manifest.")

    image_path = args.image_dir / f"{args.fixture_id}.webp"
    truth_path = (args.manifest.parent / fixture["groundTruth"]).resolve()
    if not image_path.is_file() or not truth_path.is_file():
        raise SystemExit("Missing source image or expert transcription.")
    if not args.model.is_file():
        raise SystemExit("Pinned Kraken model file is missing.")

    metrics = load_metrics_module()
    engine_version = subprocess.run(
        ["kraken", "--version"], check=True, capture_output=True, text=True
    ).stdout.strip()
    image_hash = sha256(image_path)
    truth_hash = sha256(truth_path)
    model_hash = sha256(args.model)
    expected = truth_path.read_text(encoding="utf-8")
    args.output_dir.mkdir(parents=True, exist_ok=True)

    with Image.open(image_path) as source:
        image = source.convert("RGB")
    segmentation_path = args.output_dir / "segmentation.alto.xml"
    segmentation_ms = run_command(
        [
            "kraken",
            "-a",
            "--device",
            "cpu",
            "--precision",
            "32-true",
            "-i",
            str(image_path),
            str(segmentation_path),
            "segment",
            "-bl",
        ]
    )
    polygons = parse_alto_lines(segmentation_path)
    if not polygons:
        raise SystemExit("Kraken ALTO output contained no usable line polygons.")

    write_overlay(image, polygons, args.output_dir / "segmentation-overlay.png")
    if args.reviewed_crops:
        crops = reviewed_crops(args.reviewed_crops, image_hash, image.size)
        crop_source = "human-reviewed-manifest"
    else:
        crops = automatic_crops(polygons, image.size, args.padding)
        crop_source = "automatic-ALTO-polygon-bounds-not-human-reviewed"
    if not crops:
        raise SystemExit("No usable line crops were produced.")

    crop_root = args.output_dir / "line-crops"
    crop_root.mkdir(parents=True, exist_ok=True)
    for stale in crop_root.glob("*.png"):
        stale.unlink()
    for crop in crops:
        region = (
            crop["x"],
            crop["y"],
            crop["x"] + crop["width"],
            crop["y"] + crop["height"],
        )
        image.crop(region).save(crop_root / f'{crop["id"]}.png')

    results = []
    for repeat in range(1, args.repeats + 1):
        repeat_dir = args.output_dir / f"repeat-{repeat:02d}"
        repeat_dir.mkdir(parents=True, exist_ok=True)
        full_page_path = repeat_dir / "full-page.txt"
        full_page_ms = run_command(
            [
                "kraken",
                "-i",
                str(image_path),
                str(full_page_path),
                "--device",
                "cpu",
                "--precision",
                "32-true",
                "segment",
                "-bl",
                "ocr",
                "-m",
                str(args.model),
            ]
        )

        repeat_crops = repeat_dir / "line-crops"
        if repeat_crops.exists():
            shutil.rmtree(repeat_crops)
        shutil.copytree(crop_root, repeat_crops)
        line_recognition_ms = run_command(
            [
                "kraken",
                "-I",
                str(repeat_crops / "*.png"),
                "-o",
                ".txt",
                "--device",
                "cpu",
                "--precision",
                "32-true",
                "ocr",
                "-m",
                str(args.model),
                "--no-segmentation",
            ]
        )
        recognized_lines = []
        for crop in crops:
            output_path = repeat_crops / f'{crop["id"]}.txt'
            if not output_path.is_file():
                raise SystemExit(f"Kraken did not produce {output_path.name}.")
            recognized_lines.append(output_path.read_text(encoding="utf-8").strip())
        line_text = "\n".join(recognized_lines)
        full_page_text = full_page_path.read_text(encoding="utf-8")
        line_text_path = repeat_dir / "line-crop-recognition.txt"
        line_text_path.write_text(line_text, encoding="utf-8")

        expected_lines = metrics.normalized_lines(expected)
        recognized_normalized_lines = metrics.normalized_lines(line_text)
        crop_alignment = align_lines(expected_lines, recognized_normalized_lines)
        full_page_alignment = align_lines(
            expected_lines, metrics.normalized_lines(full_page_text)
        )
        results.append(
            {
                "repeat": repeat,
                "fullPage": {
                    "elapsedMs": full_page_ms,
                    "sha256": sha256(full_page_path),
                    "metrics": metrics.score(expected, full_page_text),
                    "lineAlignment": full_page_alignment,
                },
                "lineCrops": {
                    "elapsedMs": line_recognition_ms,
                    "textSha256": hashlib.sha256(line_text.encode("utf-8")).hexdigest(),
                    "metrics": metrics.score(expected, line_text),
                    "lineCount": len(recognized_lines),
                    "lineAlignment": crop_alignment,
                },
            }
        )

    report = {
        "schemaVersion": 1,
        "fixtureId": args.fixture_id,
        "engineVersion": engine_version,
        "model": "PP-OCRv6-medium/multilingual",
        "modelSha256": model_hash,
        "imageSha256": image_hash,
        "groundTruthSha256": truth_hash,
        "imageSize": {"width": image.width, "height": image.height},
        "segmentation": {
            "elapsedMs": segmentation_ms,
            "linePolygonCount": len(polygons),
            "overlay": "segmentation-overlay.png",
            "cropSource": crop_source,
            "cropCount": len(crops),
            "crops": crops,
        },
        "repeats": results,
        "interpretation": (
            "Automatic polygon crops are diagnostic only, not expert-reviewed. "
            "Use --reviewed-crops with imageSha256-pinned coordinates before "
            "treating line-crop recognition as a segmentation-bypass comparison. "
            "Line alignment is a diagnostic and does not by itself establish "
            "reading-order correctness."
        ),
    }
    (args.output_dir / "diagnostic.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote Kraken segmentation diagnostic to {args.output_dir}")


if __name__ == "__main__":
    main()

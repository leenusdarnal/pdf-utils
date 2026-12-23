#!/usr/bin/env python3
"""Run a reviewed local Kraken model and emit scored, shared JSONL records."""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import tempfile
import time
from difflib import SequenceMatcher
import unicodedata
from pathlib import Path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def edit_distance(expected: list[str], actual: list[str], unknown_glyph: bool = False) -> int:
    previous = list(range(len(actual) + 1))
    for row, expected_value in enumerate(expected, start=1):
        current = [row]
        for column, actual_value in enumerate(actual, start=1):
            substitution = 0 if expected_value == actual_value or (
                unknown_glyph and expected_value == chr(0xFFFD)
            ) else 1
            current.append(
                min(current[-1] + 1, previous[column] + 1, previous[column - 1] + substitution)
            )
        previous = current
    return previous[-1]


def profile(expected: str, actual: str, normalized: bool) -> dict[str, float | int]:
    if normalized:
        def clean(value: str) -> str:
            folded = unicodedata.normalize("NFKC", value).upper()
            return " ".join(
                "".join(
                    char
                    if char == chr(0xFFFD) or unicodedata.category(char)[0] in {"L", "N"}
                    else " "
                    for char in folded
                ).split()
            )

        expected_text, actual_text = clean(expected), clean(actual)
    else:
        expected_text = " ".join(unicodedata.normalize("NFC", expected).split())
        actual_text = " ".join(unicodedata.normalize("NFC", actual).split())

    expected_words = expected_text.split() if expected_text else []
    actual_words = actual_text.split() if actual_text else []
    expected_chars = list(expected_text.replace(" ", "") if normalized else expected_text)
    actual_chars = list(actual_text.replace(" ", "") if normalized else actual_text)
    word_errors = edit_distance(expected_words, actual_words)
    char_errors = edit_distance(expected_chars, actual_chars, unknown_glyph=True)
    wer = word_errors / len(expected_words) if expected_words else 0.0
    cer = char_errors / len(expected_chars) if expected_chars else 0.0
    return {
        "wordErrorRate": wer,
        "characterErrorRate": cer,
        "wordAccuracy": max(0.0, 1.0 - wer),
        "characterAccuracy": max(0.0, 1.0 - cer),
        "expectedWords": len(expected_words),
        "recognizedWords": len(actual_words),
        "expectedCharacters": len(expected_chars),
        "recognizedCharacters": len(actual_chars),
    }



def align_lines(expected: list[str], recognized: list[str]) -> dict[str, object]:
    """Summarize line differences without treating them as OCR-only errors.

    A 1:1 replacement is a substitution. A replacement block with different
    line counts is a boundary-mismatch candidate, not proof of a specific
    split/merge cause. Insertions and deletions remain separate.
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

def normalized_lines(value: str) -> list[str]:
    lines = []
    for line in value.splitlines():
        folded = unicodedata.normalize("NFKC", line).upper()
        cleaned = " ".join(
            "".join(
                char
                if char == chr(0xFFFD) or unicodedata.category(char)[0] in {"L", "N"}
                else " "
                for char in folded
            ).split()
        )
        if cleaned:
            lines.append(cleaned)
    return lines


def score(expected: str, actual: str) -> dict[str, object]:
    expected_lines = normalized_lines(expected)
    actual_lines = normalized_lines(actual)
    line_sequence_error_rate = (
        edit_distance(expected_lines, actual_lines) / len(expected_lines)
        if expected_lines else 0.0
    )
    return {
        "diplomatic": profile(expected, actual, normalized=False),
        "normalized": profile(expected, actual, normalized=True),
        "lineSequenceErrorRate": line_sequence_error_rate,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--image-dir", type=Path, required=True)
    args = parser.parse_args()

    if not args.model.is_file():
        raise SystemExit("Model must be an existing, locally reviewed Kraken model file.")

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    version = subprocess.run(
        ["kraken", "--version"], check=True, capture_output=True, text=True
    ).stdout.strip()
    records = []
    for fixture in manifest["fixtures"]:
        image_path = args.image_dir / f'{fixture["id"]}.webp'
        truth_path = (args.manifest.parent / fixture["groundTruth"]).resolve()
        if not image_path.is_file() or not truth_path.is_file():
            raise SystemExit(f'Missing image or transcription for {fixture["id"]}')

        with tempfile.TemporaryDirectory(prefix="kraken-ocr-") as temporary:
            output_path = Path(temporary) / "recognized.txt"
            command_started = time.perf_counter()
            subprocess.run(
                [
                    "kraken", "-i", str(image_path), str(output_path),
                    "--device", "cpu", "--precision", "32-true",
                    "segment", "-bl", "ocr", "-m", str(args.model),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            command_ms = (time.perf_counter() - command_started) * 1000
            recognized = output_path.read_text(encoding="utf-8")
        expected = truth_path.read_text(encoding="utf-8")

        records.append({
            "schemaVersion": 1,
            "engine": "kraken",
            "engineVersion": version,
            "model": "PP-OCRv6-medium/multilingual",
            "modelSource": "https://doi.org/10.5281/zenodo.21788410",
            "modelLicense": "Apache-2.0",
            "modelSha256": sha256(args.model),
            "fixtureId": fixture["id"],
            "language": fixture.get("language"),
            "imageSha256": sha256(image_path),
            "groundTruthSha256": sha256(truth_path),
            "text": recognized,
            "timing": {
                "initializationMs": None,
                "inferenceMs": None,
                "endToEndMs": round(command_ms, 2),
            },
            "runtime": {"backend": "offline-cli", "worker": False},
            "metrics": score(expected, recognized),
        })

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        "".join(json.dumps(item, ensure_ascii=False) + chr(10) for item in records),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Run Kraken's multilingual line recognizer on the pinned Arabic holdout."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import platform
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
from pathlib import Path


DATASET_DOI = "10.5281/zenodo.21702529"
MODEL_DOI = "10.5281/zenodo.21788410"


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def edit_distance(left: list[str], right: list[str]) -> int:
    if len(left) > len(right):
        left, right = right, left
    previous = list(range(len(left) + 1))
    for row, right_value in enumerate(right, start=1):
        current = [row]
        for column, left_value in enumerate(left, start=1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[column] + 1,
                    previous[column - 1] + (left_value != right_value),
                )
            )
        previous = current
    return previous[-1]


def normalize_text(value: str) -> str:
    return " ".join(unicodedata.normalize("NFC", value).split())


def score_profile(reference: str, prediction: str) -> dict[str, int | float | None]:
    reference_words = reference.split()
    prediction_words = prediction.split()
    reference_characters = list(reference)
    prediction_characters = list(prediction)
    word_errors = edit_distance(reference_words, prediction_words)
    character_errors = edit_distance(reference_characters, prediction_characters)
    return {
        "referenceCharacters": len(reference_characters),
        "predictionCharacters": len(prediction_characters),
        "characterErrors": character_errors,
        "characterErrorRate": (
            character_errors / len(reference_characters) if reference_characters else None
        ),
        "referenceWords": len(reference_words),
        "predictionWords": len(prediction_words),
        "wordErrors": word_errors,
        "wordErrorRate": word_errors / len(reference_words) if reference_words else None,
    }


def score_text(reference: str, prediction: str) -> dict[str, dict[str, int | float | None]]:
    normalized_reference = normalize_text(reference)
    normalized_prediction = normalize_text(prediction)
    return {
        "diplomatic": score_profile(reference, prediction),
        "normalized": score_profile(normalized_reference, normalized_prediction),
    }


def percentile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, int(math.ceil(fraction * len(ordered))) - 1))
    return ordered[index]


def summarize(records: list[dict[str, object]]) -> dict[str, object]:
    summary: dict[str, object] = {
        "lineCount": len(records),
        "failedLines": sum(1 for record in records if record.get("error")),
        "emptyPredictions": sum(1 for record in records if not str(record["prediction"]).strip()),
        "corpusWeighted": {},
        "perLineNormalizedWER": {},
        "perLineNormalizedCER": {},
    }
    weighted: dict[str, dict[str, int | float | None]] = {}
    for profile_name in ("diplomatic", "normalized"):
        for metric, error_key, reference_key in (
            ("WER", "wordErrors", "referenceWords"),
            ("CER", "characterErrors", "referenceCharacters"),
        ):
            errors = sum(int(record["metrics"][profile_name][error_key]) for record in records)
            reference_units = sum(
                int(record["metrics"][profile_name][reference_key]) for record in records
            )
            weighted[profile_name + metric] = {
                "errors": errors,
                "referenceCount": reference_units,
                "errorRate": errors / reference_units if reference_units else None,
            }
    summary["corpusWeighted"] = weighted

    for metric_name, metric_key in (
        ("perLineNormalizedWER", "wordErrorRate"),
        ("perLineNormalizedCER", "characterErrorRate"),
    ):
        values = [
            float(record["metrics"]["normalized"][metric_key])
            for record in records
            if record["metrics"]["normalized"][metric_key] is not None
        ]
        worst = max(
            records,
            key=lambda record: float(record["metrics"]["normalized"][metric_key] or -1),
            default=None,
        )
        worst_metrics = worst["metrics"]["normalized"] if worst else {}
        summary[metric_name] = {
            "median": percentile(values, 0.5),
            "p95": percentile(values, 0.95),
            "worst": (
                {
                    "image": worst["image"],
                    "errorRate": worst_metrics[metric_key],
                    "errors": worst_metrics[
                        "wordErrors" if metric_key == "wordErrorRate" else "characterErrors"
                    ],
                    "referenceUnits": worst_metrics[
                        "referenceWords"
                        if metric_key == "wordErrorRate"
                        else "referenceCharacters"
                    ],
                }
                if worst
                else None
            ),
        }
    return summary


def build_kraken_command(
    staged: Path, filenames: list[str], model_path: Path
) -> list[str]:
    command = ["kraken"]
    for filename in filenames:
        image_path = staged / filename
        output_path = staged / (filename + ".txt")
        command.extend(["-i", str(image_path), str(output_path)])
    command.extend(
        [
            "--device",
            "cpu",
            "--precision",
            "32-true",
            "ocr",
            "-m",
            str(model_path),
            "--no-segmentation",
            "--base-dir",
            "R",
        ]
    )
    return command


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--corpus-dir", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--limit", type=int, help="Optional smoke-test limit; not full acceptance.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    corpus_dir = args.corpus_dir.resolve()
    model_path = args.model.resolve()
    output_dir = args.output_dir.resolve()
    manifest_path = corpus_dir / "corpus-manifest.json"
    holdout_path = corpus_dir / "real_holdout_test.jsonl"
    image_dir = corpus_dir / "images"

    if not model_path.is_file() or model_path.stat().st_size == 0:
        raise SystemExit("A non-empty, locally verified Kraken model file is required.")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("dataset", {}).get("doi") != DATASET_DOI:
        raise SystemExit("Unexpected Arabic corpus DOI in corpus manifest.")
    if sha256_file(holdout_path) != manifest.get("holdoutSha256"):
        raise SystemExit("The Arabic holdout manifest hash does not match its corpus manifest.")

    source_records = [
        json.loads(line)
        for line in holdout_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    expected_count = int(manifest["dataset"]["expectedLines"])
    if len(source_records) != expected_count:
        raise SystemExit(f"Expected {expected_count} lines, found {len(source_records)}.")
    if args.limit is not None and args.limit <= 0:
        raise SystemExit("--limit must be a positive integer.")
    selected = source_records[: args.limit] if args.limit else source_records
    if len({record["image"] for record in selected}) != len(selected):
        raise SystemExit("The Arabic holdout contains duplicate image names.")

    image_paths: dict[str, Path] = {}
    image_hashes: dict[str, str] = {}
    ground_truth_hashes: dict[str, str] = {}
    for record in selected:
        filename = str(record["image"])
        relative = manifest["imagePathByFilename"].get(filename)
        if not relative:
            raise SystemExit(f"No verified archive path is recorded for {filename}.")
        image_path = (image_dir / relative).resolve()
        if not image_path.is_relative_to(image_dir.resolve()) or not image_path.is_file():
            raise SystemExit(f"Missing or unsafe image path for {filename}.")
        image_paths[filename] = image_path
        image_hashes[filename] = sha256_file(image_path)
        ground_truth_hashes[filename] = sha256_bytes(str(record["text"]).encode("utf-8"))

    version_result = subprocess.run(
        ["kraken", "--version"], check=True, capture_output=True, text=True, timeout=30
    )
    engine_version = (version_result.stdout or version_result.stderr).strip()
    model_sha256 = sha256_file(model_path)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, object]] = []
    with tempfile.TemporaryDirectory(prefix="kraken-arabic-lines-") as temporary:
        staged = Path(temporary) / "images"
        staged.mkdir()
        for filename, source in image_paths.items():
            shutil.copyfile(source, staged / filename)

        command = build_kraken_command(staged, list(image_paths), model_path)
        started = time.perf_counter()
        result = subprocess.run(
            command,
            check=False,
            capture_output=True,
            text=True,
            timeout=80 * 60,
        )
        elapsed_ms = (time.perf_counter() - started) * 1000
        if result.returncode != 0:
            raise SystemExit(
                "Kraken recognition failed (exit "
                + str(result.returncode)
                + "):\n"
                + (result.stderr or result.stdout)[-8000:]
            )

        for record in selected:
            filename = str(record["image"])
            output_path = staged / (filename + ".txt")
            if not output_path.is_file():
                produced = sorted(path.name for path in staged.iterdir() if path.is_file())
                raise SystemExit(
                    f"Kraken did not produce output for {filename}. "
                    f"Expected {output_path.name}; produced files: {produced[-20:]}. "
                    f"stdout: {result.stdout[-4000:]}; stderr: {result.stderr[-4000:]}"
                )
            prediction = output_path.read_text(encoding="utf-8")
            reference = str(record["text"])
            records.append(
                {
                    "schemaVersion": 1,
                    "engine": "kraken",
                    "engineVersion": engine_version,
                    "model": "PP-OCRv6-medium/multilingual",
                    "modelSource": "https://doi.org/" + MODEL_DOI,
                    "modelLicense": "Apache-2.0",
                    "modelSha256": model_sha256,
                    "datasetDoi": DATASET_DOI,
                    "datasetLicense": "CC BY 4.0",
                    "lineIndex": int(record.get("lineIndex", len(records) + 1)),
                    "image": filename,
                    "imageSha256": image_hashes[filename],
                    "groundTruthSha256": ground_truth_hashes[filename],
                    "reference": reference,
                    "prediction": prediction,
                    "elapsedMs": None,
                    "error": None,
                    "metrics": score_text(reference, prediction),
                }
            )

    output_path = output_dir / "arabic-kraken-lines.jsonl"
    output_path.write_text(
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records),
        encoding="utf-8",
    )
    summary = {
        "schemaVersion": 1,
        "dataset": {
            "doi": DATASET_DOI,
            "license": "CC BY 4.0",
            "holdoutSha256": manifest["holdoutSha256"],
            "evaluatedLines": len(records),
            "declaredHoldoutLines": expected_count,
            "fullPublisherHoldoutEvaluated": len(records) == expected_count,
            "trainingDataDownloaded": False,
        },
        "engine": {
            "name": "Kraken",
            "version": engine_version,
            "model": "PP-OCRv6-medium/multilingual",
            "modelDoi": MODEL_DOI,
            "modelLicense": "Apache-2.0",
            "modelSha256": model_sha256,
            "modelBytes": model_path.stat().st_size,
            "device": "cpu",
            "precision": "32-true",
            "segmentation": "disabled; publisher-provided line crops",
        },
        "runtime": {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
            "architecture": platform.machine(),
            "batchElapsedMs": round(elapsed_ms, 3),
            "meanMsPerLine": round(elapsed_ms / len(records), 3) if records else None,
        },
        "summary": summarize(records),
        "rawResultsFile": output_path.name,
        "executionLimit": args.limit,
    }
    (output_dir / "arabic-kraken-summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(summary["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

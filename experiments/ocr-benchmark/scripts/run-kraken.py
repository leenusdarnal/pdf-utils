#!/usr/bin/env python3
"""Run an explicitly installed local Kraken model and emit shared JSONL records."""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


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
            subprocess.run(
                [
                    "kraken", "-i", str(image_path), str(output_path),
                    "binarize", "segment", "ocr", "-m", str(args.model),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            recognized = output_path.read_text(encoding="utf-8")

        records.append({
            "schemaVersion": 1,
            "engine": "kraken",
            "engineVersion": version,
            "model": str(args.model),
            "modelSha256": sha256(args.model),
            "fixtureId": fixture["id"],
            "imageSha256": sha256(image_path),
            "groundTruthSha256": sha256(truth_path),
            "text": recognized,
            "timing": {"initializationMs": None, "inferenceMs": None},
            "runtime": {"backend": "offline-cli", "worker": False},
        })

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in records),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()

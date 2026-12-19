#!/usr/bin/env python3
"""Fetch the pinned Kraken PP-OCRv6 medium model and verify its published MD5."""

from __future__ import annotations

import argparse
import hashlib
import urllib.request
from pathlib import Path

MODEL_URL = "https://zenodo.org/records/21788410/files/medium.safetensors?download=1"
EXPECTED_MD5 = "e3411a453ce3b9e9efae3f8631d85762"
EXPECTED_BYTES_MIN = 60_000_000


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("artifacts/kraken-model/medium.safetensors"),
    )
    args = parser.parse_args()

    args.output.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(
        MODEL_URL,
        headers={"User-Agent": "pdf-utils-ocr-benchmark/1.0"},
    )
    digest = hashlib.md5(usedforsecurity=False)
    total = 0
    temporary = args.output.with_suffix(args.output.suffix + ".part")
    try:
        with urllib.request.urlopen(request, timeout=180) as response, temporary.open("wb") as stream:
            if response.status != 200:
                raise SystemExit(f"Model download failed with HTTP {response.status}")
            while chunk := response.read(1024 * 1024):
                stream.write(chunk)
                digest.update(chunk)
                total += len(chunk)
        actual_md5 = digest.hexdigest()
        if total < EXPECTED_BYTES_MIN or actual_md5 != EXPECTED_MD5:
            raise SystemExit(
                f"Model integrity check failed: bytes={total}, md5={actual_md5}; "
                f"expected md5={EXPECTED_MD5}"
            )
        temporary.replace(args.output)
    finally:
        temporary.unlink(missing_ok=True)

    print(f"Verified Kraken PP-OCRv6 medium model: {args.output}")
    print(f"bytes={total} md5={EXPECTED_MD5}")


if __name__ == "__main__":
    main()

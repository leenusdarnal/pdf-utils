#!/usr/bin/env python3
"""Download the pinned corpus once for offline engines and record exact hashes."""

from __future__ import annotations

import argparse
import hashlib
import json
import urllib.request
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument(
        "--fixture-id",
        action="append",
        dest="fixture_ids",
        help="Download only this fixture ID; may be repeated.",
    )
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    fixtures = manifest["fixtures"]
    if args.fixture_ids:
        available = {fixture["id"] for fixture in fixtures}
        unknown = sorted(set(args.fixture_ids) - available)
        if unknown:
            raise SystemExit(f"Unknown fixture ID(s): {', '.join(unknown)}")
        requested = set(args.fixture_ids)
        fixtures = [fixture for fixture in fixtures if fixture["id"] in requested]
    args.output_dir.mkdir(parents=True, exist_ok=True)
    records = []
    for fixture in fixtures:
        destination = args.output_dir / f'{fixture["id"]}.webp'
        request = urllib.request.Request(
            fixture["imageUrl"], headers={"User-Agent": "pdf-utils-ocr-benchmark/1.0"}
        )
        with urllib.request.urlopen(request, timeout=120) as response:
            content_type = response.headers.get("Content-Type", "")
            payload = response.read()
        if "image/webp" not in content_type:
            raise SystemExit(f'{fixture["id"]}: unexpected content type {content_type!r}')
        if not payload:
            raise SystemExit(f'{fixture["id"]}: empty image response')
        destination.write_bytes(payload)
        records.append({
            "fixtureId": fixture["id"],
            "path": destination.name,
            "bytes": len(payload),
            "contentType": content_type,
            "imageSha256": hashlib.sha256(payload).hexdigest(),
        })

    (args.output_dir / "manifest.json").write_text(
        json.dumps({"datasetRevision": manifest["datasetRevision"], "fixtures": records}, indent=2)
        + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()

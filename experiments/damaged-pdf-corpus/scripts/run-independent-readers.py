#!/usr/bin/env python3
"""Run bounded, independent-reader baselines for the pinned synthetic PDF pilot.

Only the acquisition step accesses the network, retrieving Git blobs from the
exact upstream Git commit pinned in candidates.json. Parser processes receive
local files only and are constrained by CPU, address-space, file-size,
file-descriptor, and wall-clock limits. Raw inputs and renderings remain in a
temporary directory; only the JSON summary is written to the requested output.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import resource
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from typing import Any

UPSTREAM_REPOSITORY = "mintfax/pdfbin"
UPSTREAM_REVISION = "12f80d37bb47e62429d53694afdecdf233972dca"
MAX_INPUT_BYTES = 10 * 1024 * 1024
MAX_OUTPUT_BYTES = 8 * 1024 * 1024
MAX_ADDRESS_SPACE_BYTES = 1024 * 1024 * 1024
CPU_SECONDS = 8
WALL_SECONDS = 12
MAX_OPEN_FILES = 32


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git_blob_sha(data: bytes) -> str:
    header = f"blob {len(data)}\0".encode("ascii")
    return hashlib.sha1(header + data).hexdigest()


def github_blob(sha: str) -> bytes:
    if len(sha) != 40 or any(char not in "0123456789abcdef" for char in sha):
        raise ValueError(f"Invalid Git blob SHA: {sha}")
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "pdf-utils-damaged-pdf-independent-readers",
    }
    if os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {os.environ['GITHUB_TOKEN']}"
    request = urllib.request.Request(
        f"https://api.github.com/repos/{UPSTREAM_REPOSITORY}/git/blobs/{sha}",
        headers=headers,
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        payload = json.loads(response.read())
    if payload.get("encoding") != "base64":
        raise ValueError(f"GitHub blob {sha} was not returned as base64.")
    data = base64.b64decode(payload["content"], validate=False)
    if payload.get("sha") != sha or git_blob_sha(data) != sha:
        raise ValueError(f"Git blob integrity check failed for {sha}.")
    return data


def verify_catalog(manifest: dict[str, Any]) -> tuple[dict[str, Any], str]:
    source = manifest["source"]
    if source.get("repository") != f"https://github.com/{UPSTREAM_REPOSITORY}":
        raise ValueError("Unexpected upstream repository.")
    if source.get("revision") != UPSTREAM_REVISION:
        raise ValueError("Manifest upstream revision does not match reviewed pin.")
    catalog_sha = source["catalog_blob_sha"]
    catalog = json.loads(github_blob(catalog_sha))
    by_id = {item["id"]: item for item in catalog["fixtures"]}
    for fixture in manifest["fixtures"]:
        upstream = by_id.get(fixture["id"])
        if upstream is None:
            raise ValueError(f"{fixture['id']}: missing from pinned upstream catalog.")
        for manifest_key in ("url", "license", "size_bytes", "sha256"):
            if fixture[manifest_key] != upstream[manifest_key]:
                raise ValueError(
                    f"{fixture['id']}: manifest {manifest_key} differs from catalog."
                )
        if fixture["license"] != "CC0-1.0":
            raise ValueError(f"{fixture['id']}: licence is not CC0-1.0.")
    return catalog, catalog_sha


def acquire_fixture(fixture: dict[str, Any]) -> bytes:
    if fixture["size_bytes"] > MAX_INPUT_BYTES:
        raise ValueError(f"{fixture['id']}: declared input exceeds size limit.")
    data = github_blob(fixture["source_blob_sha"])
    if len(data) != fixture["size_bytes"]:
        raise ValueError(f"{fixture['id']}: byte count does not match manifest.")
    if len(data) > MAX_INPUT_BYTES:
        raise ValueError(f"{fixture['id']}: actual input exceeds size limit.")
    if sha256_bytes(data) != fixture["sha256"]:
        raise ValueError(f"{fixture['id']}: SHA-256 does not match manifest.")
    return data


def process_limits(address_space_bytes: int = MAX_ADDRESS_SPACE_BYTES) -> None:
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS + 1))
    resource.setrlimit(
        resource.RLIMIT_AS,
        (address_space_bytes, address_space_bytes),
    )
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_OUTPUT_BYTES, MAX_OUTPUT_BYTES))
    resource.setrlimit(resource.RLIMIT_NOFILE, (MAX_OPEN_FILES, MAX_OPEN_FILES))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def run_command(
    command: list[str],
    cwd: Path | None = None,
    address_space_bytes: int = MAX_ADDRESS_SPACE_BYTES,
) -> dict[str, Any]:
    started = time.perf_counter()
    try:
        completed = subprocess.run(
            command,
            cwd=cwd,
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=WALL_SECONDS,
            preexec_fn=lambda: process_limits(address_space_bytes),
            env={
                "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
                "HOME": str(cwd or Path("/tmp")),
                "TMPDIR": str(cwd or Path("/tmp")),
                "LANG": "C.UTF-8",
                "LC_ALL": "C.UTF-8",
            },
        )
        return {
            "command": command,
            "exitCode": completed.returncode,
            "timedOut": False,
            "durationMs": round((time.perf_counter() - started) * 1000, 2),
            "stdout": completed.stdout[:8000],
            "stderr": completed.stderr[:8000],
        }
    except subprocess.TimeoutExpired as error:
        def decode(value: Any) -> str:
            if isinstance(value, bytes):
                return value.decode("utf-8", errors="replace")[:8000]
            return str(value or "")[:8000]
        return {
            "command": command,
            "exitCode": None,
            "timedOut": True,
            "durationMs": round((time.perf_counter() - started) * 1000, 2),
            "stdout": decode(error.stdout),
            "stderr": decode(error.stderr),
        }
    except OSError as error:
        return {
            "command": command,
            "exitCode": None,
            "timedOut": False,
            "durationMs": round((time.perf_counter() - started) * 1000, 2),
            "stdout": "",
            "stderr": f"{type(error).__name__}: {error}",
        }


def artifact_metadata(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    size = path.stat().st_size
    if size > MAX_OUTPUT_BYTES:
        return {"sizeBytes": size, "sha256": None, "rejected": "output exceeds size limit"}
    return {"sizeBytes": size, "sha256": sha256_bytes(path.read_bytes())}


def baseline_fixture(
    fixture: dict[str, Any],
    data: bytes,
    root: Path,
    pdfjs_script: Path,
) -> dict[str, Any]:
    input_path = root / f"{fixture['id']}.pdf"
    input_path.write_bytes(data)
    raster_prefix = root / f"{fixture['id']}-poppler"
    mupdf_raster = root / f"{fixture['id']}-mupdf.png"
    commands = {
        "qpdfCheck": run_command(["qpdf", "--check", str(input_path)], root),
        "qpdfPageCount": run_command(["qpdf", "--show-npages", str(input_path)], root),
        "popplerInfo": run_command(["pdfinfo", str(input_path)], root),
        "popplerText": run_command(["pdftotext", str(input_path), "-"], root),
        "popplerRaster": run_command(
            [
                "pdftoppm", "-png", "-f", "1", "-l", "1", "-singlefile",
                "-scale-to", "1000", str(input_path), str(raster_prefix),
            ],
            root,
        ),
        "mupdfInfo": run_command(["mutool", "info", str(input_path)], root),
        "mupdfRaster": run_command(
            ["mutool", "draw", "-o", str(mupdf_raster), "-r", "72", str(input_path), "1"],
            root,
        ),
        "pdfjs": run_command(
            ["node", "--max-old-space-size=512", str(pdfjs_script.resolve()), str(input_path)],
            root,
            address_space_bytes=16 * 1024 * 1024 * 1024,
        ),
    }
    commands["popplerRasterOutput"] = artifact_metadata(Path(f"{raster_prefix}.png"))
    commands["mupdfRasterOutput"] = artifact_metadata(mupdf_raster)
    try:
        pdfjs_result = json.loads(commands["pdfjs"]["stdout"])
    except (TypeError, ValueError):
        pdfjs_result = None
    text_output = commands["popplerText"]["stdout"]
    commands["popplerTextSummary"] = {
        "utf8Bytes": len(text_output.encode("utf-8")),
        "sha256": sha256_bytes(text_output.encode("utf-8")),
        "preview": text_output[:250],
    }
    return {
        "id": fixture["id"],
        "input": {
            "sizeBytes": len(data),
            "sha256": sha256_bytes(data),
            "gitBlobSha": git_blob_sha(data),
        },
        "readers": commands,
        "pdfjsParsedResult": pdfjs_result,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--pdfjs-script", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    if manifest.get("status") != "integrity-verified-partially-baselined":
        raise SystemExit("Manifest status is not the expected partially-baselined state.")
    catalog, catalog_sha = verify_catalog(manifest)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    results = []
    with tempfile.TemporaryDirectory(prefix="damaged-pdf-baseline-") as directory:
        root = Path(directory)
        for fixture in manifest["fixtures"]:
            results.append(
                baseline_fixture(fixture, acquire_fixture(fixture), root, args.pdfjs_script)
            )
    report = {
        "schemaVersion": 1,
        "upstreamRepository": UPSTREAM_REPOSITORY,
        "upstreamRevision": UPSTREAM_REVISION,
        "catalogGitBlobSha": catalog_sha,
        "catalogEntryCount": len(catalog["fixtures"]),
        "inputCount": len(results),
        "limits": {
            "cpuSeconds": CPU_SECONDS,
            "wallSeconds": WALL_SECONDS,
            "nativeReaderAddressSpaceBytes": MAX_ADDRESS_SPACE_BYTES,
            "pdfjsAddressSpaceBytes": 16 * 1024 * 1024 * 1024,
            "nodeOldSpaceBytes": 512 * 1024 * 1024,
            "outputFileBytes": MAX_OUTPUT_BYTES,
            "openFileLimit": MAX_OPEN_FILES,
        },
        "tools": {
            "qpdf": version_command(["qpdf", "--version"]),
            "poppler": version_command(["pdfinfo", "-v"]),
            "mupdf": version_command(["mutool", "-v"]),
            "node": version_command(["node", "--version"]),
        },
        "results": results,
        "limitations": [
            "Parser open/recovery is not repair success.",
            "The candidates are synthetic corruptions from one generated base, not independent real-world documents.",
            "PDF.js text and geometry results do not replace pixel-level visual comparison.",
            "Raster sizes and hashes are diagnostic signals only; no human visual ground truth was supplied.",
            "The runner is a GitHub-hosted isolated job; parser children are resource-limited but are not a formal OS sandbox.",
            "No application repair behavior or production OCR path is exercised.",
        ],
    }
    args.output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote damaged-PDF independent-reader summary to {args.output}")


def version_command(command: list[str]) -> dict[str, Any]:
    return run_command(command)


if __name__ == "__main__":
    main()

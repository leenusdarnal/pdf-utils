#!/usr/bin/env python3
"""Profile Kraken model initialization and page inference in one CPU process.

This is an opt-in research tool. It does not change the application's OCR
implementation or production default. It uses Kraken's task API with the same
CPU/full-precision defaults as the existing offline CLI benchmark, then runs
the CLI once per image as an output-parity and end-to-end timing reference.

Memory is sampled from Linux /proc. The process-tree RSS sum can double-count
shared pages, and periodic sampling can miss short-lived peaks; it is not PSS
or a device-memory acceptance measurement.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import contextmanager
from importlib import metadata, resources
from pathlib import Path
from typing import Iterator

SCRIPT_STARTED = time.perf_counter()


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_rss_bytes(pid: int, proc_root: Path = Path("/proc")) -> int:
    """Read a process' current resident set size from procfs."""
    status = proc_root / str(pid) / "status"
    try:
        lines = status.read_text(encoding="ascii", errors="replace").splitlines()
    except OSError:
        return 0
    for line in lines:
        if line.startswith("VmRSS:"):
            fields = line.split()
            if len(fields) >= 2 and fields[1].isdigit():
                return int(fields[1]) * 1024
    return 0


def child_pids(pid: int, proc_root: Path = Path("/proc")) -> list[int]:
    """Return child PIDs reported by every thread in a process."""
    task_root = proc_root / str(pid) / "task"
    try:
        task_dirs = list(task_root.iterdir())
    except OSError:
        return []
    found: set[int] = set()
    for task_dir in task_dirs:
        children = task_dir / "children"
        try:
            values = children.read_text(encoding="ascii").split()
        except OSError:
            continue
        found.update(int(value) for value in values if value.isdigit())
    return sorted(found)


def process_tree_rss_bytes(root_pid: int, proc_root: Path = Path("/proc")) -> int:
    """Sum current RSS for the root process and its recursively found children."""
    total = 0
    pending = [root_pid]
    visited: set[int] = set()
    while pending:
        pid = pending.pop()
        if pid in visited:
            continue
        visited.add(pid)
        total += read_rss_bytes(pid, proc_root)
        pending.extend(child_pids(pid, proc_root))
    return total


class ProcessTreeSampler:
    """Periodic Linux process-tree RSS sampler with per-phase high-water marks."""

    def __init__(
        self,
        interval_ms: int = 50,
        root_pid: int | None = None,
        proc_root: Path = Path("/proc"),
    ) -> None:
        self.interval_ms = interval_ms
        self.root_pid = root_pid if root_pid is not None else os.getpid()
        self.proc_root = proc_root
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._phase: str | None = None
        self._phase_peaks: dict[str, int] = {}
        self._overall_peak = 0
        self._sample_count = 0

    def _sample(self) -> None:
        current = process_tree_rss_bytes(self.root_pid, self.proc_root)
        with self._lock:
            self._sample_count += 1
            self._overall_peak = max(self._overall_peak, current)
            if self._phase:
                self._phase_peaks[self._phase] = max(
                    self._phase_peaks.get(self._phase, 0), current
                )

    def _run(self) -> None:
        while not self._stop.wait(self.interval_ms / 1000):
            self._sample()

    def start(self) -> None:
        if not self.proc_root.is_dir():
            raise RuntimeError("This profiler requires Linux /proc process accounting.")
        self._sample()
        self._thread = threading.Thread(
            target=self._run, name="kraken-memory-sampler", daemon=True
        )
        self._thread.start()

    def begin_phase(self, name: str) -> None:
        with self._lock:
            self._phase = name
        self._sample()

    def end_phase(self) -> None:
        self._sample()
        with self._lock:
            self._phase = None

    @contextmanager
    def phase(self, name: str) -> Iterator[None]:
        self.begin_phase(name)
        try:
            yield
        finally:
            self.end_phase()

    def stop(self) -> None:
        self._sample()
        self._stop.set()
        if self._thread is not None:
            self._thread.join()

    def result(self) -> dict[str, object]:
        with self._lock:
            return {
                "samplingIntervalMs": self.interval_ms,
                "sampleCount": self._sample_count,
                "sampledPeakProcessTreeRssBytes": self._overall_peak,
                "sampledPhasePeakProcessTreeRssBytes": dict(self._phase_peaks),
                "rssSemantics": (
                    "Sum of sampled VmRSS for the Python process and descendants. "
                    "Shared pages may be counted more than once; sampling can miss "
                    "short-lived peaks. This is not PSS or a device memory budget."
                ),
            }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Profile pinned Kraken CPU model load and page inference."
    )
    parser.add_argument(
        "--image",
        type=Path,
        action="append",
        required=True,
        help="Input page image; repeat for each reviewed worst-page fixture.",
    )
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--repeats", type=int, default=2)
    parser.add_argument("--sample-interval-ms", type=int, default=50)
    parser.add_argument("--num-line-workers", type=int, default=2)
    args = parser.parse_args()

    if args.repeats < 2:
        parser.error("--repeats must be at least 2.")
    if args.sample_interval_ms < 10:
        parser.error("--sample-interval-ms must be at least 10.")
    if args.num_line_workers < 0:
        parser.error("--num-line-workers cannot be negative.")
    if not args.model.is_file():
        parser.error("--model must be an existing local model file.")
    if any(not image.is_file() for image in args.image):
        parser.error("Every --image path must be an existing file.")
    if len({image.stem for image in args.image}) != len(args.image):
        parser.error("Input image filenames must have unique stems.")
    if not sys.platform.startswith("linux"):
        parser.error("Process-tree memory sampling currently requires Linux /proc.")
    if shutil.which("kraken") is None:
        parser.error("The pinned Kraken CLI executable was not found on PATH.")
    return args


def main() -> None:
    args = parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    sampler = ProcessTreeSampler(interval_ms=args.sample_interval_ms)
    sampler.start()
    api_results: list[dict[str, object]] = []
    api_text_by_image: dict[Path, list[str]] = {}

    try:
        imports_started = time.perf_counter()
        with sampler.phase("krakenRuntimeImports"):
            from kraken.configs import (
                RecognitionInferenceConfig,
                SegmentationInferenceConfig,
            )
            from kraken.lib.util import open_image
            from kraken.tasks import RecognitionTaskModel, SegmentationTaskModel
            from threadpoolctl import threadpool_limits

            kraken_version = metadata.version("kraken")
            segmentation_resource = resources.files("kraken").joinpath("blla.mlmodel")
            segmentation_resource_path = Path(str(segmentation_resource))
            segmentation_model_hash = (
                sha256_file(segmentation_resource_path)
                if segmentation_resource_path.is_file()
                else None
            )

        kraken_import_ms = round((time.perf_counter() - imports_started) * 1000, 2)
        script_ready_ms = round((time.perf_counter() - SCRIPT_STARTED) * 1000, 2)
        segmentation_config = SegmentationInferenceConfig(
            accelerator="cpu",
            device="auto",
            precision="32-true",
            num_threads=1,
            text_direction="horizontal-lr",
        )
        recognition_config = RecognitionInferenceConfig(
            accelerator="cpu",
            device="auto",
            precision="32-true",
            num_threads=1,
            num_line_workers=args.num_line_workers,
        )

        with threadpool_limits(limits=1):
            started = time.perf_counter()
            with sampler.phase("segmentationModelLoad"):
                segmenter = SegmentationTaskModel.load_model()
            segmentation_load_ms = round((time.perf_counter() - started) * 1000, 2)

            started = time.perf_counter()
            with sampler.phase("recognitionModelLoad"):
                recognizer = RecognitionTaskModel.load_model(str(args.model))
            recognition_load_ms = round((time.perf_counter() - started) * 1000, 2)

            for image_path in args.image:
                with sampler.phase(f"imageLoad:{image_path.stem}"):
                    image = open_image(str(image_path))
                repeat_results = []
                api_texts = []
                for repeat in range(1, args.repeats + 1):
                    with sampler.phase(
                        f"segmentationInference:{image_path.stem}:repeat-{repeat}"
                    ):
                        started = time.perf_counter()
                        segmentation = segmenter.predict(
                            im=image, config=segmentation_config
                        )
                        segmentation_ms = round(
                            (time.perf_counter() - started) * 1000, 2
                        )
                    with sampler.phase(
                        f"recognitionInference:{image_path.stem}:repeat-{repeat}"
                    ):
                        started = time.perf_counter()
                        records = list(
                            recognizer.predict(
                                im=image,
                                segmentation=segmentation,
                                config=recognition_config,
                            )
                        )
                        recognition_ms = round(
                            (time.perf_counter() - started) * 1000, 2
                        )
                    recognized = "\n".join(record.prediction for record in records)
                    output_hash = sha256_bytes(recognized.encode("utf-8"))
                    api_texts.append(recognized)
                    repeat_results.append(
                        {
                            "repeat": repeat,
                            "segmentationMs": segmentation_ms,
                            "recognitionMs": recognition_ms,
                            "lineCount": len(records),
                            "textSha256": output_hash,
                        }
                    )
                api_text_by_image[image_path] = api_texts
                page_stem = image_path.stem
                api_text_path = args.output_dir / f"{page_stem}.api.txt"
                api_text_path.write_text(api_texts[0], encoding="utf-8")
                api_results.append(
                    {
                        "fixtureId": page_stem,
                        "image": str(image_path),
                        "imageSha256": sha256_file(image_path),
                        "imageSize": {"width": image.width, "height": image.height},
                        "apiText": api_text_path.name,
                        "repeatOutputDeterministic": len(
                            {item["textSha256"] for item in repeat_results}
                        )
                        == 1,
                        "repeats": repeat_results,
                    }
                )
    finally:
        sampler.stop()

    cli_results = []
    with tempfile.TemporaryDirectory(prefix="kraken-cli-reference-") as temp_dir:
        temp_root = Path(temp_dir)
        for image_path in args.image:
            cli_output = temp_root / f"{image_path.stem}.txt"
            command = [
                "kraken",
                "-i",
                str(image_path),
                str(cli_output),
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
            started = time.perf_counter()
            completed = subprocess.run(
                command, check=True, capture_output=True, text=True
            )
            cli_ms = round((time.perf_counter() - started) * 1000, 2)
            cli_text = cli_output.read_text(encoding="utf-8")
            cli_text_path = args.output_dir / f"{image_path.stem}.cli.txt"
            cli_text_path.write_text(cli_text, encoding="utf-8")
            cli_hash = sha256_bytes(cli_text.encode("utf-8"))
            api_hashes = [
                sha256_bytes(value.encode("utf-8"))
                for value in api_text_by_image[image_path]
            ]
            cli_results.append(
                {
                    "fixtureId": image_path.stem,
                    "elapsedMs": cli_ms,
                    "textSha256": cli_hash,
                    "textFile": cli_text_path.name,
                    "exactTextMatchesEveryApiRepeat": all(
                        value == cli_hash for value in api_hashes
                    ),
                    "stderr": completed.stderr[-2000:],
                }
            )

    cli_by_id = {str(item["fixtureId"]): item for item in cli_results}
    for page in api_results:
        page["cliReference"] = cli_by_id[str(page["fixtureId"])]

    report = {
        "schemaVersion": 1,
        "purpose": "research-only-model-load-inference-and-memory-profile",
        "engine": "Kraken",
        "engineVersion": kraken_version,
        "pythonVersion": platform.python_version(),
        "platform": platform.platform(),
        "scriptToRuntimeReadyMs": script_ready_ms,
        "model": {
            "recognitionPath": str(args.model),
            "recognitionSha256": sha256_file(args.model),
            "segmentationModel": "Kraken packaged default BLLA model",
            "segmentationPath": str(segmentation_resource_path),
            "segmentationSha256": segmentation_model_hash,
        },
        "configuration": {
            "device": "cpu",
            "precision": "32-true",
            "batchSize": 1,
            "numThreads": 1,
            "numLineWorkers": args.num_line_workers,
            "repeats": args.repeats,
        },
        "initialization": {
            "krakenRuntimeImportMs": kraken_import_ms,
            "segmentationModelLoadMs": segmentation_load_ms,
            "recognitionModelLoadMs": recognition_load_ms,
        },
        "pages": api_results,
        "cliReferences": cli_results,
        "memory": sampler.result(),
        "interpretation": (
            "Model initialization and per-page segmentation/recognition durations "
            "are measured separately in one persistent task-API process. CLI "
            "references include their own process startup and model loading. Exact "
            "text parity is reported per page; timings must not be treated as "
            "directly equivalent until parity is true. RSS is a sampled process-tree "
            "sum, not PSS, and may double-count shared pages or miss short-lived peaks. "
            "No OCR quality or production-default decision is made by this profile."
        ),
    }

    output_path = args.output_dir / "runtime-profile.json"
    output_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote Kraken runtime profile to {output_path}")


if __name__ == "__main__":
    main()

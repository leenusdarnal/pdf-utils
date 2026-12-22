from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path


SCRIPT = (
    Path(__file__).resolve().parents[1]
    / "scripts"
    / "profile-kraken-inference.py"
)
SPEC = importlib.util.spec_from_file_location("profile_kraken_runtime", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError(f"Unable to load profiler module from {SCRIPT}")
PROFILER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PROFILER)


class ProcessTreeRssTests(unittest.TestCase):
    def write_process(
        self, root: Path, pid: int, rss_kb: int, children: list[int]
    ) -> None:
        process = root / str(pid)
        task = process / "task" / str(pid)
        task.mkdir(parents=True)
        (process / "status").write_text(
            f"Name:\tpython\nVmRSS:\t{rss_kb} kB\n", encoding="ascii"
        )
        (task / "children").write_text(
            " ".join(str(child) for child in children), encoding="ascii"
        )

    def test_process_tree_sums_root_and_nested_children(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            proc_root = Path(directory)
            self.write_process(proc_root, 100, 100, [101, 102])
            self.write_process(proc_root, 101, 200, [103])
            self.write_process(proc_root, 102, 300, [])
            self.write_process(proc_root, 103, 400, [])

            self.assertEqual(
                PROFILER.process_tree_rss_bytes(100, proc_root),
                1000 * 1024,
            )

    def test_missing_process_files_do_not_crash_sampling(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            proc_root = Path(directory)
            self.write_process(proc_root, 100, 256, [101])
            # A child may exit between discovery and sampling.
            self.assertEqual(
                PROFILER.process_tree_rss_bytes(100, proc_root),
                256 * 1024,
            )

    def test_child_pid_parser_includes_children_of_all_threads(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            proc_root = Path(directory)
            self.write_process(proc_root, 100, 256, [])
            worker_task = proc_root / "100" / "task" / "200"
            worker_task.mkdir(parents=True)
            (worker_task / "children").write_text("101", encoding="ascii")
            self.write_process(proc_root, 101, 512, [])

            self.assertEqual(
                PROFILER.process_tree_rss_bytes(100, proc_root),
                768 * 1024,
            )

    def test_child_pid_parser_ignores_invalid_tokens(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            proc_root = Path(directory)
            task = proc_root / "100" / "task" / "100"
            task.mkdir(parents=True)
            (task / "children").write_text("101 invalid 202", encoding="ascii")

            self.assertEqual(PROFILER.child_pids(100, proc_root), [101, 202])


if __name__ == "__main__":
    unittest.main()

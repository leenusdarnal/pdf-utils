# Kraken runtime and process-tree RSS profile — 22 December 2026

**Status:** exact-head CI profile completed successfully on the four current worst-page fixtures. This is runtime/resource evidence only; it does not certify OCR quality or justify a production-engine change.

## Provenance and configuration

- CI run: `51076100115`; artifact: `phase-10-kraken-segmentation-diagnostic`, ID `17558321292`.
- Kraken 7.2.0; Python 3.12.16; Linux x86_64.
- Recognition model SHA-256: `15313b51ace64cbfa81f8f6ef25ad64f04e5a6fb7f7823e67b107527bc081ac9`.
- Packaged BLLA segmentation model SHA-256: `a3ccc7309fe8df62d1cbd372706edc73db6a2a32806e3758522ed8528a734073`.
- CPU, FP32, batch size 1, one intra-op thread, two line workers, two repeats per page.
- All four input images were hash-pinned; source dimensions are recorded in the JSON artifact.

## Initialization

| Stage                            | Measured duration |
| -------------------------------- | ----------------: |
| Python/Kraken runtime imports    |           3.379 s |
| Packaged segmentation-model load |           0.927 s |
| Recognition-model load           |           0.575 s |
| Script start to runtime ready    |           3.381 s |

## Per-page measurements

The Task API timings are averages across two repeats. The CLI reference is a separate ordinary Kraken CLI invocation for the same image; its elapsed time includes a separate process start and model initialization.

| Fixture                    | Segmentation avg (s) | Recognition avg (s) | API inference sum (s) | CLI total (s) | API deterministic | Exact API/CLI text parity |
| -------------------------- | -------------------: | ------------------: | --------------------: | ------------: | ----------------- | ------------------------- |
| `bhl-1907-page-51`         |               11.801 |              66.045 |                77.846 |        90.230 | Yes               | Yes                       |
| `bhl-1907-page-26`         |               11.694 |              67.778 |                79.472 |        94.772 | Yes               | Yes                       |
| `conchologia-1849-page-20` |               12.227 |              27.347 |                39.574 |        48.732 | Yes               | Yes                       |
| `conchologia-1849-page-60` |               13.554 |              82.493 |                96.046 |       107.134 | Yes               | Yes                       |

Every Task API repeat produced identical text hashes per page. The CLI text hash exactly matched both Task API repeats on all four pages. This establishes parity for these four inputs and this pinned configuration only; it does not establish OCR accuracy or general performance across layouts/hardware.

## Sampled process-tree RSS

- Sampling interval: 50 ms; samples: 11,529.
- Sampled maximum aggregate process-tree RSS: **4,320,739,328 bytes (4.02 GiB)**.
- Highest phase sample: segmentation inference on `conchologia-1849-page-20`, repeat 2.
- Measurement sums sampled `VmRSS` for the Python process and its descendants. Shared pages may be counted more than once, and short-lived peaks may be missed. This is not PSS, a kernel-recorded lifetime peak, GPU memory, browser-process memory, or a device-memory acceptance result.

The magnitude is an investigation signal: it warrants checking the runtime's memory behavior and target deployment budget before any product decision. It is not a device-memory requirement or acceptance threshold.

## Interpretation and limits

- API and CLI outputs matched exactly on all four fixtures, so the API's segmentation/recognition phase timings can be compared to the CLI end-to-end time for this limited run. CLI totals include its own startup and model loading.
- The profile is CPU-only, FP32 and limited to four worst-page fixtures from a narrow English-language corpus.
- No human-reviewed line crops, held-out books, target-device measurements, or expert quality acceptance are supplied by this profile.
- Do not infer OCR quality from runtime or deterministic output hashes. Do not change the production OCR engine/default based on these measurements.
- Physical-device and printer testing remain deferred to later QA/release validation.

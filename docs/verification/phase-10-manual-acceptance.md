# Phase 10 — manual interoperability and device acceptance

**Status:** Desktop manual reader acceptance remains pending. Physical Android/iOS device testing and physical-print acceptance are deferred to later QA/release validation and are not current Phase 10 implementation blockers. Automated Poppler, MuPDF, PDF.js and Chromium checks are tracked separately in `phase-10-interoperability.md`. Browser automation does not substitute for the deferred physical-device checks.

This checklist must be completed against a release-candidate build. Do not mark an item passed from a unit test or screenshot alone. Record app commit, browser/OS, reader version, printer model/driver, source fixture, output filename and evidence for every run.

## Desktop reader acceptance

| Reader                                                       | Required checks                                                                                                                                                                                                                                                | Status                                                              |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Adobe Acrobat Reader (current stable)                        | Open representative edited, repaired, OCR-searchable, form-flattened, rotated/cropped and bookmarked PDFs. Check page count, fonts, text selection/search, reading order, links, images, annotations, form appearance and warnings. Save a copy and reopen it. | Pending manual run                                                  |
| Poppler CLI (current CI version plus a local stable install) | Run `pdfinfo`, `pdftotext -layout`, `pdffonts`, and `pdftoppm` on the release-candidate outputs. Compare page geometry, extracted text/order, font embedding/substitution and raster output with the source and app preview.                                   | Automated subset passes in CI; manual release-candidate run pending |
| MuPDF                                                        | Open and rasterize the same outputs; check for malformed-object warnings, missing glyphs, clipping and image/resource loss.                                                                                                                                    | Automated subset passes in CI; manual release-candidate run pending |

## Mobile acceptance

| Device/browser         | Required checks                                                                                                                                                                    | Status                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Android / Chrome       | Open app, load large PDF, rotate/zoom, compare, repair, OCR and export. Check memory pressure, tab reloads, worker cleanup, download/share behavior and portrait/landscape layout. | Deferred to later QA/release validation |
| iPhone / iPad / Safari | Repeat supported workflows; verify file picker, share/download, worker/WASM compatibility, touch targets, viewport and memory behavior.                                            | Deferred to later QA/release validation |

## Physical-print acceptance

**Status: deferred to later QA/release validation; not a current Phase 10 implementation blocker.** Retain this acceptance checklist for the later physical-printer pass; do not infer physical-print success from automated raster tests.

Print the same controlled outputs from Acrobat and a Chromium-based browser using at least one representative office printer. Include A4 and A3 where supported, portrait and landscape, grayscale and colour, single- and double-sided, and 100% / actual-size scaling. Check margins, clipping, orientation, page order, legibility, embedded fonts, image sharpness and whether the printed result matches the preview. Record printer model, driver, paper, settings and a scan/photo of each result.

**Status: deferred to later QA/release validation.** A PDF raster test is not evidence of a successful physical print.

## Compare / Repair and browser-process memory

Automated coverage now includes repeated 40-page text-PDF Compare/Repair runs and a 12-page image-heavy scan profile. The scan profile cancels and repeats both operations, samples aggregate Chromium process RSS, proportional set size (PSS), private memory and post-GC JS heap, and instruments Worker construction/termination. It requires zero tracked active workers after cancellation and successful repeat operations. The updated PSS/private-memory and three-second post-idle sampling must be verified on the latest exact-head CI run before numerical conclusions are recorded.

Exact-head CI run **50419552457** passed all 170 browser tests. The 40-page profile recorded a baseline aggregate Chromium RSS of 616,579,072 bytes; peak RSS ranged from 834,850,816 to 941,240,320 bytes; post-cleanup RSS ranged from 755,281,920 to 780,447,744 bytes. Post-cleanup JS heap remained approximately 3.44 MB across four samples.

The 12-page scanned-PDF profile used a 1,721,352-byte generated PDF copied from the three-page synthetic CC0 scan. It recorded aggregate process RSS of 616,886,272 bytes at baseline, 766,357,504 bytes after Compare cancellation, 1,001,512,960 bytes after successful Compare, 1,024,851,968 bytes after Repair cancellation, and 1,146,191,872 bytes after successful Repair. JS heap ranged from approximately 3.33 MB to 6.07 MB. The instrumentation observed zero active workers at all five checkpoints; both operations completed successfully after cancellation.

**Interpretation:** RSS, PSS and private-memory growth after the three-second idle checkpoint is a release investigation item, not proof of a JavaScript leak. JavaScript heap remained below 6.1 MB in the scan-heavy Compare/Repair profile, and all tracked workers were terminated at every checkpoint. Native/WASM allocations, shared pages and allocator-retained memory can increase process memory after the JavaScript heap is collected. These figures are from one hosted Chromium runner and synthetic/limited fixtures; they do not establish a desktop memory budget, a leak-free claim or target-device behavior. Keep a longer desktop soak and real-customer large-document profile in release readiness. Physical mobile-device measurements remain deferred to later QA/release validation.

## OCR benchmark pilot — three-engine comparison

The exact-head three-engine benchmark completed on **19 December 2026** using 16 expert-transcribed English pages from two FineBooks/BHL volumes. CI run **50419552457** passed, and artifact **17282113559** (phase-10-ocr-three-engine-results) contains 16 JSONL records per engine. The comparison validator checks identical fixture IDs, source-image SHA-256 hashes and ground-truth SHA-256 hashes before comparing scores.

| Metric (unweighted mean of 16 page scores) | Kraken 7.2 / PP-OCRv6 medium multilingual | Tesseract.js 7.0.0 / eng best_int | PaddleOCR.js 0.4.2 / PP-OCRv5 en |
| ------------------------------------------ | ----------------------------------------: | --------------------------------: | -------------------------------: |
| Normalized WER                             |                                     2.59% |                             8.47% |                           32.30% |
| Normalized CER                             |                                     1.41% |                             3.05% |                           26.67% |
| Diplomatic WER                             |                                     5.77% |                            12.48% |                           34.94% |
| Diplomatic CER                             |                                     2.21% |                             4.32% |                           27.48% |

| Engine       | Worst normalized WER / CER | Worst page                     |
| ------------ | -------------------------: | ------------------------------ |
| Kraken       |             11.51% / 8.74% | Birds of Great Britain page 51 |
| Tesseract.js |             19.21% / 4.97% | Conchologia Iconica page 460   |
| PaddleOCR.js |            86.04% / 69.60% | Conchologia Iconica page 60    |

Kraken's end-to-end CLI time (including process/model startup) averaged 85.43 seconds per page (median 79.15 seconds); pure initialization and inference timings are not separately available. These timings are not comparable to browser inference-only values.

**Decision:** Kraken is the strongest accuracy candidate in this small 16-page sample, but it is an offline Python/PyTorch engine, not a browser replacement. Tesseract.js remains the production baseline for continuity, not because it is release-certified. PaddleOCR.js is not promoted because of severe worst-page failures and poor mean scores. No engine is release-certified or approved for a production default change.

Outstanding OCR acceptance: independently review the worst-page transcriptions, establish a separately held-out test split, add reading-order/line-order scoring, and measure latency/memory on representative desktop hardware. Physical mobile/device performance acceptance is deferred to later QA/release validation. The 16-page corpus is English-only and drawn from two volumes; it is not statistically representative of the wider dataset.

## Three-engine OCR reproduction — 23 December 2026

The current-head Phase 10 research run [51251677388](https://github.com/leenusdarnal/pdf-utils/actions/runs/51251677388)
completed successfully on benchmark commit `6001b2924d10e60abc60837335fc210521cf085c`.
Artifact `17629802977` contains 16 JSONL records per engine for the same 16
pinned scans and expert transcriptions; fixture IDs, image hashes and ground-truth
hashes match across PaddleOCR.js, Tesseract.js and offline Kraken. All 48 records
are non-empty and have no per-page runtime errors.

- **Kraken 7.2 / PP-OCRv6 medium:** weighted normalized WER/CER 2.01% /
  1.07%; mean page WER/CER 2.59% / 1.41%.
- **Tesseract.js 7.0.0:** weighted normalized WER/CER 7.23% / 2.66%;
  mean page WER/CER 8.47% / 3.05%.
- **PaddleOCR.js 0.4.2:** weighted normalized WER/CER 28.06% / 26.14%;
  mean page WER/CER 32.30% / 26.67%.

Worst normalized WER/CER: Kraken 11.51% / 8.74% on Birds page 51; Tesseract
19.21% on Conchologia page 460 and 11.78% CER on page 80; PaddleOCR 86.04% /
69.60% on Conchologia page 60. Mean line-sequence error was 14.60% (Kraken),
30.01% (Tesseract) and 61.32% (PaddleOCR). Line-sequence error is affected by
segmentation as well as order and is not a pure reading-order score.

Kraken's mean end-to-end CLI time was 60.99 seconds/page (median 56.75 seconds);
PaddleOCR's recorded initialization value was 20.60 seconds and summed page
inference 231.06 seconds; Tesseract's initialization value was 0.253 seconds
and summed inference 45.21 seconds. These are single hosted-CI observations,
not stable hardware-independent timing guarantees. Full weighted/diplomatic
metrics, per-engine JSONL SHA-256 values and artifact digest are recorded in
`experiments/ocr-benchmark/results/three-engine-reproduction-2026-12-23.md`.

**Decision:** The updated 16-page comparison again ranks Kraken highest on this
narrow corpus, but it is an offline engine; Tesseract remains production default.
No engine is release-certified. Expert worst-page review, reading-order annotation,
separately held-out works/volumes, multilingual coverage, and representative desktop
latency/memory remain open. The corpus is English-only and drawn from two volumes.

## Exact-main memory and batch profile — 23 December 2026

Main CI [run 51248486334](https://github.com/leenusdarnal/pdf-utils/actions/runs/51248486334) passed all configured browser tests. The run recorded the following additional automation evidence:

- Mixed batch: three documents (28-page CC-BY-4.0 text PDF, 3-page CC0 image-only scan and 2-page rotated mixed-geometry PDF), two rounds. Post-clear JavaScript heap grew by 2,340,688 bytes (about 2.23 MiB), below the 64 MiB limit. All outputs reopened with Poppler/pdf-lib, and source input snapshots remained unchanged.
- Repeated batch: 10 files × 3 rounds. Post-clear heap growth was 2,533,672 bytes (about 2.42 MiB), below the 24 MiB limit.
- Scan-heavy Compare/Repair: 12 pages, cancellation and successful repeat of both operations. Six checkpoints recorded zero active workers. JavaScript heap ranged from about 3.35 MB to 6.08 MB. Process RSS rose from 1.41 GB baseline to 1.94 GB at the 3-second post-idle sample; PSS rose from 608 MB to 1.12 GB; private bytes rose from 405 MB to 914 MB.
- 40-page text PDF Compare/Repair repeated twice. Peak aggregate Chromium RSS reached about 2.06 GB; post-cleanup JS heap remained about 3.4 MB. This test does not collect PSS/private bytes for the text-only path.

These measurements close the automated batch/worker/memory instrumentation step for the current fixtures. They do not replace sustained desktop soak testing, testing against larger/more varied customer PDFs, or deferred physical-device memory validation. Increasing native process memory is not, by itself, a proven leak; investigate before setting an absolute memory budget.

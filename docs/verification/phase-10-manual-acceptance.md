# Phase 10 — manual interoperability and device acceptance

**Status:** Pending physical/manual execution. Automated Poppler, MuPDF, PDF.js and Chromium checks are tracked separately in `phase-10-interoperability.md`.

This checklist must be completed against a release-candidate build. Do not mark an item passed from a unit test or screenshot alone. Record app commit, browser/OS, reader version, printer model/driver, source fixture, output filename and evidence for every run.

## Desktop reader acceptance

| Reader                                                       | Required checks                                                                                                                                                                                                                                                | Status                                                              |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Adobe Acrobat Reader (current stable)                        | Open representative edited, repaired, OCR-searchable, form-flattened, rotated/cropped and bookmarked PDFs. Check page count, fonts, text selection/search, reading order, links, images, annotations, form appearance and warnings. Save a copy and reopen it. | Pending manual run                                                  |
| Poppler CLI (current CI version plus a local stable install) | Run `pdfinfo`, `pdftotext -layout`, `pdffonts`, and `pdftoppm` on the release-candidate outputs. Compare page geometry, extracted text/order, font embedding/substitution and raster output with the source and app preview.                                   | Automated subset passes in CI; manual release-candidate run pending |
| MuPDF                                                        | Open and rasterize the same outputs; check for malformed-object warnings, missing glyphs, clipping and image/resource loss.                                                                                                                                    | Automated subset passes in CI; manual release-candidate run pending |

## Mobile acceptance

| Device/browser         | Required checks                                                                                                                                                                    | Status                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Android / Chrome       | Open app, load large PDF, rotate/zoom, compare, repair, OCR and export. Check memory pressure, tab reloads, worker cleanup, download/share behavior and portrait/landscape layout. | Pending physical device |
| iPhone / iPad / Safari | Repeat supported workflows; verify file picker, share/download, worker/WASM compatibility, touch targets, viewport and memory behavior.                                            | Pending physical device |

## Physical-print acceptance

Print the same controlled outputs from Acrobat and a Chromium-based browser using at least one representative office printer. Include A4 and A3 where supported, portrait and landscape, grayscale and colour, single- and double-sided, and 100% / actual-size scaling. Check margins, clipping, orientation, page order, legibility, embedded fonts, image sharpness and whether the printed result matches the preview. Record printer model, driver, paper, settings and a scan/photo of each result.

**Status: pending physical print.** A PDF raster test is not evidence of a successful physical print.

## Compare / Repair and browser-process memory

Existing automated coverage includes changed/unchanged/added pages, visual-only differences, cancellation, bounded repair, signed-file refusal, authentic scanned input, and repeated batch cleanup. The batch profile measures retained JavaScript heap after three rounds of ten-file processing. A new Linux-only E2E profile also samples aggregate Chromium/headless-shell process RSS and JS heap across repeated 40-page Compare and Repair runs. This is an instrumented measurement, not yet a pass/fail memory budget.

A first Linux CI measurement (two rounds of 40-page Compare and Repair) recorded approximately 620 MB baseline aggregate process RSS, 912 MB peak aggregate RSS, 764–776 MB post-cleanup aggregate RSS, and approximately 3.4 MB post-cleanup JavaScript heap. Aggregate RSS can double-count shared pages across Chromium processes; treat these as a CI baseline, not a device memory budget or proof of a leak.

Release acceptance still requires validating the process-level profile on CI and representative desktop hardware, adding image-heavy/scanned PDFs and cancellation scenarios, and recording browser process and renderer RSS, JS heap, peak memory during work and post-cleanup memory. Confirm worker termination and that memory returns toward the idle baseline. Do not invent a pass threshold: first capture a stable baseline on the target desktop and representative mobile devices, then set and document budgets before release.

## OCR benchmark pilot — measured browser comparison

The first successful browser comparison completed on 18 December 2026 using nine expert-transcribed pages. The comparison validator confirmed identical fixture IDs, source-image SHA-256 hashes and ground-truth SHA-256 hashes for PaddleOCR.js and Tesseract.js. Raw per-page JSONL outputs are retained as the GitHub Actions artifact **phase-10-ocr-benchmark-results** (run 50355859631; artifact 17251799966).

| Metric (unweighted mean of nine page scores) | PaddleOCR.js 0.4.2 (PP-OCRv5/en) | Tesseract.js 7.0.0 (eng/4.0.0_best_int) |
| -------------------------------------------- | -------------------------------: | --------------------------------------: |
| Normalized WER                               |                           21.81% |                                   7.05% |
| Normalized CER                               |                           17.03% |                                   2.67% |
| Diplomatic WER                               |                           24.70% |                                  10.41% |
| Diplomatic CER                               |                           18.05% |                                   3.88% |
| Mean inference time per page                 |                          14.38 s |                                  2.73 s |
| Initialization time                          |                          21.22 s |                                  0.24 s |

PaddleOCR's median normalized WER/CER is 3.13% / 1.34%, which hides a severe long-tail failure: Conchologia Iconica (1849), page 60, has 86.04% normalized WER and 69.60% normalized CER; page 260 has 79.73% WER and 68.56% CER. Paddle's worst WER page is therefore dramatically worse than Tesseract's 17.57% worst-page WER (also Conchologia page 60). Tesseract's worst normalized CER is 9.22% on Birds of Great Britain page 51.

PaddleOCR is competitive on several Birds of Great Britain pages, but its poor Conchologia performance dominates the mean and worst-page results. The raw Paddle output contains text from the Conchologia pages, so this is not simply a total engine crash; likely causes to investigate include layout/reading-order and segmentation behavior on dense multi-column historical scans. Do not treat the low median as evidence of acceptable corpus-wide quality.

**Decision:** PaddleOCR.js is not suitable as a replacement or promoted production engine on this evidence. Keep Tesseract.js as the current baseline; this does not certify Tesseract as release-ready. Both engines still have meaningful worst-page errors. Do not use the nine-page pilot as a representative quality claim.

Kraken remains unexecuted: its pinned offline adapter and model downloader exist, but no Kraken inference results have been recorded. The planned ground-truth expansion and worst-page expert review remain outstanding. No OCR engine has been promoted based on this pilot.

## Sign-off

No manual/device/physical-print item is complete until a human records the environment, fixture/output, result and evidence. Keep this section pending rather than infer acceptance from CI.

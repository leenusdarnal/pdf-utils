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

## OCR benchmark pilot

The nine-page expert-transcribed pilot has produced a Tesseract.js baseline. Mean page-level normalized WER is 7.05% and mean page-level normalized CER is 2.67%. Worst normalized WER is 17.57% on Conchologia Iconica (1849), page 60; worst normalized CER is 9.22% on Birds of Great Britain (1907), page 51. Conchologia page 260 also has 14.05% normalized WER.

These are unweighted page means from a small pilot, not a statistically representative estimate. The PaddleOCR.js run must complete successfully on the same pinned image and ground-truth hashes before comparative conclusions are drawn. Kraken remains a separate offline run using the pinned PP-OCRv6 medium model. No engine has been promoted based on these pilot results.

## Sign-off

No manual/device/physical-print item is complete until a human records the environment, fixture/output, result and evidence. Keep this section pending rather than infer acceptance from CI.

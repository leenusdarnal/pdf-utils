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

Additional Linux Chromium coverage now constructs a 12-page image-heavy PDF from the checked-in three-page scanned CC0 fixture. It cancels and repeats both Compare and Repair, samples aggregate process RSS and post-GC JS heap at baseline, after cancellation and after successful repeat runs, and instruments Worker creation/termination to require zero active workers after each operation. The test deliberately records RSS without imposing an unsupported absolute budget; aggregate RSS may include shared pages. Exact-head CI must pass before this becomes accepted automated evidence. Release acceptance still requires representative desktop and physical mobile runs, recording browser process and renderer RSS, JS heap, peak memory during work and post-cleanup memory. Establish target-device budgets from measured baselines rather than inventing thresholds. Do not invent a pass threshold: first capture a stable baseline on the target desktop and representative mobile devices, then set and document budgets before release.

## OCR benchmark pilot — three-engine comparison

The reproducible three-engine benchmark completed its initial pilot on 18 December 2026 using nine expert-transcribed pages. The fixed corpus has since been expanded to 16 English pages from the same two FineBooks/BHL volumes; the expanded three-engine run is pending. The comparison validator confirmed that all three JSONL outputs contain identical fixture IDs, source-image SHA-256 hashes and ground-truth SHA-256 hashes. Results are retained in the GitHub Actions artifact **phase-10-ocr-three-engine-results** (run 50362725779; artifact 17257372406 (follow-up exact-head run; all three engines rerun successfully)).

| Metric (unweighted mean of nine page scores) | Kraken 7.2 / PP-OCRv6 medium multilingual | Tesseract.js 7.0.0 / eng best_int | PaddleOCR.js 0.4.2 / PP-OCRv5 en |
| -------------------------------------------- | ----------------------------------------: | --------------------------------: | -------------------------------: |
| Normalized WER                               |                                 **2.75%** |                             7.05% |                           21.81% |
| Normalized CER                               |                                 **1.61%** |                             2.67% |                           17.03% |
| Diplomatic WER                               |                                     6.40% |                            10.41% |                           24.70% |
| Diplomatic CER                               |                                     2.54% |                             3.88% |                           18.05% |

Kraken's worst normalized WER/CER is 11.51% / 8.74% on Birds of Great Britain page 51. Tesseract's worst normalized WER is 17.57% on Conchologia page 60 and worst CER is 9.22% on Birds of Great Britain page 51. PaddleOCR's worst normalized WER/CER is 86.04% / 69.60% on Conchologia page 60; page 260 is also a severe outlier at 79.73% WER / 68.56% CER. Paddle's median normalized WER/CER (3.12% / 1.34%) masks these failures.

The initial Kraken JSONL timing fields were null. The follow-up exact-head run records per-page end-to-end CLI duration (including process/model startup): mean 55.07 s, median 49.79 s, range 40.66–74.56 s across nine pages. InitializationMs and inferenceMs remain null; these are not isolated model-inference timings and must not be compared directly with browser-engine inference timings. The nine-page pilot is small and its pages are not a statistically representative sample. The expanded 16-page corpus remains a narrow English-only sample and is not a certification of OCR quality.

**Decision:** Kraken is the strongest accuracy candidate in this nine-page pilot and should proceed to expanded, expert-reviewed evaluation. It is an offline Python/PyTorch engine, not a browser replacement. Do not promote it to production or claim it is release-ready. Keep Tesseract.js as the current production baseline pending broader evaluation; this does not certify Tesseract as release-ready. Do not promote PaddleOCR.js: its mean and worst-page results are materially worse on this corpus.

The next OCR work is corpus expansion, expert review of the worst pages, line/reading-order scoring, and reproducible latency/memory measurements. No engine has been promoted based on this pilot.

## Sign-off

No manual/device/physical-print item is complete until a human records the environment, fixture/output, result and evidence. Keep this section pending rather than infer acceptance from CI.

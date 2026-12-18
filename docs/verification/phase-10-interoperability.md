# Phase 10 — PDF interoperability and feature verification

**Updated:** 18 December 2026  
**Status:** Automated verification expanded; manual and broader-corpus acceptance remains open.  
**Independent readers in CI:** Poppler utilities (`pdfinfo`, `pdftotext`, `pdffonts`, `pdftoppm`) and MuPDF (`mutool`), installed by `.github/workflows/ci.yml`.

The cross-reader test prints the exact Poppler and MuPDF runtime version strings under the `[independent-pdf-readers]` log prefix so results can be tied to the reader versions used in that run.

## Evidence added in this increment

| Workflow                                   | Automated evidence                                                                                                                                                                                                                                                                                                                                                                                                                    | Acceptance boundary                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page reorder, rotate, duplicate and delete | `e2e/page-organizer.spec.ts` drives the UI and checks exported page count, first-page rotation, page order, duplicate text and deleted-page absence with Poppler. `e2e/external-real-world-rotation.spec.ts` also rotates an authentic CC-BY-4.0 fixture and checks page text, rotation, raster dimensions and an untouched-page control.                                                                                             | One authentic source is not a representative multi-vendor corpus.                                                                                                                                                                                                                                                                                                                                                                                           |
| Annotation export                          | `e2e/annotation-export.spec.ts` checks a highlight and note, a rotated/cropped page, source-byte immutability, Poppler text/page geometry and rasterization; a separate case checks Devanagari note outlines.                                                                                                                                                                                                                         | More annotation types on authentic rotated/cropped files remain desirable.                                                                                                                                                                                                                                                                                                                                                                                  |
| Text/image/signature/stamp overlays        | `e2e/content-overlays.spec.ts` covers overlay creation, editing, export and reopened output, including visual-only signatures and stamps.                                                                                                                                                                                                                                                                                             | Not a cryptographic signature; broader real-world background/image resource preservation remains limited.                                                                                                                                                                                                                                                                                                                                                   |
| Crop, resize, metadata and forms           | `e2e/phase-10-independent-reader.spec.ts` reopens mixed-size and rotated outputs using Poppler and MuPDF. It checks selectable text, page count, rotation, raster rendering, Info metadata, filled form values and flattened form text.                                                                                                                                                                                               | This is an operation-service regression, not a full UI workflow or universal AcroForm compatibility test.                                                                                                                                                                                                                                                                                                                                                   |
| Custom N-up geometry                       | `e2e/n-up-pdf.spec.ts` builds a six-page mixed-size source with 0/90/180/270-degree rotations and a CropBox, exports a custom 2×3 A3 landscape sheet, and checks all six text bounding-box centres against their assigned grid cells using PDF.js; Poppler independently extracts and rasterizes the sheet.                                                                                                                           | This is a controlled mixed-geometry regression, not a broad print-driver/device comparison.                                                                                                                                                                                                                                                                                                                                                                 |
| Watermark and N-up                         | `e2e/external-real-world-watermark.spec.ts` independently checks selected-page text/raster differences on the authentic 28-page fixture. `e2e/n-up-pdf.spec.ts` checks page count, sheet geometry, Poppler rasterization and PDF.js text placement/order including the partial final sheet.                                                                                                                                           | Controlled mixed-size, rotated-page and custom 2×3 grid placement now has a PDF.js bounding-box regression plus Poppler rasterization; more irregular custom grids and print-device validation remain open.                                                                                                                                                                                                                                                 |
| OCR                                        | `e2e/searchable-ocr.spec.ts` checks generated known text, a pinned three-page CC0 scan, and a pinned BHL historical scan paired with an expert transcription. The BHL test records image/transcription/output SHA-256 hashes, image dimensions, Tesseract.js and English model versions, plus separate diplomatic and normalized WER/CER.                                                                                                                                                                                   | The first measured BHL baseline is poor: normalized WER 94.06%, CER 76.89%; diplomatic WER 94.50%, CER 75.41%. The CI guard is deliberately a loose regression ceiling, not an acceptable product-quality threshold. OCR accuracy remains an active defect/limitation; do not advertise high accuracy. English OCR remains the only advertised language. The WinAnsi output path preserves Latin-1 letters where supported; scripts outside that encoding remain unsupported. |
| Compare and repair                         | `e2e/compare-pdfs.spec.ts`, `e2e/repair-pdf.spec.ts` and focused unit tests cover generated changed/damaged structures, bounded rebuilds and cancellation. Additional E2E checks compare an authentic 28-page CC-BY-4.0 PDF against an identical baseline, detect a controlled visible change on one page while confirming the other 27 remain unchanged, and compare a three-page image-only CC0 scan visually without a text layer. | Real-world comparison now covers an unchanged baseline and one controlled visible change on an authentic text PDF; this does not establish detection quality across diverse changed documents. Damaged real-world repair and quantitative visual-fidelity scores remain open.                                                                                                                                                                               |
| Metadata, bookmarks and forms              | `src/lib/pdf/advanced-pdf.test.ts` checks Info/XMP updates, preservation of an unrelated XMP property, top-level bookmark destinations, form filling and explicit flattening. The new cross-reader suite verifies Info metadata and flattened/filled form text with Poppler, and records the exact Poppler and MuPDF version strings in the CI log.                                                                                   | Nested outlines, named destinations, form actions/scripts, attachments and universal interactive preservation are not promised.                                                                                                                                                                                                                                                                                                                             |

**OCR calibration interpretation:** WER and CER are computed after case-folding and retaining alphanumeric tokens. The generated fixture has an exact known transcription and fixed high-contrast rendering; threshold success is a regression signal for this fixture, not a general OCR accuracy claim.

## Preservation and output limits

- Original input bytes must remain unchanged; output operations create new files.
- Annotation and overlay exports create page content, not interactive annotation objects.
- Flattening a form intentionally removes field interactivity.
- Merge may not preserve bookmarks, interactive forms or source metadata.
- AcroForm widgets, links, outlines/named destinations, embedded files, attachments, tags, optional content and digital signatures are not guaranteed across all transformations.
- Compression is lossy and removes vector/text/interactive structures. Crop changes the visible CropBox only; it does not remove hidden content.
- Watermarks, page numbers and N-up are not redaction. Secure redaction remains unavailable.

## Still required before Phase 10 can be closed

1. Add and license more independently sourced PDFs spanning scanned/image-only, object-stream, form-heavy, bookmark-heavy, rotated and mixed-page-size documents.
2. Record OCR precision/recall or character/word error against ground-truth text for independently sourced real scans; the generated synthetic fixture's WER/CER threshold is only a calibration regression, not a substitute. Test language coverage only after compatible models are added.
3. Compare now has authentic unchanged baselines for a licensed text PDF and an image-only scan, plus a controlled one-page visible-change regression on the licensed text PDF. Still exercise meaningful changes across diverse authentic/scanned documents and repair on representative valid, damaged, scanned and image-only documents, including source-byte immutability and independent-reader output checks.
4. Inspect outline/bookmark destinations and form behavior in independent desktop readers, including unsupported or deliberately dropped structures.
5. Exercise larger mixed-document batch workflows and measure memory/cleanup under repeat and cancellation.
6. Record manual independent-reader review on representative outputs with tool/version, fixture/source, tester, date and result.

Phase 10 is **not declared fully closed** by these automated tests. They convert selected assumptions into reproducible CI gates and make remaining evidence explicit.

## Phase 10 follow-up — bounded batch lifecycle regression

- `src/lib/pdf/advanced-pdf.test.ts` runs a 40-file generated batch through the production sequential batch service, checks per-file progress, reopens every successful output to verify its file-specific metadata and page count, and confirms the shared source bytes remain unchanged.
- A separate guard test confirms a 101-file batch is rejected before any transform starts, matching the documented 100-file limit.
- This deterministic regression checks bounded lifecycle behavior and sequential processing. It is **not** a heap profiler and does not establish memory ceilings, browser object cleanup under sustained load, or performance on large real-world PDFs. Those measurements remain outstanding.

## Phase 10 follow-up — controlled visual-only scan comparison (PR #163)

PR [#163](https://github.com/leenusdarnal/pdf-utils/pull/163), merged as `1cc85111b40b06c267ddcaae2280d483261e34c9`, adds a browser regression for a controlled visual-only modification to the external CC0 three-page image-only scan fixture. The test verifies with Poppler that neither the source nor modified PDF has a selectable text layer, applies a vector rectangle to the first page, and exercises the actual Compare PDFs workflow. Expected result: one changed page, two unchanged pages, zero added/removed pages, one Changed card, two No detected change cards, and a non-zero pixel-difference percentage.

Formatting [#50240429327](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240429327) and exact-head CI [#50240429290](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240429290) passed before merge. The source fixture is read-only; the modified PDF is generated in test memory. This is a single controlled vector overlay on one CC0 scan; it does not establish OCR accuracy, broad scanned-document comparison quality, subtle-change sensitivity, or damaged-file repair fidelity.

PR #162 post-merge main CI [#50240245257](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240245257) passed quality and browser jobs, and Pages deployment [#50240245194](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240245194) passed. PR #163 post-merge main CI [#50241304230](https://github.com/leenusdarnal/pdf-utils/actions/runs/50241304230) and Pages deployment [#50241304283](https://github.com/leenusdarnal/pdf-utils/actions/runs/50241304283) were queued when this report was updated; do not record them as successful until verified.

## Phase 10 follow-up — external image-only scan repair regression

The Phase 10 close-out branch adds a Chromium browser regression that submits the pinned CC0 three-page image-only scan to the actual Repair PDF workflow. The test first confirms with Poppler that the source has three pages and no selectable text. It then repairs and downloads the output, verifies that the output remains three pages and image-only, independently rasterizes every page with Poppler, checks PNG signatures and non-trivial raster output, and confirms the source fixture bytes remain unchanged. This closes an automated coverage gap for repair of a valid scanned/image-only document; it does not represent a deliberately damaged scan, prove recovery from arbitrary corruption, or establish a multi-vendor corpus.

The test is a CI gate and is not considered passed until the final-head browser workflow succeeds. OCR ground-truth scoring on authentic real scans, multilingual model coverage, broad subtle-change comparison, memory profiling, manual independent-reader review and physical print/device validation remain separate acceptance items.

## Phase 10 follow-up — recoverable damaged-file repair

The repair browser suite now includes a deliberately malformed but recoverable PDF with one incorrect object offset in a classic cross-reference table. The test submits this file through the actual Repair PDF workflow, verifies the downloaded output with Poppler (`pdfinfo` and `pdftotext`), reopens it with pdf-lib, checks the recovered page text and confirms the original input bytes remain unchanged. The viewer suite separately retains its incorrect-`startxref` recovery regression.

This is a narrowly scoped damaged-xref recovery regression. It does not establish repair of missing objects, truncated content streams, unsupported filters, encrypted files, or arbitrary corruption. Count it as passing only after the final-head formatting, quality and browser workflows pass.

## Phase 10 post-merge reconciliation — 18 December 2026

- PR #165 adds independent Poppler checks for repair of the pinned CC0 three-page image-only scan: page count, absence of selectable text, per-page raster output and source-byte immutability. The scan is valid and image-only; it is not a deliberately corrupted PDF.
- The new recoverable damaged-xref-entry regression supplements the existing malformed-input viewer tests; the viewer suite separately covers an incorrect `startxref` pointer. The Repair case remains one controlled corruption pattern and does not justify a general damaged-PDF recovery claim.
- Real-scan OCR ground truth and multilingual coverage, broader authentic damaged-file repair, quantitative memory/cleanup profiling, and dated manual desktop-reader/print/device acceptance remain open.

## Phase 10 follow-up — batch cleanup regression (18 December 2026)

The batch workflow now exposes an explicit clear action intended to release the selected input `File` references, generated output blobs and object URLs before leaving the page. The browser regression exercises a 40-file metadata batch, confirms all outputs are produced, clears the batch, checks the selected-file/output UI is empty and verifies a generated blob URL can no longer be fetched after revocation.

This is lifecycle-cleanup evidence only. It does not measure JavaScript heap, browser process RSS, GPU memory, or sustained multi-batch behavior. Quantitative memory profiling remains open until measured under a controlled browser/runtime with recorded versions and repeatable thresholds.

## OCR ground-truth scoring contract

The shared scorer in `src/lib/pdf/ocr-accuracy.ts` reports two separate profiles:

- **Diplomatic:** NFC text, case and punctuation retained, with whitespace runs collapsed. This profile exposes transcription fidelity, including historical spelling, punctuation, ligatures and case.
- **Normalized:** NFKC, English-locale uppercase, punctuation-insensitive tokens. This profile is useful for semantic text recovery comparisons but must not replace diplomatic reporting.
- **CER:** Unicode code points are compared rather than UTF-16 code units. A U+FFFD replacement character in the reference is an explicitly unknown glyph and is treated as a zero-cost wildcard for character scoring; it remains in the reference character denominator.
- **WER:** whitespace-delimited word edit distance is reported independently for each profile. The scorer returns zero for an empty reference rather than NaN; callers must still reject empty/invalid ground truth before treating a result as acceptance evidence.

The current browser regression uses generated high-contrast text with known content. Its thresholds remain synthetic calibration only. No real-scanned-page accuracy claim is made until a licensed image is paired with its exact expert transcription, provenance, image checksum and independently reproducible OCR run. Historical diplomatic and normalized scores must both be retained; normalization must not conceal ligature, punctuation or reading-order errors.

## Phase 10 follow-up — repeated batch heap profile (18 December 2026)

A Chromium browser regression runs three sequential 10-file metadata batches. After each run it clears the selected inputs and generated outputs, requests V8 garbage collection through the DevTools Protocol, and records `JSHeapUsedSize`. The final post-cleanup heap is compared with the pre-batch baseline using a 24 MiB growth ceiling.

The original exact-head CI measurement recorded a 4,414,480-byte baseline and post-cleanup values of 6,267,720, 6,534,192 and 6,817,400 bytes. Final retained growth was 2,402,920 bytes (about 2.29 MiB), below the threshold; all 164 browser tests passed. This measures retained JavaScript heap in the tested Chromium runtime and generated fixture only. It does not measure browser-process RSS, GPU memory, peak transient memory, large real-world PDFs or physical devices. The current-main follow-up PR must pass its own exact-head formatting, quality and browser checks before this evidence is considered merged.


## Phase 10 follow-up — expert-ground-truth OCR baseline (18 December 2026)

The BHL historical scan benchmark now scores the downloaded searchable PDF against the checked-in expert transcription using both scorer profiles. Each run records:

- Pinned source image URL, dimensions, byte length and SHA-256.
- Expert transcription SHA-256 and extracted output SHA-256.
- Tesseract.js package version, English model package/version and language code.
- Diplomatic and normalized WER/CER, word/character counts and derived accuracy values.

The first verified baseline on main (run #50293004558) measured:

| Profile | WER | CER | Word accuracy | Character accuracy |
| --- | ---: | ---: | ---: | ---: |
| Diplomatic | 94.50% | 75.41% | 5.50% | 24.59% |
| Normalized | 94.06% | 76.89% | 5.94% | 23.11% |

This is a poor result and is recorded transparently rather than hidden behind a text-length assertion. The new CI limits are loose regression ceilings anchored above the observed baseline; they only prevent substantial deterioration and **do not** represent acceptable OCR quality or a release-quality claim. The next OCR engineering task is to investigate why recognition is so inaccurate (including scan rendering, reading order, OCR configuration and text-layer extraction), improve it, and then tighten acceptance thresholds based on repeatable measurements. One historical scan is not a representative accuracy corpus.

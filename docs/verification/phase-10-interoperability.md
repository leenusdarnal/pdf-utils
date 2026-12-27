# Phase 10 — PDF interoperability and feature verification

**Updated:** 24 December 2026  
**Status:** Automated verification expanded; manual and broader-corpus acceptance remains open.  
**Independent readers in CI:** Poppler utilities (`pdfinfo`, `pdftotext`, `pdffonts`, `pdftoppm`) and MuPDF (`mutool`), installed by `.github/workflows/ci.yml`.

The cross-reader test prints the exact Poppler and MuPDF runtime version strings under the `[independent-pdf-readers]` log prefix so results can be tied to the reader versions used in that run.

## Current OCR product scope

PDF Utils ships **English-only** browser-local OCR using Tesseract.js 7 and the pinned English `best_int` model. OCR is lazy-loaded and runs in one LSTM-only worker, sequentially, with bounded canvases and explicit cleanup. No additional languages, OCR engines, ONNX Runtime, remote OCR services or multilingual acceptance gates belong to the product release scope.

The 16-page English three-engine pilot and six-page French/German cross-book BHL run are retained as diagnostic research artifacts only. They do not certify general OCR quality, justify another production engine, or expand supported languages. The remaining product acceptance is representative English scan quality, worst-page review, searchable-text extraction/order and desktop performance/memory evidence. Physical mobile testing remains deferred to later QA/release validation.

## Evidence added in this increment

| Workflow                                   | Automated evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Acceptance boundary                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page reorder, rotate, duplicate and delete | `e2e/page-organizer.spec.ts` drives the UI and checks exported page count, first-page rotation, page order, duplicate text and deleted-page absence with Poppler. `e2e/external-real-world-rotation.spec.ts` also rotates an authentic CC-BY-4.0 fixture and checks page text, rotation, raster dimensions and an untouched-page control.                                                                                                                                                                                                                                                                                                                                                                       | One authentic source is not a representative multi-vendor corpus.                                                                                                                                                                                                                                                                                           |
| Annotation export                          | `e2e/annotation-export.spec.ts` checks a highlight and note, a rotated/cropped page, source-byte immutability, Poppler text/page geometry and rasterization; a separate case checks Devanagari note outlines.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | More annotation types on authentic rotated/cropped files remain desirable.                                                                                                                                                                                                                                                                                  |
| Text/image/signature/stamp overlays        | `e2e/content-overlays.spec.ts` covers overlay creation, editing, export and reopened output, including visual-only signatures and stamps.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Not a cryptographic signature; broader real-world background/image resource preservation remains limited.                                                                                                                                                                                                                                                   |
| Crop, resize, metadata and forms           | `e2e/phase-10-independent-reader.spec.ts` reopens mixed-size and rotated outputs using Poppler and MuPDF. It checks selectable text, page count, rotation, raster rendering, Info metadata, filled form values and flattened form text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | This is an operation-service regression, not a full UI workflow or universal AcroForm compatibility test.                                                                                                                                                                                                                                                   |
| Custom N-up geometry                       | `e2e/n-up-pdf.spec.ts` builds a six-page mixed-size source with 0/90/180/270-degree rotations and a CropBox, exports a custom 2×3 A3 landscape sheet, and checks all six text bounding-box centres against their assigned grid cells using PDF.js; Poppler independently extracts and rasterizes the sheet.                                                                                                                                                                                                                                                                                                                                                                                                     | This is a controlled mixed-geometry regression, not a broad print-driver/device comparison.                                                                                                                                                                                                                                                                 |
| Watermark and N-up                         | `e2e/external-real-world-watermark.spec.ts` independently checks selected-page text/raster differences on the authentic 28-page fixture. `e2e/n-up-pdf.spec.ts` checks page count, sheet geometry, Poppler rasterization and PDF.js text placement/order including the partial final sheet.                                                                                                                                                                                                                                                                                                                                                                                                                     | Controlled mixed-size, rotated-page and custom 2×3 grid placement now has a PDF.js bounding-box regression plus Poppler rasterization; more irregular custom grids and print-device validation remain open.                                                                                                                                                 |
| OCR                                        | `e2e/searchable-ocr.spec.ts` retains generated-fixture WER/CER calibration and the pinned three-page scan export checks. The isolated Phase 10 benchmark now scores 16 expert-transcribed pages across PaddleOCR.js, Tesseract.js and offline Kraken on identical image/transcription hashes. It reports diplomatic and normalized WER/CER plus normalized line-sequence error rate.                                                                                                                                                                                                                                                                                                                            | The 16-page English pilot is drawn from two volumes and is not statistically representative. Line-sequence error is sensitive to both line order and segmentation; it is a diagnostic, not a pure reading-order score. No engine is release-certified. A held-out corpus, independent worst-page review, and target-device performance testing remain open. |
| Compare and repair                         | `e2e/compare-pdfs.spec.ts`, `e2e/repair-pdf.spec.ts` and focused unit tests cover generated changed/damaged structures, bounded rebuilds and cancellation. Repair E2E covers a generated valid PDF, a synthetic recoverable xref defect, an authentic 28-page CC-BY-4.0 text PDF, and a three-page CC0 image-only scan. Poppler independently reopens outputs; the scan test compares SHA-256 hashes of source/output raster pages 1–3. Compare E2E covers generated text/visual-only changes and an authentic 28-page CC-BY-4.0 PDF with a controlled page-14 revision; it requires exactly one changed and 27 unchanged pages, independently checks the revision with PDF.js, and monitors external requests. | Compare remains page-index aligned; inserted middle pages can shift subsequent pairings. Repair still has no naturally damaged real-world PDF accepted as a repair target, and the seven synthetic damaged candidates remain parser-observed/unreviewed. Broader repair corpus, cross-reader content preservation and manual visual acceptance remain open. |
| Metadata, bookmarks and forms              | `src/lib/pdf/advanced-pdf.test.ts` checks Info/XMP updates, preservation of an unrelated XMP property, top-level bookmark destinations, form filling and explicit flattening. The new cross-reader suite verifies Info metadata and flattened/filled form text with Poppler, and records the exact Poppler and MuPDF version strings in the CI log.                                                                                                                                                                                                                                                                                                                                                             | Nested outlines, named destinations, form actions/scripts, attachments and universal interactive preservation are not promised.                                                                                                                                                                                                                             |

**OCR scoring interpretation:** Diplomatic WER/CER preserve case and punctuation after NFC/whitespace normalization; normalized WER/CER use NFKC, English-locale uppercase and punctuation-insensitive tokens. The isolated benchmark additionally computes normalized line-sequence edit distance over non-empty lines. This last metric is affected by line segmentation as well as order, so it is not a pure reading-order measure. All metrics are diagnostic on the current narrow 16-page pilot, not a general OCR accuracy claim.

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
2. Complete English-only OCR acceptance with representative real scanned documents, independent review of worst pages, and WER/CER plus searchable-PDF extraction/order checks. The generated synthetic fixture is calibration only, and the current small BHL pilot is not broad acceptance. Additional OCR languages are out of product scope.
3. Compare now has authentic unchanged baselines for a licensed text PDF and an image-only scan, plus a controlled one-page visible-change regression on the licensed text PDF. Repair E2E covers a generated valid file, a synthetic recoverable xref defect, an authentic 28-page CC-BY-4.0 text PDF and a three-page CC0 image-only scan. Poppler independently reopens outputs; the scan's three output-page raster SHA-256 hashes are compared with the source pages, and source-byte immutability is asserted. Still add a rights-cleared, naturally damaged real-world repair target and broaden the corpus; the synthetic seven-file parser matrix is not repair acceptance.
4. Inspect outline/bookmark destinations and form behavior in independent desktop readers, including unsupported or deliberately dropped structures.
5. [x] Automate mixed-document batch and repeated Compare/Repair memory/cleanup measurements. Main CI run [51248486334](https://github.com/leenusdarnal/pdf-utils/actions/runs/51248486334) covers a 28-page real-world text PDF, a 3-page image-only scan and a 2-page rotated PDF over two batch rounds; repeated 10-file batches; 40-page text Compare/Repair; and 12-page scan Compare/Repair with cancellation, PSS/private-memory sampling and worker-termination checks. Sustained desktop soak, broader/customer PDFs and target-device budgets remain separate release gates.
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

## Expert-ground-truth OCR baseline — 18 December 2026

The BHL historical scan is scored against its checked-in expert transcription.
The benchmark records the source image, transcription and output hashes,
image dimensions, Tesseract.js version, English model provenance, and both
diplomatic and normalized WER/CER.

The first measured baseline on main CI run #50293004558 is poor:

- Diplomatic WER: 94.50%; CER: 75.41%.
- Normalized WER: 94.06%; CER: 76.89%.

The CI thresholds added in PR #174 are regression ceilings only. They are not
product-quality thresholds and do not justify an OCR accuracy claim. OCR
accuracy remains an open defect. Further investigation and a broader licensed
scan corpus are required before tightening the thresholds.

## Phase 10 follow-up — OCR line-sequence and process-memory instrumentation

The shared JavaScript OCR scorer and offline Kraken adapter now emit `lineSequenceErrorRate`: Levenshtein distance between the normalized, non-empty expected and recognized line arrays, divided by the expected line count. The comparator validates the field and reports per-page, mean and median values. The metric detects reordered and merged/split lines, but deliberately combines reading order with segmentation sensitivity; do not interpret it as an isolated reading-order score or apply a release threshold to the 16-page pilot.

The scan-heavy Compare/Repair browser profile now samples Linux Chromium `/proc/<pid>/smaps_rollup` values for PSS and Private_Clean + Private_Dirty alongside RSS and JS heap. It adds a three-second post-idle checkpoint after successful scanned Repair. These are aggregate CI-process measurements, not physical-device memory budgets. Record the final-head workflow result and investigate persistent private/PSS growth before setting budgets.

The independently reviewed held-out corpus, expert worst-page review, target-device profiling, Acrobat/Android/iOS manual acceptance and physical-print checks remain open. Phase 10 remains unclosed.

## Phase 10 follow-up — independent raster preservation for image-only repair

The image-only repair E2E now renders source and rebuilt pages 1–3 with Poppler `pdftoppm` at the same settings and compares the SHA-256 hash of each PNG. This is an independent-reader, page-by-page raster identity check in addition to PDF.js's in-app bounded visual comparison, Poppler page-count/text-layer checks and source-byte immutability assertion. It does not establish repair quality for naturally damaged PDFs or broaden the corpus beyond this one CC0 scan. The seven synthetic damaged-PDF candidates remain parser-observed/unreviewed and are not repair-success targets.

## Exact-main batch and memory evidence — 23 December 2026

The post-merge main CI run [51248486334](https://github.com/leenusdarnal/pdf-utils/actions/runs/51248486334) passed the browser suite. It completed the mixed real-world/scanned/rotated batch profile, repeated 10-file heap profile, 40-page text Compare/Repair profile and scan-heavy 12-page Compare/Repair cancellation/repeat profile. The scan-heavy profile recorded RSS, PSS, private bytes and JS heap at six checkpoints and observed zero active workers after every cancellation/completion point. The manual acceptance record contains the values and interpretation.

Automated fixture-level memory/cleanup coverage is now present. Do not equate this with a long desktop soak or a target-device memory budget. Process RSS/PSS/private growth after idle remains a release investigation item; the evidence does not prove a JavaScript leak or prove leak-free operation.

## Phase 10 follow-up — authentic 28-page Compare regression

A new deep browser regression compares the pinned authentic 28-page CC-BY-4.0 arXiv PDF against a derived copy with a controlled text revision on page 14. The source fixture is checked out from the existing SHA-256-pinned download step; the test does not add a second PDF copy to the repository. PDF.js independently confirms the baseline does not contain the revision and the modified page does. The Compare UI must report exactly one changed page and 27 unchanged pages, show the page-14 excerpt, preserve the baseline source bytes and make no external requests.

This improves authentic-document comparison coverage across a 28-page academic PDF with real fonts, text and embedded resources. It is a controlled modification of one source document, not a statistically broad comparison corpus or proof of semantic equivalence. Compare remains deliberately page-index aligned: inserting a page in the middle can shift subsequent pairings and is not an automatic content-based page-matching feature.

The test runs in the standard Chromium pull-request browser suite, which already downloads and verifies this pinned fixture. It therefore exercises the authentic comparison regression on every relevant browser CI run without adding a separate expensive workflow job. Repair acceptance remains open pending a rights-cleared naturally damaged real-world PDF, broader fixture diversity and dated manual visual acceptance.

## English OCR real-scan acceptance — 27 December 2026

The production-path 16-page acceptance run passed on the PR head. The measured report, page-level worst cases, extraction agreement, runtime/memory figures and scope limitations are recorded in `docs/verification/english-ocr-real-scan-acceptance-2026-12-27.md`. Mean normalized WER was 8.47% and CER 3.05%; worst-page WER was 19.21% (Conchologia page 460) and worst-page CER 11.78% (Conchologia page 80). Processing took 61.2 seconds (15.7 pages/minute); Chromium heap peaked at 249.3 MiB and fell to 50.6 MiB after the run.

The current worst line-sequence diagnostic of 46.43% combines line segmentation and line-order differences; it is not a pure reading-order metric. Poppler and PDF.js agreed on page-level extraction and per-page WER/CER. The English OCR gate remains open pending broader English volumes/layouts, a PAGE-XML-aligned reading-order metric and manual worst-page review. The 16-page historical corpus does not certify modern documents or target-device performance.


## Repair active-content and action policy — 27 December 2026

Repair rebuilds use an explicit PDF action allowlist. Only internal `GoTo` destinations and absolute
HTTP(S) `URI` links without embedded credentials are accepted. Remote-file navigation, JavaScript,
Launch, form submission/import/reset, media, optional-content, rendition, named and unknown action
types are refused. The scan traverses indirect objects and nested dictionaries, arrays, stream
dictionaries and page additional-action dictionaries. Malformed action dictionaries and URI
targets outside the allowlist are refused before a rebuilt output is created.

Unit regressions cover the unsupported action family, unsafe URI schemes, safe internal/HTTP(S)
links, malformed action dictionaries and nested page additional actions. A browser regression
submits a form-action PDF through the actual Repair UI and verifies an accessible error, no output,
unchanged source bytes and no external requests.

**Evidence boundary:** this is a targeted allowlist for action dictionaries discovered by the
current pdf-lib parser. It is not a complete PDF active-content sanitizer, a penetration test,
cryptographic validation or proof against every malformed/obfuscated representation. Repair still
does not certify arbitrary active content or unsupported PDF structures.

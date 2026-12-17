# Phase 10 — PDF interoperability and feature verification

**Updated:** 17 December 2026  
**Status:** Automated verification expanded; manual and broader-corpus acceptance remains open.  
**Independent readers in CI:** Poppler utilities (`pdfinfo`, `pdftotext`, `pdffonts`, `pdftoppm`) and MuPDF (`mutool`), installed by `.github/workflows/ci.yml`.

The cross-reader test prints the exact Poppler and MuPDF runtime version strings under the `[independent-pdf-readers]` log prefix so results can be tied to the reader versions used in that run.

## Evidence added in this increment

| Workflow                                   | Automated evidence                                                                                                                                                                                                                                                                                                                                  | Acceptance boundary                                                                                                                                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page reorder, rotate, duplicate and delete | `e2e/page-organizer.spec.ts` drives the UI and checks exported page count, first-page rotation, page order, duplicate text and deleted-page absence with Poppler. `e2e/external-real-world-rotation.spec.ts` also rotates an authentic CC-BY-4.0 fixture and checks page text, rotation, raster dimensions and an untouched-page control.           | One authentic source is not a representative multi-vendor corpus.                                                                                                                                           |
| Annotation export                          | `e2e/annotation-export.spec.ts` checks a highlight and note, a rotated/cropped page, source-byte immutability, Poppler text/page geometry and rasterization; a separate case checks Devanagari note outlines.                                                                                                                                       | More annotation types on authentic rotated/cropped files remain desirable.                                                                                                                                  |
| Text/image/signature/stamp overlays        | `e2e/content-overlays.spec.ts` covers overlay creation, editing, export and reopened output, including visual-only signatures and stamps.                                                                                                                                                                                                           | Not a cryptographic signature; broader real-world background/image resource preservation remains limited.                                                                                                   |
| Crop, resize, metadata and forms           | `e2e/phase-10-independent-reader.spec.ts` reopens mixed-size and rotated outputs using Poppler and MuPDF. It checks selectable text, page count, rotation, raster rendering, Info metadata, filled form values and flattened form text.                                                                                                             | This is an operation-service regression, not a full UI workflow or universal AcroForm compatibility test.                                                                                                   |
| Custom N-up geometry                       | `e2e/n-up-pdf.spec.ts` builds a six-page mixed-size source with 0/90/180/270-degree rotations and a CropBox, exports a custom 2×3 A3 landscape sheet, and checks all six text bounding-box centres against their assigned grid cells using PDF.js; Poppler independently extracts and rasterizes the sheet.                                         | This is a controlled mixed-geometry regression, not a broad print-driver/device comparison.                                                                                                                 |
| Watermark and N-up                         | `e2e/external-real-world-watermark.spec.ts` independently checks selected-page text/raster differences on the authentic 28-page fixture. `e2e/n-up-pdf.spec.ts` checks page count, sheet geometry, Poppler rasterization and PDF.js text placement/order including the partial final sheet.                                                         | Controlled mixed-size, rotated-page and custom 2×3 grid placement now has a PDF.js bounding-box regression plus Poppler rasterization; more irregular custom grids and print-device validation remain open. |
| OCR                                        | `e2e/searchable-ocr.spec.ts` checks generated known text and a pinned three-page CC0 scanned fixture with Poppler extraction. The generated high-contrast fixture now reports WER/CER against exact known text and enforces calibration thresholds.                                                                                                 | Synthetic-fixture calibration only; the external scan has no verified ground-truth transcription yet. English only; multilingual models remain open.                                                        |
| Compare and repair                         | `e2e/compare-pdfs.spec.ts`, `e2e/repair-pdf.spec.ts` and focused unit tests cover generated valid/changed/damaged structures, bounded rebuilds and cancellation.                                                                                                                                                                                    | Diverse real-world damaged/scanned/image-only corpus and quantitative visual-fidelity scores are not established.                                                                                           |
| Metadata, bookmarks and forms              | `src/lib/pdf/advanced-pdf.test.ts` checks Info/XMP updates, preservation of an unrelated XMP property, top-level bookmark destinations, form filling and explicit flattening. The new cross-reader suite verifies Info metadata and flattened/filled form text with Poppler, and records the exact Poppler and MuPDF version strings in the CI log. | Nested outlines, named destinations, form actions/scripts, attachments and universal interactive preservation are not promised.                                                                             |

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
3. Exercise compare and repair on representative valid, damaged, scanned and image-only documents, including source-byte immutability and independent-reader output checks.
4. Inspect outline/bookmark destinations and form behavior in independent desktop readers, including unsupported or deliberately dropped structures.
5. Exercise larger mixed-document batch workflows and measure memory/cleanup under repeat and cancellation.
6. Record manual independent-reader review on representative outputs with tool/version, fixture/source, tester, date and result.

Phase 10 is **not declared fully closed** by these automated tests. They convert selected assumptions into reproducible CI gates and make remaining evidence explicit.


## Phase 10 follow-up — bounded batch lifecycle regression

- `src/lib/pdf/advanced-pdf.test.ts` runs a 40-file generated batch through the production sequential batch service, checks per-file progress, reopens every successful output to verify its file-specific metadata and page count, and confirms the shared source bytes remain unchanged.
- A separate guard test confirms a 101-file batch is rejected before any transform starts, matching the documented 100-file limit.
- This deterministic regression checks bounded lifecycle behavior and sequential processing. It is **not** a heap profiler and does not establish memory ceilings, browser object cleanup under sustained load, or performance on large real-world PDFs. Those measurements remain outstanding.

# Phase 3 — PDF operation QA matrix

**Status:** in progress  
**Scope:** fidelity and failure-safety QA for the operations already exposed by PDF Utils. This matrix records automated evidence separately from independent-reader and real-world verification; a passing parser test is not represented as proof of complete visual fidelity.

## Verification levels

| Level | Meaning | Evidence rule |
|---|---|---|
| UI workflow | Playwright drives the actual upload, operation and export flow | Cite the relevant `e2e/*.spec.ts` test |
| Structural reopen | Export is reopened and inspected with pdf-lib | Record page count, page boxes, metadata, fields, outlines or other relevant structures |
| Secondary parser | Export is reopened with PDF.js, independently of the writer path | Record extracted text, page geometry or rendered pixels |
| External reader | Export is opened with a separate installed desktop/CLI PDF implementation or viewer | Record tool and version; PDF.js and pdf-lib do not count as external-reader evidence |
| Real-world fixture | Test uses a legally distributable PDF originating outside the test fixture generator | Record source, licence/permission, PDF version and relevant characteristics |

## Operation matrix

| Operation / workflow | Existing automated coverage | Current evidence | Phase 3 gap / required verification |
|---|---|---|---|
| Viewer, text selection, page rendering | `e2e/pdf-viewer.spec.ts`, `e2e/pdf-regression-fixtures.spec.ts` | PDF.js text layer, embedded image pixels, rotated page and crop-box rendering are checked | Add licensed real-world samples with varied fonts, object streams, annotations and PDF versions; test recovery boundaries |
| Page organizer (reorder, rotate, duplicate, delete) | `e2e/page-organizer.spec.ts`, `src/lib/pdf/page-organization.test.ts` | Download is reopened with pdf-lib and PDF.js; page order, rotation and selectable text are checked | Add mixed page sizes/rotations and real-world source; verify boxes and visual content for every output page |
| Split | `e2e/split-pdf-preview.spec.ts`, `src/lib/pdf/split-pdf.test.ts` | Split output preview and basic page-selection behavior | Reopen every emitted part; verify page order, geometry, text and image content for multi-range and edge-page cases |
| Merge | `src/lib/pdf/merge-pdfs.test.ts`, `src/lib/pdf/merge-pdf-client.test.ts` | Service/client behavior and limits | Add browser export round-trip for mixed-size/rotated pages; verify documented losses for forms, bookmarks and metadata |
| Annotations export | `e2e/annotation-export.spec.ts`, `src/lib/pdf/export-annotations.test.ts` | Download reopened; selectable source text and rotated crop/media geometry checked with PDF.js | Add image/vector/background preservation and multiple annotation types on rotated/cropped real-world pages |
| Text/image overlays and signatures/stamps | `e2e/content-overlays.spec.ts`, `src/lib/pdf/content-overlays.test.ts` | Browser workflow covers text, image, signature/stamp and rotated-page scenarios | Reopen outputs with PDF.js; add pixel comparisons for placement, opacity and page rotation; clarify selectable-text limits |
| Compression | `e2e/compress-pdf.spec.ts`, `src/lib/pdf/compress-pdf.test.ts` | Browser export now reopens with both pdf-lib and PDF.js; checks all three pages, 612×792 page geometry, image paint operators and smaller output size | Add image dimension/quality measurements, rendered-pixel comparisons and licensed real-world scans |
| PDF pages to images | `e2e/pdf-to-images.spec.ts`, `src/lib/pdf/zip.test.ts` | Page-range exports, image previews and ZIP workflow | Verify decoded image dimensions, format signatures and ZIP entry integrity for rotated and non-letter pages |
| Images to PDF | `e2e/images-to-pdf.spec.ts`, `src/lib/pdf/images-to-pdf.test.ts` | PNG/JPEG/WebP input workflow | Reopen generated PDF and verify page count, page dimensions, image placement and orientation across all fitting modes |
| Embedded image extraction | `e2e/extract-embedded-images.spec.ts`, `src/lib/pdf/extract-embedded-images.test.ts` | Embedded XObject/inline image workflow | Add fixtures for masks, CMYK, indexed colour, transparency and unsupported filters; assert safe skip/error behavior |
| N-up | `e2e/n-up-pdf.spec.ts`, `src/lib/pdf/n-up-pdf.test.ts` | Vector output and layout calculations | Verify output geometry and rendered pixel placement for mixed page sizes, rotations and custom grids |
| Watermarks and page numbers | `e2e/watermark-page-numbers.spec.ts`, `src/lib/pdf/watermark-page-numbers.test.ts` | Browser export and service/helper tests | Verify placement against crop boxes and rotations by rendering output; cover non-Latin vector outline output |
| OCR searchable PDF | `e2e/searchable-ocr.spec.ts`, `src/lib/pdf/ocr-pdf.test.ts`, `src/lib/pdf/ocr-helpers.test.ts` | English OCR browser workflow | Verify OCR output reopens, retains page geometry and source imagery, and adds searchable text without duplicate visible text |
| Repair | `e2e/repair-pdf.spec.ts`, `src/lib/pdf/repair-pdf.test.ts` | Rebuild checks page count, geometry and selectable text; signed-PDF refusal is covered | Add damaged xref/object-stream and real-world malformed samples; compare rendered pages and document unsupported recovery |
| Compare | `e2e/compare-pdfs.spec.ts`, `src/lib/pdf/compare-pdfs-service.test.ts`, `src/lib/pdf/compare-pdfs.test.ts` | Text, rendered difference, page-size and added/removed-page cases | Add mixed rotation/crop-box and image-only comparisons; verify no claim of semantic equivalence |
| Crop and resize | `e2e/advanced-tools.spec.ts` | CropBox and resize export are reopened with pdf-lib; rotated-page text/geometry checked | Add PDF.js render comparisons for crop clipping, scaled content and annotations |
| Forms / flattening | `e2e/advanced-tools.spec.ts` | Text, checkbox, dropdown and radio values are reopened; flattened output retains visible text | Add external-reader appearance checks and malformed/unsupported field types |
| Metadata / XMP | `e2e/advanced-tools.spec.ts`, `src/lib/pdf/xmp-metadata.test.ts` | Info values and XMP packet values checked after export | Verify preservation of unrelated XMP properties and behavior in an external reader |
| Bookmarks / outlines | `e2e/advanced-tools.spec.ts` | Flat and nested outline order, hierarchy and destinations inspected after export | Test named destinations, unsupported actions and external-reader navigation; keep documented limitations explicit |
| Batch workflows | `e2e/advanced-tools.spec.ts` | Per-file failure isolation, metadata output and preview are checked | Add larger mixed-operation batches, output reopen checks for each successful item and memory/cancellation stress |
| Password protection / unlock | `e2e/protect-pdf.spec.ts`, `e2e/unlock-pdf.spec.ts`, `e2e/pdf-regression-fixtures.spec.ts` | AES-256 and legacy encryption paths, passwords, permissions and safe failures are covered in browser tests | External-reader interoperability and actual enforcement of permissions remain unverified; include licensed real-world encrypted PDFs |
| Malformed inputs | `e2e/pdf-regression-fixtures.spec.ts`, `e2e/file-experience-states.spec.ts` | Truncated and password-protected files fail safely; invalid upload states are checked | Expand to broken xref, missing referenced object, invalid stream length, unsupported filters and oversized/deep object graphs |

## Fixture policy

- Prefer deterministic generated fixtures for narrow edge cases; keep them small and describe exactly what they represent.
- Add externally sourced PDFs only when redistribution is permitted. Record attribution/licence and do not commit confidential or user documents.
- Include text, image, vector, rotation, CropBox/MediaBox, form, bookmark, metadata and encryption characteristics only where the test needs them.
- Malformed fixtures must be intentionally malformed and must assert a bounded, user-visible failure rather than a specific parser-internal error string.
- Never weaken a test or silently skip a fixture to make CI pass.

## Current limitations and next QA increments

1. The existing suite primarily uses deterministic PDFs generated with pdf-lib. This is useful for repeatability but does not represent the diversity of real-world PDFs.
2. pdf-lib reopen checks validate structure; PDF.js checks provide a second parser/rendering path. Neither is an independent desktop-reader interoperability check.
3. No external-reader verification is claimed until a separate implementation and version are recorded in CI or a documented manual run.
4. Start with round-trip checks for operations whose tests currently assert only helper logic or UI completion, then add licensed real-world fixtures and malformed-object cases.
5. Keep lossy operations (compression, rasterization) distinct from structure-preserving operations and assert their documented trade-offs explicitly.

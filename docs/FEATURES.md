# Features and limitations

PDF Utils is a browser-first PDF workspace. Core document workflows run locally, and exports create new files rather than overwriting the selected source.

## Viewing and navigation

- Open a local PDF by selecting or dropping a file. The application checks for a PDF signature before parsing.
- Render pages with PDF.js and its matching bundled worker.
- Read in a continuous vertical scroll view with on-demand page rendering, selectable text, a live page indicator and virtualized thumbnails.
- Search extracted text locally, inspect highlighted snippets and jump to matching pages.
- Zoom from 50% to 300%, fit to width, inspect document information and close the document.
- Export selectable text as TXT or Markdown. Scanned pages can use the English searchable OCR workflow.
- Page canvases are bounded by a 16-megapixel budget and a maximum device scale of 2.

## Organizing pages and files

- Reorder, rotate, duplicate and delete pages; export the arranged document or selected pages.
- Split a PDF into separate files using page expressions such as `1-3` or `1, 3-5`.
- Merge up to 50 PDF files with a combined input limit of 150 MB and an output limit of 500 pages. Files can be reordered and removed before merging. Merging runs in a dedicated module worker where supported, reports per-file progress, and can be cancelled immediately by terminating the worker. If worker construction is unavailable, the main-thread fallback checks cancellation between PDF operations.
- Merge creates a new PDF. Bookmarks, interactive forms and source metadata may not be preserved.
- Preservation of AcroForm widgets, links, outlines/named destinations, attachments, embedded files, tagged-PDF structure and digital signatures is operation-specific and is not guaranteed across every transformation. The Advanced workspace supports filling and explicitly flattening supported AcroForm fields; flattening intentionally removes field interactivity. Unlocking preserves supported form values in the tested path, but encryption/decryption may invalidate digital signatures. Keep the original file when those structures are important and verify the exact output workflow.
- Convert PNG, JPEG and WebP images into a PDF. Choose page size, orientation, margins and contain/stretch fitting.
- Export PDF pages as PNG/JPEG with page ranges, DPI/quality controls, individual downloads and a local ZIP.
- Extract supported embedded image XObjects and inline image resources from PDF content streams, not page screenshots. Supported decoded RGB, RGBA and grayscale data is re-encoded as PNG.

## Annotation and overlays

- Add text highlights, text notes, freehand paths, rectangles and arrows.
- Use normalized page coordinates so overlays follow zoom and page rotation.
- Undo and redo while the document remains open.
- Export annotations into a new PDF as vector/text page content. These are not interactive PDF annotation objects. Devanagari text notes are shaped locally with HarfBuzz and the bundled Noto Sans Devanagari font, then stored as vector outlines; they are visible but not selectable or searchable. Other characters unsupported by the bundled Latin font are rejected rather than silently replaced.

- Optional draft recovery stores annotation-only snapshots in IndexedDB after explicit opt-in. Drafts are limited to 12 documents, expire after 30 days and can be restored or discarded. PDF bytes are not stored.
- Add ordered text and PNG/JPEG overlays. Position layers by dragging or keyboard controls, resize images proportionally and remove individual layers. Devanagari and basic Latin text are shaped locally with HarfBuzz and the OFL-licensed Noto Sans Devanagari font; this text is stored as vector outlines, so it is visible but not selectable or searchable.
- Drawn signatures and preset stamps are visual image overlays only. They are not cryptographic signatures, certificates or verification marks.

## Conversion and transformation

- Create searchable PDF copies with local English OCR for scanned pages. The current workflow supports PDFs up to 150 MB and 100 pages. Existing text layers are left unchanged; OCR adds invisible searchable text grouped into one PDF text object per recognized OCR line. Handwriting and low-resolution scans may be inaccurate; non-English text is outside the product scope.
- Add visible text watermarks and page numbers to a new PDF copy. Configure page ranges, text, color, opacity, font size, orientation, numbering format, position and margins. Placement accounts for crop boxes and page rotation. Devanagari watermarks use local HarfBuzz shaping and vector outlines; they are not selectable or searchable. Page numbers remain standard Latin text.
- Create print-ready N-up sheets with 2, 4, 6, 9, 16 or custom 2–16 page grids. Configure paper size, orientation, margins, gutters, page ranges and order. Page content is embedded as vector PDF content rather than rasterized.
- Create smaller image-based PDF copies using Screen, Balanced or Print presets. Preview the first page and optionally set a best-effort target size. This is lossy: selectable text, links, forms, signatures and vector content are removed.
- Compare two local PDFs page by page for selectable-text changes, rendered-pixel differences, page-size changes and pages added or removed. A comparison does not establish semantic equivalence or authenticity.
- Repair supported parseable PDFs through a conservative structural rebuild. The output is reopened and checked for page count, geometry, selectable text and bounded rendering. Targeted round-trip fixtures verify selected Info/XMP metadata, basic AcroForm text/checkbox/radio/dropdown controls, URI links, embedded attachments, named destinations and flat/nested outlines, representative Text/Highlight/FreeText/Ink/Stamp annotations, one Text/Popup relationship, one Stamp normal-appearance stream, and one single-stream XFA packet. These fixtures cover only the stated shapes; they do not establish broad support for all PDF extensions, arbitrary annotation appearance states, XFA editing/rendering, packet-array layouts, remote/complex destinations, tags or JavaScript actions. Repair is not general recovery of unreadable files or missing/corrupted page content. A raw `/ByteRange` marker check conservatively refuses likely signed PDFs; it is not cryptographic signature validation.

## Advanced PDF workspace

The `/advanced` workspace provides:

- CropBox cropping with displayed-edge margin mapping for rotated pages. Cropping changes the visible CropBox only; hidden content remains in the file.
- Page resizing that scales page content and annotations.
- Supported AcroForm field inspection and filling, plus explicit form flattening. Flattening removes field interactivity in the exported copy. Text values are preflighted against the current standard form appearance font; Devanagari and other unsupported non-Latin scripts are rejected with a field-specific error instead of creating missing-glyph output.
- Standard PDF Info metadata editing and supported XMP updates. Unrecognized or unsupported XMP structures are not silently discarded.
- Bookmark editing for supported outline structures. The editor does not promise preservation of nested outlines or named destinations.
- Repeatable batch workflows for crop, resize, metadata updates and form flattening. An explicitly saved preset is stored in browser `localStorage` and includes operation settings plus metadata form values (title, author, subject, keywords, creator, producer and language); PDF bytes are not persisted. Use **Clear saved preset** to remove the saved preset from this browser. Batch input is limited to 500 MB combined, and retained batch outputs are limited to 400 MB. Cancellation is cooperative between file-processing steps.

## PDF security

- Protect PDFs locally with AES-256 encryption, confirmed open passwords, optional separate owner passwords and optional reader restrictions for full printing, modification and copying. The generated file is checked for encryption, password validity and selected permission flags before download. Low-resolution-only printing is not offered because the current PDF inspection library cannot independently verify that permission. A distinct owner password is required whenever restrictions are selected.
- Remove standard PDF encryption only with a password the user knows or is otherwise authorized to use. The operation rewrites the PDF structure rather than rasterizing pages.
- Unlocking or encrypting a PDF can invalidate existing digital signatures. The original file is not modified.
- Redaction is not implemented. A crop, black rectangle, annotation or overlay is not redaction. True redaction requires removal of underlying content, sanitization and independent verification.

## Current limitations and verification status

Not implemented:

- Editing existing PDF text in place.
- True interactive PDF annotation objects.
- Cryptographic/digital signatures and certification.
- Additional OCR languages (the supported product scope is English-only).
- Verified secure redaction.
- Office-document conversion and AI document features.

Verification still needed:

- Representative real-world PDF fixtures and independent-reader fidelity checks for overlays, annotations, N-up, OCR, repair, comparison, forms and encryption permissions.
- Real Firefox desktop and macOS/iOS Safari testing.
- Physical Android/iOS touch, rotation and large-document testing.
- Manual keyboard-only and screen-reader walkthroughs, contrast review and repeated performance/memory profiling.

Automated Chromium, Firefox and Playwright WebKit checks do not replace those manual checks. See the [Phase 3 PDF operation QA matrix](qa/PDF_OPERATION_MATRIX.md), [IMPLEMENTATION_GATES.md](../IMPLEMENTATION_GATES.md) and the [browser compatibility matrix](verification/browser-compatibility-matrix.md).

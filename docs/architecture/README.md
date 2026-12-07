# Architecture Overview

## Runtime model

```text
User interface (SvelteKit routes and components)
  ├── Document workspace state
  ├── Viewer adapter
  │     └── PDF.js
  ├── Document operation services
  │     └── pdf-lib
  │           └── Watermark and page-number overlays
  ├── Local OCR service
  │     └── Tesseract.js + self-hosted WebAssembly/model assets
  ├── Annotation model and tools
  ├── Local draft repository (optional IndexedDB)
  └── Export/download pipeline
```

UI components should coordinate workflows, not own PDF parsing or binary manipulation. Adapters isolate third-party library APIs and make the core behavior testable. The current viewer dynamically imports PDF.js from the browser lifecycle and uses the worker asset bundled from the same pinned package.

## Core modules

- `lib/pdf/`: PDF.js browser adapter (`pdfjs-client.ts`), OCR helpers/service (`ocr-helpers.ts`, `ocr-pdf.ts`), watermark geometry/service (`watermark-page-numbers.ts`, `watermark-page-numbers-service.ts`), file-signature/control helpers, and PDF operation services. OCR and watermark/page-number exports write text overlays into new local copies.
- `lib/operations/`: merge, split, extract, reorder, rotate, delete, metadata, export.
- `lib/annotations/`: `annotations.ts` defines validated annotation types and bounded in-memory history; `annotation-geometry.ts` maps normalized points/rectangles through PDF.js viewport transforms. The viewer renders text highlights and text-note overlays; supported annotations can also be exported as vector/text page-content overlays. These are not interactive PDF annotation objects.
- `lib/storage/`: optional local draft persistence and quota/error handling.
- `lib/workers/`: worker entry points for expensive tasks. PDF merging is handled by `workers/merge-pdf.worker.ts`, called through `pdf/merge-pdf-client.ts`; the worker receives local `Blob` objects, reports per-file progress, and is terminated on cancellation.
- `lib/components/`: reusable controls and document workspace UI.

These are target boundaries, not a requirement to create empty folders before they are needed.

## Annotation coordinate contract

Store geometry in normalized page coordinates (0..1) relative to the visible bounds of the unrotated page. The origin is the top-left corner; x increases to the right and y increases downward. Convert to viewport pixels only at render time using PDF.js viewport transforms. The geometry helpers map all four rectangle corners so quarter-turn rotation is handled; unit tests cover zoom and rotation round-trips. Device pixel ratio and resize behavior continue to use CSS viewport coordinates independent of the canvas backing bitmap. Stroke widths are fractions of the page's shorter side.

## Data lifecycle

1. User selects or drops a file.
2. Validate file type/signature and apply practical size warnings.
3. Load the document locally through the PDF.js adapter; avoid object URLs unless a later workflow specifically needs one.
4. Render the current page locally. The first viewer iteration intentionally keeps only one page canvas mounted at a time.
5. Export a new output file without silently modifying the source.
6. Release worker, PDF.js, canvas, and object URL resources when the document closes.

Optional draft persistence must be explicit, local-only, quota-aware, and clearable by the user. Saved batch presets are also browser-local and must expose a clear action because metadata fields can contain sensitive user-entered values.

## Security and privacy

- Treat PDFs and extracted strings as untrusted input.
- Never inject extracted PDF text as HTML.
- Keep file bytes and extracted document content out of telemetry and logs.
- Validate page ranges, annotation geometry, and operation inputs.
- Avoid remote services for core workflows.
- Document encryption/password handling limitations accurately.
- Do not ship a redaction feature until content removal, sanitization, and independent output verification are implemented and tested.

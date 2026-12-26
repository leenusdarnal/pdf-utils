# Architecture

PDF Utils is built with SvelteKit 3, Svelte 5, TypeScript, Tailwind CSS v4 and Vite. The visual system follows _Refactoring UI_ principles: clear hierarchy, deliberate spacing, restrained color, readable type and minimal decorative borders.

## Component boundaries

- The homepage route (`src/routes/+page.svelte`) owns file validation, theme persistence, lazy tool loading and active-workspace lifecycle.
- `HomeToolGallery.svelte` owns the tool discovery cards and receives the route's lazy loader, close callback and organizer-picker callback. Tools remain dynamically imported only after a user chooses one.
- `HomeUploadPanel.svelte` presents the hero/drop zone and file feedback. The route retains PDF signature validation and file-selection orchestration, passing drag, drop and pick callbacks so IDs and accessible labels stay stable.
- `TextImageOverlayHeader.svelte` presents the text/image overlay workspace identity and file controls; PDF parsing, PDF.js preview lifecycle, gesture state and export remain in `TextImageOverlay.svelte`.
- `src/lib/pdf/content-overlay-interactions.ts` owns pure pointer/keyboard geometry and immutable draft-patching helpers. `TextImageOverlay.svelte` retains DOM events, pointer capture, selected-control state, preview rendering, resource cleanup and export orchestration. The pure helpers are unit-tested independently so coordinate and bounds behavior can be verified without a browser.

## PDF Studio workspace

The homepage validates a selected PDF and lazily opens `PdfStudio.svelte`. Studio owns the grouped tool navigator and the active viewer/tool panel. File-taking tools receive the selected browser `File` through an optional `initialFile` prop while keeping their existing validation, operation and cleanup boundaries. Merge receives the current PDF as its first item; Compare receives it as the baseline. Advanced, Protect and Unlock use a small in-memory `studio-session.ts` handoff so their dedicated routes can prefill the same File and return to Studio. The handoff is not persistent storage.

## Runtime boundaries

- **UI:** SvelteKit routes and components coordinate user workflows, file selection, progress, errors and downloads.
- **PDF rendering:** `src/lib/pdf/pdfjs-client.ts` loads PDF.js in the browser and configures the worker from the same pinned package.
- **PDF operations:** `src/lib/pdf/*.ts` contains document parsing and binary manipulation services, primarily using `pdf-lib`. Devanagari text overlays and watermarks use the lazily loaded `harfbuzzjs` engine with the locally bundled Noto Sans Devanagari font; glyphs are emitted as vector outlines, not embedded searchable text.
- **OCR:** `src/lib/pdf/ocr-pdf.ts` and `ocr-helpers.ts` use Tesseract.js with self-hosted WebAssembly and English language assets. OCR remains browser-local.
- **Annotations:** `src/lib/annotations/` defines validated annotation data, geometry, undo/redo and optional draft recovery. `src/lib/pdf/export-annotations.ts` serializes supported annotations as page-content overlays.
- **Storage:** theme selection and explicitly saved advanced batch presets use browser `localStorage`; presets include metadata form values but no PDF bytes and can be cleared from the advanced workspace. Optional IndexedDB persistence is limited to annotation-only drafts after explicit user opt-in; drafts can contain note text and a file fingerprint, but not PDF bytes.
- **Workers:** PDF merge runs in a dedicated module worker (`src/lib/workers/merge-pdf.worker.ts`) through `src/lib/pdf/merge-pdf-client.ts`, with per-file progress and immediate termination on cancellation. Other heavy operations remain candidates for the same worker pattern.

See the [detailed runtime architecture](architecture/README.md) for the module map, data lifecycle and annotation coordinate contract.

The text/image overlay workspace keeps PDF parsing, PDF.js preview lifecycle, pointer-gesture state and export orchestration in `TextImageOverlay.svelte`. Its document identity, workspace heading, back navigation and file-selection controls are presented by `TextImageOverlayHeader.svelte` through explicit file/count/disabled-state props and callbacks.

## Data lifecycle

1. The user selects or drops a local file.
2. The application validates the file signature and applies practical size/page limits.
3. PDF.js or a document-operation service reads the file locally in the browser.
4. Rendering and transformations occur locally; extracted text is treated as untrusted input.
5. The user downloads a new output file. The selected source is not overwritten.
6. Worker, PDF.js, canvas and object-URL resources are released when no longer needed.

## Engineering constraints

1. Keep PDF parsing and binary manipulation out of UI components.
2. Keep file bytes and extracted document content out of telemetry, logs, issues and remote storage.
3. Never inject extracted PDF text as unsafe HTML.
4. Validate page ranges, annotation geometry, file sizes and operation inputs.
5. Prefer vector/text PDF content over whole-page rasterization when fidelity permits.
6. Disclose lossy operations and document structures that may not survive transformations.
7. Never claim secure redaction unless underlying content is removed, structures are sanitized and output is independently verified.
8. Review third-party licenses before copying or adapting reference code.

## Quality strategy

- Unit tests cover PDF service behavior and bounded edge cases.
- Playwright covers core Chromium workflows and focused Firefox/WebKit compatibility.
- axe-core scans key tools in light and dark themes.
- Manual verification remains necessary for physical devices, real Safari, assistive technology, independent PDF readers and representative real-world documents.

See [IMPLEMENTATION_GATES.md](../IMPLEMENTATION_GATES.md) for features intentionally gated on licensing, fidelity, privacy or security review.

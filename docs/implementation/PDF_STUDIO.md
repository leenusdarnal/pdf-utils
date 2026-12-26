# PDF Studio

**Status:** implementation in progress — 26 December 2026

## User outcome

After selecting a valid PDF, users enter a unified Studio workspace with the document open and the existing PDF Utils tools available from a grouped navigator.

## Workspace behavior

- The initial view is the current PDF.js viewer, including continuous reading, local search, page navigation, print and annotation controls.
- The navigator exposes implemented operations: organize pages, merge, split, annotate, add text/images/signatures/stamps, PDF-to-image export, images-to-PDF conversion, embedded-image extraction, text/Markdown export, English searchable OCR, compression, watermark/page numbers, N-up, compare, repair, password protection/unlocking and advanced editing.
- Single-document tools receive the selected browser File as an in-memory prop and run their existing local validation and processing code. Merge starts with the selected PDF as its first item. Compare uses it as the baseline and requires a second PDF.
- Advanced, Protect and Unlock use an in-memory handoff when entering their dedicated routes. Returning to the root path restores the Studio document.
- Tool Back actions return to the Studio viewer. Close Studio clears the handoff reference and returns to the homepage.

## Privacy and scope

- PDF bytes and extracted document content are not uploaded, telemetered or persisted by the Studio.
- The handoff stores only a File reference in module memory. It does not use localStorage or IndexedDB.
- No new OCR engines, OCR languages, runtime dependencies, cloud processing or account requirements are introduced.
- AI chat/summarisation/translation, Office conversion and secure redaction are not advertised as Studio tools because they are not shipped capabilities.

## Acceptance criteria

1. Valid upload opens Studio with the existing viewer and grouped tool navigation.
2. Viewer and tool navigation work on desktop and narrow/mobile layouts.
3. Single-document tools preload the selected file and keep their own file-size, signature, cancellation and cleanup guards.
4. Merge preloads the document as item one; Compare uses it as baseline and enforces its existing per-file size limit.
5. Advanced, Protect and Unlock open with the same File and return to Studio without a second upload.
6. Invalid uploads still display the existing accessible home-page validation error.
7. File handoff is memory-only and does not cause document network requests or persistent storage.
8. Browser regression tests cover upload-to-Studio and navigation with a preloaded document.

Physical-device and physical-printer testing remain deferred under the existing project decision.

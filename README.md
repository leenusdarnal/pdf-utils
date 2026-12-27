# PDF Utils

**A free, privacy-first PDF toolkit that processes documents locally in your browser.**

Open the [live application](https://leenusdarnal.github.io/pdf-utils/). Core PDF workflows run on your device; PDF files are not uploaded to an application server.

## What it can do

- **Studio:** upload once, then move between the viewer and existing PDF tools from one grouped workspace.
- **View:** continuous PDF viewing, virtualized thumbnails, local text search, zoom, document information and text export.
- **Organize:** merge, split, reorder, rotate, duplicate, delete and extract pages.
- **Annotate:** highlights, notes, freehand and shape tools, undo/redo, optional local draft recovery and vector/text export.
- **Convert:** images to PDF, PDF pages to PNG/JPEG, embedded-image extraction and English searchable OCR.
- **Transform:** watermarks, page numbers, N-up layouts and lossy image-based compression.
- **Advanced:** crop, resize, AcroForm filling and flattening, metadata and bookmark editing, batch workflows.
- **Compare and repair:** page-by-page text/visual comparison and conservative structural PDF repair.
- **Protect:** AES-256 PDF protection and authorized password removal.

See [Features and limitations](docs/FEATURES.md) for details, constraints and current verification status.

## Privacy and document fidelity

- PDF parsing and document operations are performed locally in the browser for core workflows.
- Annotation draft recovery is optional. When enabled, annotation geometry and note text plus a local file fingerprint are stored in this browser's IndexedDB; the PDF bytes are not stored. Drafts can be restored or discarded.
- Theme choice and explicitly saved advanced batch presets are stored in browser `localStorage`. A batch preset includes operation settings and metadata form values (such as title and author), but never PDF bytes. Use **Clear saved preset** in the advanced batch workspace or clear this site's browser data to remove it.
- Export operations create a separate output file and leave the selected source unchanged.
- Compression is intentionally lossy and removes selectable text and interactive/vector content.
- Merging creates a new PDF and may not preserve source bookmarks, interactive forms or metadata.
- Repair is conservative and only rebuilds supported, parseable PDFs. Before returning an output it checks page count, page geometry, selectable text and bounded page rendering. Round-trip fixtures cover selected Info/XMP metadata, basic AcroForm controls, URI links, embedded attachments, named destinations and outlines, common annotation types, and one XFA packet stream. These are fixture-specific checks, not a promise to preserve every PDF feature. Repair does not recover unreadable files or missing page content; a raw `/ByteRange` marker check conservatively refuses likely signed PDFs but is not cryptographic signature validation.
- Cropping changes the visible CropBox; it does not erase hidden content.
- Annotation export and drawn signatures/stamps are page-content overlays, not interactive PDF annotations or cryptographic signatures. Devanagari text notes use local HarfBuzz shaping and vector outlines, so they are visible but not selectable/searchable; other characters unsupported by the bundled Latin font are rejected rather than replaced. Interactive form fields currently reject text their standard appearance font cannot encode, including Devanagari and other unsupported non-Latin scripts.
- PDF permission flags are enforced by compatible PDF readers and are not DRM. Encrypting or decrypting a signed PDF invalidates signature validation on the resulting copy; the source remains unchanged.
- Redaction is not available. It will not be implemented as a black rectangle, crop or other visual overlay.

## Documentation

- [PDF Studio workspace](docs/implementation/PDF_STUDIO.md)

- [Feature catalogue and limitations](docs/FEATURES.md)
- [Architecture and engineering constraints](docs/ARCHITECTURE.md)
- [ForgeKit-derived engineering adoption](docs/engineering/FORGEKIT_ADOPTION.md)
- [AI agent instructions](AGENTS.md)
- [Engineering skills](skills/)
- [Phase 8 security and maintainability hardening](docs/engineering/PHASE_8_HARDENING.md)
- [Detailed runtime architecture](docs/architecture/README.md)
- [Deferred engine and security gates](IMPLEMENTATION_GATES.md)
- [Implementation tracker](docs/PROJECT_PLAN.md)
- [Browser compatibility checklist](docs/verification/browser-compatibility-matrix.md)
- [Final release readiness checklist](docs/RELEASE_CHECKLIST.md)
- [Phase 6 runtime privacy and security audit](docs/verification/phase-6-runtime-audit.md)
- [Third-party dependency and asset notices](THIRD_PARTY_NOTICES.md)

## Development

**Requirements:** Node.js 22.17.0 or newer.

```bash
npm install
npm run dev
```

Useful checks:

```bash
npm run lint
npm run license:check
npm run privacy:check
npm run check
npm test
npm run build
npm run test:e2e
npm run audit:full
```

Pull-request CI blocks on moderate-or-higher production dependency advisories. A scheduled weekly audit checks the full production and development dependency tree at the strict low-severity threshold. CI also runs lockfile licence-metadata checks, a runtime privacy-boundary source audit, formatting, Svelte/TypeScript checks, unit tests, production builds and Playwright browser regressions. Chromium runs the full browser suite; Firefox and Playwright WebKit run focused compatibility checks. Playwright WebKit is not a substitute for testing real Safari. Physical-device, manual screen-reader, keyboard-only and independent-PDF-reader verification remain open items.

## Deployment

The public site is hosted on GitHub Pages: https://leenusdarnal.github.io/pdf-utils/

GitHub Actions builds and deploys the static SvelteKit application from `main`. GitHub Pages serves the application; PDF processing remains in the browser.

## License

[MIT](LICENSE) covers the project source. Third-party dependencies retain their own licenses and notices. The bundled Noto Sans Devanagari font is separately licensed under the [SIL Open Font License 1.1](src/lib/pdf/fonts/OFL.txt).

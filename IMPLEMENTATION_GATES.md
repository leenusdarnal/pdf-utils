# Deferred engine and security gates

Last reviewed: 2026-11-30

The following roadmap work is deliberately not represented as complete until its runtime, licensing, privacy, output fidelity and security acceptance criteria can be met.

## Office conversion

A browser-local LibreOffice WebAssembly runtime is a possible route, but one public build is reported at roughly 235 MB before conversion. That conflicts with PDF Utils' lightweight-first objective and would impose a substantial first-use download. Do not replace true Office rendering with HTML text extraction or page rasterization and call it a faithful conversion: layout, pagination, formulas, charts, embedded objects and presentation behavior can be lost. Reconsider after a lazy-download and hosting strategy, per-format fixtures, licensing review, and explicit first-run disclosure are approved.

## Secure redaction

A crop box, black rectangle, annotation, whiteout, or overlay is not redaction. A true implementation must remove underlying text, images and vector content, sanitize document structures and metadata, then independently verify that the sensitive information cannot be recovered from text extraction, search, copy/paste, object streams, incremental revisions, OCR or attachments.

MuPDF.js exposes a real redaction-annotation and apply workflow, but its distribution is dual-licensed under AGPL-3.0-or-later or a commercial Artifex license. Confirm the repository's distribution model and license obligations or obtain a commercial license before bundling it. No redaction UI should be released before independent security review.

## Password protection and authorized unlocking

Do not emulate PDF encryption with Web Crypto or bypass unknown credentials. The current PDF.js/pdf-lib stack does not supply a complete PDF encryption workflow. A qpdf WebAssembly wrapper is a candidate, but it must pass pinned-version, license and dependency review, bundle-size measurement, standard-handler encryption tests, wrong-password tests, metadata/permission behavior tests and independent-reader interoperability tests. Unlocking must require a password the user knows or is otherwise authorized to use.

## AI document features

Local inference frameworks can support summarization, translation and question answering, but model weights need to be downloaded and stored, browser capabilities vary, and inference can consume substantial RAM/compute. Keep the default workflow offline. Any local-model path needs an explicit model download, size and hardware disclosure, progress/cancellation and memory limits. Any remote provider path needs separate opt-in, clear processing terms and an explicit document transfer step. Never silently upload a PDF or fall back to a cloud model.

## Manual quality exit checklist

Automated Chromium, Firefox and Playwright WebKit checks do not substitute for:

- Actual Firefox desktop and macOS/iOS Safari verification.
- Real Android/iOS touch and rotation behavior on physical devices.
- Manual keyboard-only and screen-reader walkthroughs.
- Representative real-world PDFs opened in independent PDF readers, including rotated/cropped pages, forms, annotation layers, N-up output, OCR, comparison and repaired files.
- Repeated performance runs and browser memory profiling on representative large documents.
- Independent security testing before redaction or encryption is released.

Record the browser/device, reader/version, fixture category, test date, observed result and reviewer before closing the relevant quality/security tracker row.

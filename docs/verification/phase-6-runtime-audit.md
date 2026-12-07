# Phase 6 — Runtime privacy and security audit

Last reviewed: 7 December 2026  
Audit baseline: `cb544a20ccaeb0d181d6c7f6ceecb8160bb15d83` (main after PR #141)

## Scope and method

A source-level review covered all **74 runtime TypeScript, JavaScript and Svelte files** under `src/` (test files excluded). The review searched for network APIs, browser storage, logging, clipboard access, cookies, service-worker registration, worker messaging and object-URL creation/cleanup. The runtime-boundary check is now automated by `npm run privacy:check` and included in `npm run verify:static`.

This is a source-code audit, not a browser network capture, penetration test, legal opinion or proof against compromised dependencies, browser extensions, operating-system capture or malicious PDF content. The source scanner is a deliberately narrow regression guard; it is not a JavaScript parser and cannot detect every aliased or dynamically constructed API.

## Network and document-data flow

The reviewed runtime source contains one direct `fetch()` call: it loads the Noto Sans Devanagari font asset imported by Vite as a bundled `?url` resource. It is a same-origin application asset, not a user-selected URL or a remote document-processing endpoint.

- PDF.js receives the selected file bytes through `getDocument({ data })`; it is not given a remote document URL.
- OCR uses the application's base path for its worker, WebAssembly core and English language model. `workerBlobURL: false` avoids creating a worker from a Blob URL.
- PDF operation workers receive in-memory file bytes and return in-memory results through worker messages.
- No runtime `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, service-worker registration, cookie access, clipboard API or application console logging was found in the reviewed source.
- No application analytics or telemetry integration was found in the reviewed runtime source.

The source review found no code path intentionally sending PDF bytes, extracted text or passwords to an application server. This conclusion is limited to the reviewed source and must not be represented as an independently captured network trace.

## Browser-local persistence

| Storage                                       | Purpose and contents                                                                                                                                                                                            | User control / retention                                                                                              |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `localStorage` key `pdf-utils-theme`          | The selected light/dark theme only                                                                                                                                                                              | Can be cleared through browser site-data controls                                                                     |
| `localStorage` key `pdf-utils-batch-workflow` | Explicitly saved batch settings: selected operations, crop margins, page size, orientation, fit, page selection and the metadata form values (title, author, subject, keywords, creator, producer and language) | The advanced workspace now exposes **Clear saved preset**; users can also clear browser site data                     |
| IndexedDB database `pdf-utils-local-drafts`   | Optional annotation-only draft snapshots. A draft includes a local file name/size/modified-time fingerprint, timestamps, annotation geometry and text-note content; PDF bytes are not stored                    | Draft recovery is opt-in; users can restore or discard drafts. Limits: 12 drafts, 30 days, 4 MiB per serialized draft |

Treat saved batch metadata and annotation note text as potentially sensitive because they may contain user-entered personal or document information. They remain in browser-local storage unless the user exports or otherwise shares them. Clearing a saved batch preset does not clear annotation drafts; those are managed separately in the viewer.

## Object URLs, workers and temporary resources

- Preview URLs for generated images/PDFs are revoked when replaced or when their owning component is destroyed.
- Download URLs are revoked after the browser has had time to start the download.
- The PDF viewer revokes the temporary print URL if the popup is blocked and schedules revocation after five minutes when a print tab opens.
- OCR workers are terminated on completion, error or abort; cancellable operation workers are terminated by their client lifecycle.
- Annotation IndexedDB connections are closed after transactions and on version changes.

The source review found cleanup paths for the reviewed object-URL and worker creation sites. Browser-specific memory behavior and long-session leak testing remain part of deployed/manual verification.

## Password and PDF-security review

- Protect PDF validates an 8-character minimum and a 127-byte UTF-8 maximum, creates a separate encrypted copy, requests AES-256 and verifies the output encryption, supplied user password and selected permission flags before returning the output.
- Unlock PDF requires a supplied password, removes standard PDF encryption locally and checks that the returned copy is no longer encrypted.
- Protect and unlock clear password state in `finally` paths after an actual processing attempt. The protection E2E regression covers cleanup after a failed encryption attempt; unlock has its own browser coverage.
- Passwords are held in application memory only for the active operation in the reviewed code; no password logging or browser-storage path was found.
- PDF permission flags are reader-enforced restrictions, not DRM and not a guarantee that a recipient cannot extract or copy content with other software.
- Encrypting or decrypting rewrites the PDF and invalidates existing digital-signature validation on the resulting copy. The source file remains unchanged.

This source review does not replace cryptographic review of the underlying qpdf/pdfstudio implementation, independent-reader interoperability testing or review of every supported encryption revision.

## Licensing and provenance

- The project source is MIT licensed.
- `THIRD_PARTY_NOTICES.md` inventories 164 locked npm package records (22 direct and 142 transitive) from lockfile licence metadata.
- The Noto Sans Devanagari font has a bundled SIL Open Font License 1.1 notice.
- The three synthetic external fixtures are recorded as CC0 1.0; the pinned arXiv fixture is attributed as CC BY 4.0.

The package-lock inventory is not a review of each upstream licence text, bundled notice, patent grant, exception or redistribution condition. Legal/licensing clearance remains outstanding for the direct and transitive dependencies and fixture redistribution.

## Automated guardrail

Run:

```bash
npm run privacy:check
```

The check scans runtime source for unreviewed network, logging and browser-storage APIs. Its explicit exceptions are the bundled-font fetch, theme/workflow localStorage and opt-in annotation IndexedDB. New exceptions must be reviewed, documented and narrowly allowlisted. CI runs this check through `npm run verify:static`.

## Remaining release gates

- Capture and review browser network traffic on the deployed production site with representative tools and local fixtures.
- Review upstream licence texts and bundled notices, including the PDF engine/WASM assets and all fixture redistribution terms.
- Run a clean-checkout install and full `npm run verify` on the exact release candidate; review all browser diagnostics.
- Smoke-test representative deployed workflows and reopen outputs in independent PDF readers.
- Complete Phase 5 keyboard-only, real screen-reader, actual Safari and physical Android/iOS verification. These checks cannot be simulated or honestly signed off by repository automation.
- Record any accepted compatibility gaps and obtain explicit release-owner sign-off before declaring the product release-ready.

**Audit outcome: source-level privacy and password-handling review completed; release sign-off remains blocked by the gates above.**

## Production baseline smoke check — 7 December 2026

A read-only browser session checked the currently deployed GitHub Pages baseline at `cb544a20ccaeb0d181d6c7f6ceecb8160bb15d83`:

- Homepage loaded with the expected PDF Utils title, main heading, toolkit section, tool cards and navigation.
- `/advanced` loaded with the Advanced PDF workspace heading and basic controls.
- `/protect-pdf` loaded with the Protect PDF heading and password/permission controls.
- `/unlock-pdf` loaded with the Unlock PDF heading and file/password controls.
- No visible error/404 page, browser-reported failed request or uncaught runtime exception was observed in the post-navigation diagnostic windows.
- The browser reported two non-blocking accessibility recommendations: Protect PDF could include an optionally hidden username field for password managers; Unlock PDF's password input is not inside a form. No form was submitted, no file was uploaded, no password was entered and no settings were changed.

The diagnostic view did not expose HTTP status codes and covered only the immediate post-navigation windows. This is a route/render smoke check, not a full network trace, representative PDF operation test, or verification of the not-yet-merged PR #142 candidate. The full deployed workflow smoke suite remains open.

## Post-merge production verification — 7 December 2026

The audit/privacy-control implementation was merged as `094d2f76974d3e285d8e1ae22eca88ae4d99d50d`. Post-merge CI run [#47844844963](https://github.com/leenusdarnal/pdf-utils/actions/runs/47844844963) passed quality and browser jobs; the Playwright suite reported **149 passed**. GitHub Pages deployment [#47844844540](https://github.com/leenusdarnal/pdf-utils/actions/runs/47844844540) passed build and deploy for the same commit.

A second read-only production browser check then visited:

- [Homepage](https://leenusdarnal.github.io/pdf-utils/)
- [Advanced PDF workspace](https://leenusdarnal.github.io/pdf-utils/advanced)
- [Protect PDF](https://leenusdarnal.github.io/pdf-utils/protect-pdf)
- [Unlock PDF](https://leenusdarnal.github.io/pdf-utils/unlock-pdf)

All four pages rendered their expected headings. Across route navigation and a read-only deployed-bundle inspection, **219 observed response events reported HTTP 200**, with zero `Network.loadingFailed` events, zero uncaught `Runtime.exceptionThrown` events and no page-console calls observed. The advanced batch toolbar is conditional: in a clean browser session without a saved preset, the Clear saved preset control is correctly absent; the deployed bundle confirms it is rendered when the saved-preset flag is true. No file was uploaded, no password was entered, and no preset was saved or cleared.

Chromium emitted non-fatal DOM accessibility recommendations on the password pages (password-manager form semantics). These are not runtime exceptions or failed network requests and should be considered during the outstanding manual accessibility review.

This verification establishes the deployed routes and static asset delivery, not the behavior of representative PDF operations over a production session. Operation-level network inspection, actual file processing smoke tests, export reopening and independent-reader checks remain open.

# Phase 6 — Release readiness checklist

Last reviewed: 7 December 2026

This checklist prepares the current `main` build for a responsible release. A checked item must have reproducible evidence. The source-level findings are recorded in [the Phase 6 runtime privacy and security audit](verification/phase-6-runtime-audit.md). An automated green build does not waive the manual Phase 5 accessibility and device-verification gates.

## Release candidate

- Repository: `leenusdarnal/pdf-utils`
- Production URL: https://leenusdarnal.github.io/pdf-utils/
- Candidate commit at checklist creation: `e93ca2a075e79c03c84616b026ef08e753612ca7`
- CI run #769: https://github.com/leenusdarnal/pdf-utils/actions/runs/47774649084 — quality and browser jobs passed.
- GitHub Pages run: https://github.com/leenusdarnal/pdf-utils/actions/runs/47774649571 — build and deployment jobs passed.
- Project source licence: MIT (`LICENSE`).
- Phase 6 preparation baseline now merged to `main`: `cb544a20ccaeb0d181d6c7f6ceecb8160bb15d83` (PR #141); post-merge CI run #47791297630 and Pages deployment run #47791297620 both passed.
- The current audit and privacy-control increment is tracked in PR #142; its exact-head checks and production deployment must pass before its changes are treated as integrated.

## 1. Documentation reconciliation

- [x] README links to the feature catalogue, architecture, implementation gates, project plan and browser compatibility matrix.
- [x] Feature catalogue describes supported workflows and important fidelity limitations.
- [x] Browser matrix distinguishes automated Chromium/Firefox/Playwright WebKit coverage from actual Safari and physical-device testing.
- [ ] Reconcile every public feature claim against the shipped UI and current QA evidence.
- [ ] Confirm all user-visible limits, file-size/page-count caps, lossy operations and unsupported PDF structures are documented consistently.
- [ ] Review deployment and development instructions from a clean checkout.

## 2. Licensing and notices

- [x] Root `LICENSE` contains the MIT License and copyright notice.
- [x] README states that third-party dependencies retain their own licences and identifies the bundled Noto Sans Devanagari font's SIL Open Font License 1.1.
- [x] Generate a direct and transitive dependency licence inventory from the committed lockfile in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md): 164 package records, including 22 direct dependency records; all 164 declare licence metadata.
- [x] Add `npm run license:check` to the static verification pipeline so missing lockfile licence metadata fails CI.
- [ ] Review upstream licence texts and bundled notices for every direct/transitive dependency; lockfile metadata is an inventory aid, not legal clearance.
- [ ] Confirm every bundled font, WASM/runtime asset, fixture and copied resource has an attributable source and compatible licence.
- [x] Add a consolidated third-party notices inventory documenting declared package licences and the separately licensed font.
- [x] Record source, pinned revision, provenance and licence attribution for the three CC0 synthetic fixtures and the CC BY 4.0 arXiv real-world fixture in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
- [ ] Independently verify that all fixture and asset redistribution terms remain compatible before release.

## 3. Privacy and security disclosures

- [x] README states that core PDF workflows run locally and that PDFs are not uploaded to an application server.
- [x] README discloses optional annotation-only IndexedDB draft recovery and that PDF bytes are not stored there.
- [x] README and feature catalogue explicitly state that secure redaction is unavailable.
- [x] Documentation distinguishes visual signatures/stamps from cryptographic signatures and describes lossy compression and crop limitations.
- [x] Complete a source-level audit of all 74 runtime TypeScript/JavaScript/Svelte files. Findings and scope limitations are recorded in [the Phase 6 runtime audit](verification/phase-6-runtime-audit.md).
- [x] Confirm the reviewed source has no app telemetry integration, application console logging, clipboard API, cookies, service-worker registration, XHR, WebSocket, EventSource or `sendBeacon` usage. The sole direct `fetch()` loads the Vite-bundled Devanagari font asset; OCR worker/core/language assets use same-origin application paths.
- [x] Review browser-local storage contents and add a **Clear saved preset** action for advanced batch workflow settings. The saved preset includes metadata form values; README and feature documentation now disclose this. Annotation drafts remain opt-in and annotation-only.
- [x] Review source-level object-URL, worker, IndexedDB, download and password-input cleanup paths. Runtime memory profiling and browser network capture remain required verification tasks.
- [ ] Capture and inspect network traffic on the deployed production site using representative local PDF workflows; the source review is not a network trace.
- [ ] Confirm test diagnostics and browser crash artifacts contain no sensitive user content; CI currently retains Playwright failure diagnostics for seven days.
- [ ] Review upstream dependency licence texts and bundled notices; lockfile metadata is not legal clearance.
- [ ] Re-run dependency and static security audits against the final release commit.
- [x] Review password handling and disclosures: protection requests AES-256 and verifies output/password/permission flags; unlock checks that output is no longer encrypted; both clear password state after processing. Documentation now notes that permission flags are reader-enforced and encryption/decryption invalidates digital signatures on the output. The source review is not an independent cryptographic audit.

## 4. Required verification

- [ ] Run `npm ci` using the Node version pinned in `.nvmrc` and confirm `npm run license:check` reports all locked package records.
- [ ] Run `npm run verify` against the exact release candidate.
- [ ] Confirm formatting, Svelte/type checks, unit tests, dependency audit, root build, Pages base-path build and all configured browser projects pass.
- [ ] Confirm browser diagnostics are reviewed for any failed or skipped tests.
- [x] Read-only production baseline route smoke check: homepage, `/advanced`, `/protect-pdf` and `/unlock-pdf` rendered their expected headings and controls; no visible error page, failed request event or uncaught runtime exception was observed in the immediate post-navigation windows. See [the runtime audit](verification/phase-6-runtime-audit.md). This verifies the current main baseline only, not the pending PR #142 candidate.
- [ ] Confirm the production GitHub Pages deployment corresponds to the exact final release commit.
- [ ] Smoke-test representative import, view, split, merge, conversion, annotation, compression, OCR and password-protection workflows on the deployed site; no PDFs or passwords were submitted during the read-only route check.
- [ ] Confirm exports reopen and source files remain unchanged.

## 5. Phase 5 manual release gates

These checks remain required. Do not mark them passed based on Playwright, axe-core or viewport emulation.

- [ ] Desktop Chrome/Chromium keyboard-only walkthrough.
- [ ] Desktop Firefox manual workflow and keyboard checks.
- [ ] macOS Safari and VoiceOver.
- [ ] iOS Safari, VoiceOver, file picker, touch and orientation.
- [ ] Android Chrome, TalkBack, file picker, touch and orientation.
- [ ] Record OS, browser, assistive-technology and device versions, date, tester, fixture, outcomes and issue links in `docs/verification/browser-compatibility-matrix.md`.
- [ ] Fix findings or document an explicit, reviewed acceptance with rationale.

Where a platform/device is genuinely unavailable, retain the item as outstanding and state that limitation in release notes. Do not imply comprehensive compatibility.

## 6. Release decision

Release sign-off is permitted only when:

1. Sections 1–4 are complete with evidence.
2. Phase 5 exit criteria are satisfied, or every unavailable manual platform is explicitly retained as a release limitation and accepted by the project owner.
3. No unresolved critical/high security or data-loss issue remains.
4. The exact release commit has green CI and a successful production deployment.
5. The release notes describe known limitations, unsupported features and any material compatibility gaps.

**Current decision: NOT READY FOR FINAL SIGN-OFF.** Automated CI and GitHub Pages deployment passed for commit `e93ca2a075e79c03c84616b026ef08e753612ca7`, but the manual Phase 5 checks and several licensing, privacy and release verification tasks above remain open. This checklist is a preparation tracker, not a declaration that the release is complete.

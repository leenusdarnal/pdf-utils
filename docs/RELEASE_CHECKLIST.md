# Phase 6 — Release readiness checklist

Last reviewed: 25 December 2026

This checklist prepares the current `main` build for a responsible release. A checked item must have reproducible evidence. The source-level findings are recorded in [the Phase 6 runtime privacy and security audit](verification/phase-6-runtime-audit.md). An automated green build does not waive the manual Phase 5 accessibility and device-verification gates.

**OCR product scope (24 December 2026):** English-only, browser-local Tesseract.js 7 using the pinned English model. No additional OCR languages, engines or remote OCR services are in the release scope. Validate English text recognition, searchable-text placement, runtime loading and memory behavior; historical multilingual benchmark artifacts are not product acceptance requirements. Physical Android/iOS and printer validation remain deferred to later QA/release validation.

## Release candidate

- Repository: `leenusdarnal/pdf-utils`
- Production URL: https://leenusdarnal.github.io/pdf-utils/
- Candidate commit at checklist creation: `e93ca2a075e79c03c84616b026ef08e753612ca7`
- CI run #769: https://github.com/leenusdarnal/pdf-utils/actions/runs/47774649084 — quality and browser jobs passed.
- GitHub Pages run: https://github.com/leenusdarnal/pdf-utils/actions/runs/47774649571 — build and deployment jobs passed.
- Project source licence: MIT (`LICENSE`).
- Phase 6 preparation baseline now merged to `main`: `cb544a20ccaeb0d181d6c7f6ceecb8160bb15d83` (PR #141); post-merge CI run #47791297630 and Pages deployment run #47791297620 both passed.
- Phase 6 audit/privacy controls merged through PR #142 as `094d2f76974d3e285d8e1ae22eca88ae4d99d50d`. PR formatting passed; post-merge CI #47844844963 passed quality and browser jobs (149 browser tests); Pages deployment #47844844540 passed build and deploy for the same commit.
- Post-merge production smoke check observed 219 HTTP 200 responses across the homepage, advanced, protect, unlock and deployed-bundle navigations; zero failed-request events and zero uncaught runtime exceptions. No files or passwords were submitted.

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
- [x] Perform a read-only production route/bundle network and runtime check after the PR #142 deployment: 219 observed responses returned HTTP 200, with zero failed-request events and zero uncaught runtime exceptions. This did not exercise PDF processing or upload a file.
- [ ] Capture and inspect network traffic during representative local PDF workflows; route navigation is not a substitute for an operation-level trace.
- [ ] Confirm test diagnostics and browser crash artifacts contain no sensitive user content; CI currently retains Playwright failure diagnostics for seven days.
- [ ] Review upstream dependency licence texts and bundled notices; lockfile metadata is not legal clearance.
- [x] Re-run dependency and static security audits against the final release commit: post-merge quality CI passed on `094d2f76`, including npm audit, licence metadata audit and the runtime privacy check.
- [x] Review password handling and disclosures: protection requests AES-256 and verifies output/password/permission flags; unlock checks that output is no longer encrypted; both clear password state after processing. Documentation now notes that permission flags are reader-enforced and encryption/decryption invalidates digital signatures on the output. The source review is not an independent cryptographic audit.

- [x] Add a conservative Repair action allowlist: allow internal `GoTo` destinations and absolute HTTP(S) URI links without embedded credentials; refuse JavaScript, Launch, remote-file, form, media, other non-allowlisted and malformed action dictionaries. Unit and UI regressions verify safe refusal and source immutability. See [Repair active-content policy](engineering/REPAIR_ACTIVE_CONTENT_POLICY.md). This is a targeted parser-level guard, not a full PDF sanitizer or external security review.

## 3A. Critical dependency assurance

- [x] Record exact npm tarball URLs and SHA-512 integrity values for `pdf-lib` and `pdfstudio` in the [critical dependency review](engineering/CRITICAL_DEPENDENCY_REVIEW.md).
- [ ] Verify package publisher/provenance attestations where available; record when absent or unverifiable.
- [x] Build and verify a matched qpdf 12.4.4 JavaScript/WASM pair from the GitHub-verified source commit with pinned Emscripten 4.0.15 and port archives. Record source/toolchain and artifact hashes in `vendor/qpdf-wasm/12.4.4/` (PR [#248](https://github.com/leenusdarnal/pdf-utils/pull/248)).
- [x] Include qpdf, Emscripten, zlib 1.3.1 and IJG libjpeg 9f licence/notice texts alongside the vendored artifacts and in `THIRD_PARTY_NOTICES.md`.
- [ ] Complete independent security/cryptographic review of the new qpdf WASM, including malformed PDF parser inputs; verify publisher provenance for the separate `pdfstudio` wrapper and complete legal clearance.
- [ ] Review upstream security advisories, issue activity and release practices before critical dependency updates.
- [ ] Run the complete PDF operation matrix, external-reader suite, password/permission tests and bundle-size checks for any candidate engine upgrade.
- [ ] Run a compatibility spike for `@cantoo/pdf-lib`; do not treat it as a drop-in replacement.
- [ ] Obtain independent security and licensing review for encryption/decryption and bundled WebAssembly before final release sign-off.

## 4. Required verification

- [x] Run `npm ci` using the Node version pinned in `.nvmrc` and confirm `npm run license:check` reports all 164 locked package records.
- [x] Run the full `npm run verify` pipeline against the exact release candidate through CI: dependency audit, static verification, unit tests and all configured browser projects passed on the PR head; post-merge CI also passed on `094d2f76`.
- [x] Confirm formatting, Svelte/type checks, unit tests, dependency audit, root build, Pages base-path build and all configured browser projects pass. Post-merge CI #47844844963 passed quality and browser jobs; PR formatting check passed.
- [x] Review browser diagnostics: all 149 configured Playwright tests passed on the post-merge run; no failed test was reported.
- [x] Read-only production smoke check after deployment: homepage, `/advanced`, `/protect-pdf` and `/unlock-pdf` rendered expected headings; 219 observed responses returned HTTP 200, with zero failed-request events and zero uncaught runtime exceptions. See [the runtime audit](verification/phase-6-runtime-audit.md). No files or passwords were submitted.
- [x] Confirm the production GitHub Pages deployment corresponds to exact release commit `094d2f76974d3e285d8e1ae22eca88ae4d99d50d`; deployment run #47844844540 passed build and deployment.
- [x] Run the first operation-level deployed smoke pass: English OCR, compression, AES-256 protection and AES-256 unlock passed 4/4 on the live GitHub Pages site in [workflow #51518506283](https://github.com/leenusdarnal/pdf-utils/actions/runs/51518506283) after merge commit `06c5a9d2cc110287211274092efd6f1cecc3d89a`.
- [x] Complete the deployed smoke suite for **16 workflows**. Production smoke [#51598721172](https://github.com/leenusdarnal/pdf-utils/actions/runs/51598721172) passed 16/16 in 26.6 seconds on main commit `410350093b28972eb60b20932dde4d9e7f5e42fd`: English OCR, compression, AES-256 protect/unlock, page organization, split, image-to-PDF, PDF-to-images ZIP, merge/order, Compare, controlled Repair, annotation export, viewer navigation/search/zoom, embedded-image extraction, N-up and watermark/page numbers. PR [#244](https://github.com/leenusdarnal/pdf-utils/pull/244) adds the three specialty flows; PR [#245](https://github.com/leenusdarnal/pdf-utils/pull/245) fixes the grep quoting so the complete test set runs as one command. Output checks use pdf-lib/PDF.js/Poppler as applicable. Monitored local workflows assert no cross-origin HTTP(S) requests and retain only method/origin.
- [ ] Confirm exports reopen and source files remain unchanged across the full supported operation matrix; the 16-flow smoke verifies its selected outputs, not every advanced option or PDF structure.
- [ ] Confirm exports reopen and source files remain unchanged.

## 5. Phase 5 manual release gates

These checks remain required. Do not mark them passed based on Playwright, axe-core or viewport emulation.

- [ ] Desktop Chrome/Chromium keyboard-only walkthrough.
- [ ] Desktop Firefox manual workflow and keyboard checks.
- [ ] macOS Safari and VoiceOver.
- [ ] Record OS, browser and assistive-technology versions, date, tester, fixture, outcomes and issue links in `docs/verification/browser-compatibility-matrix.md`.
- [ ] Fix findings or document an explicit, reviewed acceptance with rationale.

**Deferred — not current blockers:** physical iOS Safari/VoiceOver/file-picker/touch/orientation validation, physical Android Chrome/TalkBack/file-picker/touch/orientation validation, and physical printer acceptance are deferred to later QA/release validation as explicitly requested. Keep them tracked, but do not block current implementation or Phase 10 completion on them.

Where a platform/device is genuinely unavailable, retain the item as outstanding and state that limitation in release notes. Do not imply comprehensive compatibility.

## 6. Release decision

Release sign-off is permitted only when:

1. Sections 1–4 are complete with evidence.
2. Phase 5 exit criteria are satisfied, or every unavailable manual platform is explicitly retained as a release limitation and accepted by the project owner.
3. No unresolved critical/high security or data-loss issue remains.
4. The exact release commit has green CI and a successful production deployment.
5. The release notes describe known limitations, unsupported features and any material compatibility gaps.

**Current decision: NOT READY FOR FINAL SIGN-OFF.** Phase 6 source-audit implementation is merged and deployed at `094d2f76974d3e285d8e1ae22eca88ae4d99d50d`; post-merge CI and GitHub Pages deployment passed. Upstream licence/legal clearance, independent security/cryptographic verification of qpdf 12.4.4, wrapper publisher provenance, broader independent-reader verification and Phase 5 manual keyboard, screen-reader, actual Firefox/Safari checks remain open. English real-scan OCR quality and naturally damaged-PDF repair acceptance also remain evidence gates. Physical Android/iOS and printer testing are deferred and are not current blockers. This checklist is a preparation tracker, not a declaration that the product is release-ready.

## Phase 10/11 follow-up — 17 December 2026

- [x] Add Poppler verification for page-organizer output order, rotation, duplication and deletion.
- [x] Reopen crop, resize, metadata and filled/flattened-form exports with Poppler and MuPDF in the Chromium CI job.
- [x] Check AES encryption and requested permission flags with Poppler; reopen unlocked output independently.
- [x] Enforce exact critical direct dependency pins and SHA-512 lockfile integrity anchors in static CI.
- [x] Keep production audit at moderate severity and the scheduled/manual full dependency audit at low severity.
- [x] Record a separate decision to defer secure redaction and prohibit overlay-only redaction claims.
- [ ] Verify publisher provenance/attestations for the `pdfstudio` wrapper package itself. The qpdf 12.4.4 WASM engine is now source-built and hash-pinned on `main` by PR [#248](https://github.com/leenusdarnal/pdf-utils/pull/248); it is no longer sourced from the wrapper's prebuilt qpdf 12.3.2 binary.
- [ ] Complete upstream and bundled-component licence review, independent security/cryptographic review and legal clearance.
- [ ] Complete remaining Phase 10 broader-corpus, OCR accuracy, mixed-grid, large-batch and independent-reader manual acceptance items (see [Phase 10 interoperability report](verification/phase-10-interoperability.md)).

## Phase 10 follow-up — custom N-up and OCR calibration

- [x] Add a mixed-size, rotated, cropped six-page custom 2×3 N-up export regression with cell-placement assertions and Poppler rasterization.
- [x] Add word/character error-rate thresholds for the generated synthetic OCR fixture.
- [x] Add an authentic 28-page CC-BY-4.0 Compare PDFs browser regression with one controlled visible text change; assert 1 changed/27 unchanged pages, visible changed-text excerpt and source-byte immutability (PR [#161](https://github.com/leenusdarnal/pdf-utils/pull/161), merged as `42c6b35e82d1b577d2882594da9117d7fe3736f6`; exact-head formatting, quality and browser CI passed).
- [ ] Measure OCR accuracy against ground-truth text on independently sourced real scanned documents.
- [ ] Validate additional custom-grid layouts and print-device rendering.

## Phase 10 follow-up — authentic comparison change detection (18 December 2026)

- [x] Verify a controlled visible text modification in the authentic 28-page CC-BY-4.0 fixture through the actual Compare PDFs browser workflow; confirm one changed page, 27 unchanged pages, changed excerpt visibility and source fixture immutability (PR #161).
- [ ] Expand meaningful-change detection to diverse authentic and scanned documents; the single controlled text-change case is not broad corpus acceptance.
- [ ] Independently verify post-merge main CI and GitHub Pages deployment for merge commit `42c6b35e82d1b577d2882594da9117d7fe3736f6`.

## Phase 10 follow-up — scanned visual-change comparison (18 December 2026)

- [x] Add a controlled visual-only change regression on the external CC0 three-page image-only scan; verify no text layer in either source or modified file, exactly one changed/two unchanged pages, and non-zero pixel difference (PR [#163](https://github.com/leenusdarnal/pdf-utils/pull/163), merged as `1cc85111b40b06c267ddcaae2280d483261e34c9`; exact-head formatting [#50240429327](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240429327) and CI [#50240429290](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240429290) passed).
- [x] Verify PR #162 post-merge main CI [#50240245257](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240245257) and Pages deployment [#50240245194](https://github.com/leenusdarnal/pdf-utils/actions/runs/50240245194); both passed.
- [ ] Verify PR #163 post-merge main CI [#50241304230](https://github.com/leenusdarnal/pdf-utils/actions/runs/50241304230) and Pages deployment [#50241304283](https://github.com/leenusdarnal/pdf-utils/actions/runs/50241304283); queued at the time of this update.
- [ ] Expand meaningful-change detection to diverse authentic/scanned documents and subtle visual changes; this single controlled scan modification is not broad-corpus acceptance.
- [ ] Complete representative English real-scan OCR ground-truth and worst-page acceptance; additional OCR languages are out of product scope. Continue the separately tracked repair, custom-grid and batch-memory work.

## Phase 10 verification update — 18 December 2026

- [x] Verify PR #163 post-merge main CI #50241304230 and Pages deployment #50241304283; both passed.
- [x] Verify PR #164 exact-head formatting #50241698138 and CI #50241698111; both passed. PR #164 merged as ba21abd0439128fa49d470e6c80995656206ff07.
- [ ] Run and pass the final-head external CC0 image-only scan repair regression added in the Phase 10 close-out PR.
- [ ] Complete representative English real-scan OCR ground-truth and worst-page quality acceptance; multilingual model validation is out of product scope.
- [ ] Validate repair on representative deliberately damaged PDFs and broaden comparison/subtle-change fixtures.
- [ ] Measure sustained mixed-document batch memory and cleanup behavior.
- [ ] Record dated manual independent-reader, print-device and physical-device acceptance.

## Phase 10 batch lifecycle follow-up — 18 December 2026

- [ ] Verify PR #167 exact-head formatting and CI for the 40-file batch cleanup regression.
- [ ] Confirm generated output object URLs are revoked when the user clears the batch.
- [ ] Complete a separate quantitative heap/RSS and sustained repeated-batch memory profile; explicit cleanup tests alone do not satisfy this gate.

## Phase 10 repeated batch heap profile — 18 December 2026

- [x] Preserve the repeated 10-file × 3-round Chromium heap regression on a branch based on current `main`; original exact-head formatting and CI passed, including all 164 browser tests.
- [x] Record measured V8 heap: 4,414,480-byte baseline; post-cleanup values 6,267,720 / 6,534,192 / 6,817,400 bytes; final retained growth 2,402,920 bytes (about 2.29 MiB), below the 24 MiB threshold.
- [ ] Verify formatting and all CI jobs on the rebased follow-up PR before merge.
- [ ] Keep browser-process RSS, GPU memory, peak transient memory, large real-world PDFs and physical-device profiling as separate acceptance items.

## Phase 10 OCR text-layer interoperability update — 18 December 2026

- [x] Fix the pinned BHL page-19 searchable-PDF extraction-order regression by emitting one
      invisible text object per recognized OCR line (PR
      [#182](https://github.com/leenusdarnal/pdf-utils/pull/182), merged as
      `88c7d582e4ff54d2c65e3be478f5844de706fb0e`).
- [x] Verify independent Poppler default extraction against expert ground truth: normalized
      WER 4.57% (gate ≤10%), normalized CER 2.40% (gate ≤5%), diplomatic WER 6.42%, and
      diplomatic CER 3.10%.
- [x] Verify exact-head formatting and CI; all 168 browser tests passed across Chromium,
      Firefox and WebKit.
- [ ] Expand expert-transcribed real-scan coverage. The six-page baseline benchmark still
      has worst-page normalized WER 17.57% and CER 9.22%; no broad OCR quality certification
      is claimed.
- [ ] Validate English OCR and text-layer support on representative scans; additional languages are out of product scope. (Historical checklist entries below are superseded.)
- [x] Keep the shipped OCR language scope English-only; historical multilingual experiments do not create a product support commitment.
- [ ] Complete manual independent-reader, physical-device, accessibility and release
      sign-off gates; automated browser checks do not replace them.

## Current mainline verification reconciliation — 23 December 2026

- **Current mainline baseline at this update:** `63b8ae4c9366da57ccc8fc153ec93834be9b9e88` (PR #217). The CI run [51248486334](https://github.com/leenusdarnal/pdf-utils/actions/runs/51248486334) passed quality, change detection and browser regression; Pages deployment [51248486407](https://github.com/leenusdarnal/pdf-utils/actions/runs/51248486407) passed build and deployment.
- CI performance cleanup is merged as PR #216. Dependency and Playwright caching, path-filtered browser regression for PRs, separate Phase 10 research workflows and check-only formatting are in use. A follow-up [PR #220](https://github.com/leenusdarnal/pdf-utils/pull/220) updates cache/artifact actions to Node 24-compatible release tags; it must pass its exact-head browser check before merge.
- Automated batch/process-memory measurement is recorded in [phase-10-manual-acceptance.md](verification/phase-10-manual-acceptance.md). It covers repeated mixed batches and scan/text Compare/Repair cancellation/repeat with worker termination and RSS/PSS/private-memory/heap checkpoints. The measured post-idle native process-memory increase remains an investigation item; no leak-free or device-budget claim is made.
- The 16-page English three-engine benchmark has an earlier completed baseline (19 December) and a 23 December two-engine reproduction report. The latest three-engine reproducibility run is tracked by [PR #218](https://github.com/leenusdarnal/pdf-utils/pull/218); no OCR engine has been release-certified and Tesseract remains the production default.

**Release remains blocked** by human desktop-reader acceptance, keyboard-only and screen-reader sign-off, actual Firefox/Safari checks, independently reviewed OCR worst pages and held-out evidence, naturally damaged real-world repair acceptance, provenance/cryptographic/legal review, production network-capture/privacy review, and operation-level release-candidate smoke tests. Physical Android/iOS and printer validation remain deferred to later QA/release validation as separately agreed. No release candidate or final release decision is asserted by this update.

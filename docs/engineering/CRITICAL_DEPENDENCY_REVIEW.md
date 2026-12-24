# Critical dependency review

**Review date:** 8 December 2026  
**Scope:** Critical PDF-processing and cryptographic dependencies pinned in `package.json` and `package-lock.json`.  
**Status:** Preliminary maintenance and provenance review; not a security audit or legal clearance.

## Executive assessment

The application currently pins `pdf-lib@1.17.1` for most PDF structure editing and `pdfstudio@0.4.0` for qpdf-backed encryption/decryption. Both are currently present in the committed dependency graph. The standard npm production audit passed with zero reported vulnerabilities in the latest Phase 9 quality job, but this does not establish that the packages are actively maintained, safe against all malformed PDFs, or legally cleared for every distribution model.

Do not replace or upgrade either dependency solely because a package is old or a fork appears more active. Use the compatibility gates below before changing the lockfile.

## Package findings

### `pdf-lib@1.17.1`

- The project pins `1.17.1`; npm currently still lists `1.17.1` as the latest release and says it was published about five years ago.
- The npm package is MIT-licensed and has a very large downstream user base (tens of millions of weekly downloads shown by npm's package page).
- The long period without a new npm release is a maintenance and issue-response risk, not proof of a known exploitable vulnerability.

The repository's production dependency audit on the review branch also reported zero known vulnerabilities at the time of CI run [#47917630225](https://github.com/leenusdarnal/pdf-utils/actions/runs/47917630225). That run stopped later at the repository-wide Prettier check, so it is evidence only for the completed audit step, not a passing full build.

- This dependency underpins multiple editing/export paths. A broad replacement would affect page manipulation, image/text embedding, metadata, forms and many regression fixtures.

Sources: [npm package and release history](https://www.npmjs.com/package/pdf-lib?activeTab=versions), [upstream repository](https://github.com/Hopding/pdf-lib).

**Disposition:** Keep pinned for now. Continue the production and scheduled full dependency audits. Track upstream security advisories and issue responses. Do not claim active release cadence.

### `pdfstudio@0.4.0`

- The project uses this package as a typed browser wrapper around qpdf compiled to WebAssembly for Protect/Unlock PDF.
- The published package page describes qpdf 12.3.2, Apache-2.0 licensing for the wrapper/qpdf, and separate third-party notices for bundled zlib and libjpeg components.
- The public repository snapshot is small (six commits, 99 stars and seven forks on the retrieved repository page). This is a limited ecosystem/maintenance signal; it is not a code-quality judgement.
- A small wrapper can still be suitable when its critical behavior is the established qpdf engine, but the package boundary, WebAssembly binary and glue code need reproducible provenance and integrity checks.

Sources: [pdfstudio package and release information](https://www.jsdelivr.com/package/npm/pdfstudio), [upstream pdfstudio repository](https://github.com/fayazara/pdfstudio), [qpdf project](https://github.com/qpdf/qpdf).

**Disposition:** Keep the exact pin while the security and provenance review is completed. Record the upstream qpdf version, package tarball integrity, licence texts for all bundled components and the relationship between the published WASM/glue and documented build inputs. Prefer a reproducible source build or verified checksums for future upgrades.

### Candidate: `@cantoo/pdf-lib`

- npm describes `@cantoo/pdf-lib` as a more actively maintained fork of Hopding/pdf-lib with additional parsing, incremental-update, SVG, XFA and attachment functionality.
- The current npm page lists version `2.11.1`. Version history and an independent changelog aggregator report multiple API/behavior changes across recent releases (including 14 breaking changes in 2.11.0).
- Its own package description says it maintains the original API/docs but does not guarantee support for every issue outside its roadmap. This should not be treated as a drop-in replacement without evidence.

Sources: [official npm package page](https://www.npmjs.com/package/@cantoo/pdf-lib), [version change summary](https://since.dev/packages/npm/%40cantoo/pdf-lib).

**Disposition:** Candidate for a separate compatibility spike only. Do not switch dependencies in this hardening PR.


## Security update — qpdf WASM version in pdfstudio (24 December 2026)

**Release blocker identified:** the application pins `pdfstudio@0.4.0`, whose upstream package metadata
and source build script identify the embedded engine as **qpdf 12.3.2**. The upstream
[`scripts/build-wasm.sh`](https://github.com/fayazara/pdfstudio/blob/main/scripts/build-wasm.sh)
hardcodes `QPDF_VERSION="12.3.2"` and compiles that source into `src/wasm/qpdf.js` and
`qpdf.wasm`. The wrapper API version alone therefore does not describe the actual parser/security
version.

The official [qpdf 12.4.4 release notes](https://qpdf.readthedocs.io/en/latest/release-notes.html)
and [signed release](https://github.com/qpdf/qpdf/releases/tag/v12.4.4) identify multiple security
fixes in 12.4.3/12.4.4, including crafted-PDF use-after-free and stack-overflow cases, malformed
object-stream handling, excessive CPU/memory use in linearization and name/number trees, and an
empty-RC4-key crash. Some issues were introduced in qpdf 12.3.0. The 12.4.4 release was published
20 December 2026.

The current WASM binary is therefore a pre-fix qpdf build and must be treated as potentially affected
until the exact vulnerable code paths are assessed. This matters because Protect/Unlock accepts
user-supplied PDFs and qpdf parses those inputs in the browser. Do not claim the Protect/Unlock path
is fully security-cleared on the basis of AES-256 interoperability tests or `npm audit`.

### Required remediation

- [ ] Build qpdf **12.4.4 or later** to WebAssembly from the official signed source release. Pin the
  exact source digest and Emscripten SDK/compiler version.
- [ ] Preserve the existing small `pdfstudio` TypeScript wrapper API where possible, but replace the
  qpdf JS glue and WASM as a matched build pair; do not pair new WASM with old generated glue.
- [ ] Include qpdf, zlib, libjpeg and Emscripten-port notices for the exact built artifacts and
  distribution model.
- [ ] Record source, toolchain, build flags, artifact SHA-256 hashes and the build workflow.
- [ ] Run the full Protect/Unlock suite, wrong-password/permissions tests, malformed-PDF safety tests,
  independent Poppler reopening and browser cancellation/cleanup checks against the new binary.
- [ ] Verify the resulting WASM is actually the version reported by the binary/build metadata; do
  not infer it from the wrapper package version.
- [ ] Obtain independent security review before final release sign-off.

**Disposition:** do not silently upgrade or hand-edit the binary. The current qpdf 12.3.2 WASM
remains a release blocker until a source-built, hash-pinned qpdf 12.4.4+ pair passes the compatibility
and security gates above. Keep the production wrapper pinned until the replacement is verified.

## Lockfile integrity anchors

The committed npm v3 lockfile pins exact registry tarballs and SHA-512 integrity values for the critical dependencies:

| Package     | Locked version | Registry tarball                                                                  | Lockfile integrity                                                                                |
| ----------- | -------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `pdf-lib`   | `1.17.1`       | [pdf-lib-1.17.1.tgz](https://registry.npmjs.org/pdf-lib/-/pdf-lib-1.17.1.tgz)     | `sha512-V/mpyJAoTsN4cnP31vc0wfNA1+p20evqqnap0KLoRUN0Yk/p3wN52DOEsL4oBFcLdb76hlpKPtzJIgo67j/XLw==` |
| `pdfstudio` | `0.4.0`        | [pdfstudio-0.4.0.tgz](https://registry.npmjs.org/pdfstudio/-/pdfstudio-0.4.0.tgz) | `sha512-yFHlp/VHxKmrYxYA45ACkh24c4mCBa/Al3EmajnlBnN9FzfynZz63sR2do2kBH34XoTAQSXy+ywijAcq0DUcSQ==` |

These are the integrity fields recorded in the repository's `package-lock.json` (`lockfileVersion: 3`). `npm ci` checks the downloaded tarballs against the lockfile integrity values. This anchors the exact npm package bytes expected by the lockfile; it does not independently establish who built the package, whether its embedded qpdf WebAssembly matches a source build, or whether the published release has a verifiable provenance attestation.

## Required follow-up checks

- [x] Record lockfile-resolved package tarball URLs and SHA-512 integrity hashes for both critical packages; a complete transitive dependency graph and provenance attestation review remains pending.
- [ ] Verify package publisher/provenance attestations where available; document when they are absent or not verifiable.
- [ ] Compare the published `pdfstudio@0.4.0` WASM/glue artifacts against source build outputs or independently verified release checksums.
- [ ] Review all embedded qpdf, zlib and libjpeg license/notice files against the delivered artifacts and distribution model.
- [ ] Review upstream security advisories, issue activity and release practices before every critical version update.
- [ ] Run the complete PDF operation matrix, external-reader suite, password/permission tests and browser bundle-size checks for any candidate upgrade.
- [ ] For `@cantoo/pdf-lib`, build a compatibility branch with adapter-level tests before considering migration; compare parsing, form preservation, object streams, rendering, annotations, encryption interoperability and output sizes.
- [ ] Obtain independent security and licensing review for encryption/decryption and bundled WebAssembly before final release sign-off.

## Audit boundaries

The successful `npm audit --omit=dev --audit-level=moderate` run reports known advisories in the audited npm graph at that point in time. It does not inspect runtime behavior, malicious package provenance, PDF parser correctness, qpdf cryptographic implementation, WASM binary reproducibility, upstream licence compliance or every transitive native/WASM component. These checks require their own evidence and reviewer.

**Release status:** This report records a preliminary review and a conservative dependency decision. The provenance, independent security, legal and cross-reader follow-up items remain open.

## CI enforcement increment — 17 December 2026

The repository now runs `npm run security:lockfile` inside `npm run verify:static`. The check requires critical direct packages (`pdf-lib`, `pdfstudio`, PDF.js, Tesseract.js, its core, HarfBuzz and the English model data) to have exact semantic-version pins in `package.json`, matching root and package entries in the npm v3 lockfile, HTTPS npm registry tarball URLs and SHA-512 integrity fields. A clean `npm ci` remains the authoritative reproducibility check for the full dependency graph.

The automated audit policy remains split:

- Pull-request and main CI: `npm audit --omit=dev --audit-level=moderate`; production dependency vulnerabilities at moderate or higher fail the quality gate.
- Weekly scheduled/manual full audit: `npm audit --audit-level=low`, including development dependencies, so lower-severity advisories are visible in maintenance CI rather than silently ignored.

This strengthens automation for exact pins and lockfile consistency. It is **not** publisher identity/provenance verification, maintainer trust assessment, source-to-WASM reproducibility, cryptographic audit or legal review. The `pdfstudio` qpdf WASM/glue comparison, publisher attestation availability, upstream issue/advisory review, complete bundled notices review and independent external review remain open.

## Automated assurance reconciliation — 23 December 2026

The following automated controls are now present on `main` and have passed in the current verified main CI baseline:

- `npm audit --omit=dev --audit-level=moderate` remains a required core quality job. The weekly/manual full audit still runs `npm audit --audit-level=low` across production and development dependencies.
- `npm run security:lockfile` checks exact direct critical package pins, matching npm v3 lockfile entries, HTTPS registry tarball URLs and SHA-512 integrity metadata. Clean `npm ci` is used for cache misses and the scheduled full audit.
- `npm run license:check` validates that lockfile package licence metadata is present; `THIRD_PARTY_NOTICES.md` inventories the 164 package records and bundled Noto font notice. This remains metadata inventory, not legal clearance.
- `npm run privacy:check` provides a source-level regression guard for unreviewed runtime network, logging and storage APIs. The Phase 6 runtime audit records the reviewed worker/object-URL/password/local-storage/IndexedDB boundaries.
- Protect/Unlock browser tests exercise AES-256 creation, selected permission flags, separate user/owner passwords, wrong-password rejection, password-state clearing, legacy RC4 unlock, Poppler `pdfinfo`/`pdftotext` interoperability and source-copy behavior.
- Secure redaction remains explicitly deferred by [REDACTION_SECURITY_DECISION.md](REDACTION_SECURITY_DECISION.md). It is not exposed or represented as available.

These controls complete the **automated audit-policy/lockfile gate**, **automated Protect/Unlock interoperability gate**, and **source-level file-handling/runtime-boundary review**. They do not complete publisher attestation, maintainer/provenance review, qpdf WASM source reproducibility, a cryptographic implementation audit, browser network capture, independent penetration testing or legal review. The unresolved items above remain mandatory before a release security sign-off.

## npm registry signature verification — 23 December 2026

The weekly/manual `Full dependency audit` workflow now runs `npm audit signatures`
immediately after the clean lockfile install and full low-severity vulnerability
audit. This verifies registry signatures for the installed package graph and
provenance attestations where publishers provide them. It is distinct from
`npm audit`: registry signatures establish that the installed tarball matches
the registry-published artifact, while provenance attestations can additionally
link the artifact to a source repository, build workflow and publishing identity.
Absence of a provenance attestation is not, on its own, proof of tampering; it
remains a provenance review gap for the affected release.

The exact-head full audit in workflow run
[51261922619](https://github.com/leenusdarnal/pdf-utils/actions/runs/51261922619)
passed: `npm audit --audit-level=low` found zero vulnerabilities, and
`npm audit signatures` verified registry signatures for all 121 installed
packages and verified provenance attestations for 60 of those packages. The
remaining 61 packages have no verified provenance attestation in this run; they
are not therefore unsigned or tampered, but their publisher/build provenance
still needs individual review if they are critical to the application. The
workflow is triggered on changes to the audit workflow, package manifest,
lockfile and critical-dependency audit script, as well as weekly and manual runs.

See [npm's verification instructions](https://docs.npmjs.com/viewing-package-provenance/#verifying-provenance-attestations)
and
[provenance limitations](https://docs.npmjs.com/generating-provenance-statements/#provenance-limitations).
These checks do not replace checking `pdfstudio`'s embedded qpdf WASM/glue
against a reproducible source build, maintainer review, independent crypto
assessment or legal review.

## pdfstudio 0.4.0 upstream source and provenance findings — 23 December 2026

The upstream repository and the exact `v0.4.0` tag were inspected at
`fayazara/pdfstudio`:

- The npm registry version metadata identifies publisher `fayazahmed`, the upstream
  Git repository, and `gitHead=c5c1f2d9f378199d1e2d333dbe4ca20e9ff737ad`.
  The registry publishes a signed integrity statement for the package tarball:
  SHA-512
  `yFHlp/VHxKmrYxYA45ACkh24c4mCBa/Al3EmajnlBnN9FzfynZz63sR2do2kBH34XoTAQSXy+ywijAcq0DUcSQ==`,
  matching this repository's lockfile. This is the registry artifact signature,
  not a source-build provenance attestation.
- The Git tag object is
  `8839e020e361354e4305990ef7cb8dab2d6fd2db`, pointing to commit
  `c5c1f2d9f378199d1e2d333dbe4ca20e9ff737ad`. GitHub reports the tag and commit
  as **unsigned**. The package's registry version metadata exposes no
  `dist.attestations` field. Treat the source-to-package publisher/build
  provenance as unverified; do not infer tampering from the absence of an
  attestation.
- The tagged source includes `src/wasm/qpdf.wasm` and generated
  `src/wasm/qpdf.js`, plus `scripts/build-wasm.sh`. The script selects qpdf
  12.3.2, but when sources are absent it downloads the GitHub release archive
  by version URL and extracts it without a pinned SHA-256/SHA-512 check. It
  requires Emscripten but does not pin an Emscripten SDK/compiler version.
  zlib and libjpeg are fetched through Emscripten ports. The qpdf upstream GitHub release API for `v12.3.2` currently reports
  `qpdf-12.3.2.tar.gz` SHA-256
  `6cba2f9f2cd887d905faeb99e0e51a307b217920d1bbf3e9cfbb2e8178a2deda`
  (19,640,678 bytes) and publishes a detached `.tar.gz.asc` signature asset.
  The pdfstudio build script does not verify either asset. The reported digest
  is a useful pin for a future independent build, but this review has not
  independently downloaded or signature-verified the archive.
  The build script is useful source evidence, but it is not a reproducible
  build attestation.
- The upstream tree contains an Apache-2.0 `LICENSE` and README references
  qpdf, zlib and IJG/libjpeg licensing. The tagged source tree does not contain
  separate zlib or IJG/libjpeg notice/license files. Their exact versions,
  notice texts and applicability to the distributed WASM artifact have not
  been established here.

**Disposition:** Keep `pdfstudio@0.4.0` pinned for now; do not treat the npm
registry signature as proof that the embedded WASM is reproducible or that its
third-party notices are complete. Before release sign-off, request from the
maintainer a reproducible build recipe with pinned qpdf source digest and
Emscripten SDK version, a signed/attested release or equivalent independently
verified provenance, the exact zlib/libjpeg versions and notice files, and
source-to-WASM comparison evidence. Independently build the WASM in a controlled
environment and compare the resulting binary/glue; record toolchain versions,
source hashes and binary hashes. If the maintainer cannot provide adequate
evidence, evaluate replacing the wrapper with a locally reproducible qpdf WASM
build, but only after the existing Protect/Unlock interoperability and
cryptographic tests pass.

References:

- [pdfstudio v0.4.0 source tag](https://github.com/fayazara/pdfstudio/tree/v0.4.0)
- [tag status](https://github.com/fayazara/pdfstudio/commit/c5c1f2d9f378199d1e2d333dbe4ca20e9ff737ad)
- [build script](https://github.com/fayazara/pdfstudio/tree/v0.4.0)
- [npm pdfstudio@0.4.0 metadata and registry signature](https://registry.npmjs.org/pdfstudio/0.4.0)

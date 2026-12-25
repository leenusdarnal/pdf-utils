# qpdf WASM security review

**Review date:** 25 December 2026  
**Status:** qpdf 12.4.4 replacement integrated and deployed on main. Independent security/cryptographic review, wrapper provenance review and legal sign-off remain open; the product is not yet release-ready.

## Original finding

- PDF Utils uses `pdfstudio@0.4.0` as the typed browser wrapper for Protect/Unlock.
- The upstream package's build script pinned **qpdf 12.3.2**:
  [pdfstudio build script](https://github.com/fayazara/pdfstudio/blob/main/scripts/build-wasm.sh).
- qpdf 12.4.4 was released on 20 December 2026:
  [official release notes](https://qpdf.readthedocs.io/en/latest/release-notes.html).
- qpdf 12.4.4 includes multiple fixes for crafted PDF inputs, including memory-safety,
  stack-overflow, malformed-object and resource-exhaustion cases.

The previous 12.3.2 WASM was treated as potentially affected because Protect/Unlock parses
user-supplied PDFs in the browser. AES-256 interoperability tests and npm dependency audits
alone do not clear that parser risk.

## Source-built replacement integrated

PR [#248](https://github.com/leenusdarnal/pdf-utils/pull/248) built and integrated a qpdf
12.4.4 JavaScript/WASM pair without changing the existing `pdfstudio` API or adding a
production npm dependency. The replacement is stored in
`vendor/qpdf-wasm/12.4.4/`.

| Build input/output      | Verified value                                                            |
| ----------------------- | ------------------------------------------------------------------------- |
| qpdf version            | 12.4.4                                                                    |
| qpdf source commit      | `007cd91a12f33407b403da68f8610afaf9eefca5`                                |
| Source commit signature | GitHub verified                                                           |
| Source archive SHA-256  | `bbd6ac6ebb7be40e1a2c608f7b57f30ef5fb170fd575bae0b1ee7a81f6e19c7f`        |
| Emscripten image        | `emscripten/emsdk:4.0.15`                                                 |
| Emscripten image digest | `sha256:27bc6267cb285223b8aebb7627bfebae7cb3ad2aaa0d5923b8aa5321793033e8` |
| Emscripten compiler     | 4.0.15                                                                    |
| zlib port               | 1.3.1; SHA-512 pinned                                                     |
| IJG libjpeg port        | 9f; SHA-512 pinned                                                        |
| qpdf.js SHA-256         | `1b95a4767f51c67cb9ddddb4f860d621ed6479b71896cdbd6160d9fd4172cde2`        |
| qpdf.wasm SHA-256       | `17a129b000ef4d27d29f71964e32e61c9a0875e051e1e0630f87b07dffec547e`        |

The build workflow validates the GitHub-verified qpdf commit, pins the Emscripten container,
verifies the zlib and IJG source archives with SHA-512, builds qpdf JS/WASM as one pair,
checks the generated WASM reports qpdf 12.4.4, records provenance and output hashes, and
ships the full qpdf, Emscripten, zlib and IJG notices. Repeated exact builds produced the
same JS/WASM hashes.

The `scripts/copy-qpdf-wasm.mjs` integration step verifies the vendor manifest and binary
version before copying the pair into the existing wrapper package. Both `predev` and
`prebuild` invoke it. A missing or modified vendor artifact fails closed rather than
silently falling back to the old qpdf binary.

## Automated validation

- Source build and artifact upload passed in qpdf workflow
  [#51745277459](https://github.com/leenusdarnal/pdf-utils/actions/runs/51745277459).
- Dedicated Protect/Unlock browser suite: **11/11 passed**, including AES-256 creation,
  password removal, distinct owner-password behavior, permission checks, wrong-password
  refusal, legacy RC4 unlock and independent Poppler reopening.
- PR CI [#51745277490](https://github.com/leenusdarnal/pdf-utils/actions/runs/51745277490)
  passed quality and the Chromium regression suite (140 passed; one accessibility check
  required a retry due to a lazy-tool loading wait).
- Main commit `cb408f3a8d215d321c17aaa0d4e7240035c05669` passed CI
  [#51746093059](https://github.com/leenusdarnal/pdf-utils/actions/runs/51746093059),
  GitHub Pages deployment
  [#51746093073](https://github.com/leenusdarnal/pdf-utils/actions/runs/51746093073),
  and production smoke
  [#51746225954](https://github.com/leenusdarnal/pdf-utils/actions/runs/51746225954).
  The deployed 16-workflow production smoke passed **16/16**.

These are reproducible build and compatibility results. They are not a penetration test,
fuzzing campaign or independent cryptographic assessment.

## Remaining release gates

- [x] Build qpdf 12.4.4 from the GitHub-verified source commit.
- [x] Pin the Emscripten toolchain and zlib/IJG source archive digests.
- [x] Generate and verify the matched qpdf JS/WASM pair and record SHA-256 hashes.
- [x] Preserve qpdf, Emscripten, zlib and IJG component notices.
- [x] Integrate the pair into development and production builds with fail-closed checks.
- [x] Run Protect/Unlock and independent-reader compatibility regressions.
- [x] Verify main CI, GitHub Pages deployment and 16-flow production smoke on the merge commit.
- [ ] Obtain independent security/cryptographic review of qpdf parsing and encryption,
      including malformed-input/resource-exhaustion behavior.
- [ ] Verify publisher provenance/attestation for the separate `pdfstudio` wrapper and
      review its remaining TypeScript/API boundary.
- [ ] Complete legal review of qpdf, Emscripten, zlib and IJG licence obligations for the
      intended distribution model.
- [ ] Record release-owner acceptance and rollback plan.

## Decision

The known qpdf 12.3.2 binary has been replaced on main with the source-built, hash-verified
qpdf 12.4.4 pair. That closes the version-specific remediation and compatibility-build gates.
It does **not** certify the PDF parser or cryptographic implementation as secure, nor does
it provide legal clearance. Keep final release sign-off blocked until the remaining independent
security, provenance and legal reviews are completed.

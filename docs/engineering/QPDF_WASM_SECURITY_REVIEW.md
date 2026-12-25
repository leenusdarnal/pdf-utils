# qpdf WASM security review

**Review date:** 25 December 2026  
**Status:** Source-built qpdf 12.4.4 replacement validated in PR #248; independent security and legal sign-off remains open. Until PR #248 is merged and the mainline checks pass, `main` still carries the old qpdf 12.3.2 binary.

## Original finding

- PDF Utils pins `pdfstudio@0.4.0` as its typed wrapper for Protect/Unlock.
- The upstream build script pins **qpdf 12.3.2**:
  [pdfstudio build script](https://github.com/fayazara/pdfstudio/blob/main/scripts/build-wasm.sh).
- qpdf 12.4.4 was released on 20 December 2026:
  [official release notes](https://qpdf.readthedocs.io/en/latest/release-notes.html).
- qpdf 12.4.4 includes multiple fixes for crafted PDF inputs, including memory-safety,
  stack-overflow, malformed-object and resource-exhaustion cases.

The previous qpdf 12.3.2 WASM must be treated as potentially affected. Protect/Unlock parses
user-supplied PDFs in the browser. AES-256 interoperability tests and npm dependency audits
alone do not clear the parser risk.

## Reproducible replacement build — PR #248

PR [#248](https://github.com/leenusdarnal/pdf-utils/pull/248) adds a build and integration
pipeline without changing the `pdfstudio` wrapper API or adding a production npm dependency.

| Item | Verified value |
| --- | --- |
| qpdf release | 12.4.4 |
| Source commit | `007cd91a12f33407b403da68f8610afaf9eefca5` |
| Source commit signature | GitHub verified |
| Source archive SHA-256 | `bbd6ac6ebb7be40e1a2c608f7b57f30ef5fb170fd575bae0b1ee7a81f6e19c7f` |
| Emscripten image | `emscripten/emsdk:4.0.15` |
| Emscripten image digest | `sha256:27bc6267cb285223b8aebb7627bfebae7cb3ad2aaa0d5923b8aa5321793033e8` |
| Emscripten compiler | `4.0.15` |
| zlib port | `1.3.1` (SHA-512 pinned) |
| IJG libjpeg port | `9f` (SHA-512 pinned) |
| qpdf.js SHA-256 | `1b95a4767f51c67cb9ddddb4f860d621ed6479b71896cdbd6160d9fd4172cde2` |
| qpdf.wasm SHA-256 | `17a129b000ef4d27d29f71964e32e61c9a0875e051e1e0630f87b07dffec547e` |

The workflow builds qpdf JavaScript glue and WASM together, runs `qpdf --version` against
the generated module, writes build provenance and SHA-256 manifests, and includes the exact
qpdf, Emscripten, zlib and IJG notices. The pair is vendored under
`vendor/qpdf-wasm/12.4.4/`. The install script checks the hashes and runtime version before
copying the pair into the existing `pdfstudio` wrapper package. Development and production
build hooks both use that verifier; a missing or modified vendor artifact fails closed rather
than silently reverting to the old binary.

### Automated validation evidence

- Source build and artifact upload passed in qpdf workflow run
  [#51745277459](https://github.com/leenusdarnal/pdf-utils/actions/runs/51745277459).
- The workflow's Protect/Unlock suite passed **11/11 tests**, including AES-256 create/unlock,
  distinct owner-password behavior, permission checks, wrong-password refusal, legacy RC4
  unlock and independent Poppler reopening.
- The regular CI run [#51745277490](https://github.com/leenusdarnal/pdf-utils/actions/runs/51745277490)
  passed the quality job and full Chromium browser regression on the PR's vendored qpdf branch.
- The full dependency audit and Phase 10 research-validation workflow also passed for the
  branch revision that introduced the vendor assets.

These are compatibility and build-provenance results. They are not a penetration test, fuzzing
campaign or independent cryptographic assessment.

## Remaining release gates

- [x] Build qpdf 12.4.4 from the GitHub-verified source commit with a digest-pinned
  Emscripten toolchain.
- [x] Pin and verify the qpdf source archive, zlib and IJG libjpeg source archives.
- [x] Generate and test the JavaScript glue and WASM as a matched pair.
- [x] Record source, toolchain, build flags and artifact SHA-256 hashes.
- [x] Include qpdf, zlib, IJG and Emscripten component licence notices.
- [x] Run the Protect/Unlock, password, permission and independent-reader compatibility suite.
- [ ] Merge PR #248 and confirm main-branch CI, GitHub Pages deployment and production smoke
  on the exact merge commit.
- [ ] Obtain independent security/cryptographic review of the qpdf WASM parsing and encryption
  boundary, including malformed-input handling.
- [ ] Complete legal review of the bundled qpdf, Emscripten, zlib and IJG notices for the
  distribution model.
- [ ] Record a release-owner acceptance and rollback plan.

## Decision

Do not hand-edit the old WASM or silently bump the wrapper package. PR #248 supplies a
source-built, hash-pinned qpdf 12.4.4 pair and has passed its current automated build and
compatibility gates. The release blocker is resolved only after PR #248 is merged, the mainline
deployment is verified, and independent security and legal reviews have been completed.

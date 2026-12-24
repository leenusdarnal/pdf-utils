# qpdf WASM security review

**Review date:** 24 December 2026  
**Status:** Open release blocker

## Finding

- PDF Utils pins `pdfstudio@0.4.0` for Protect/Unlock.
- The upstream build script pins **qpdf 12.3.2**:
  [pdfstudio build script](https://github.com/fayazara/pdfstudio/blob/main/scripts/build-wasm.sh).
- qpdf 12.4.4 was released on 20 December 2026:
  [official release notes](https://qpdf.readthedocs.io/en/latest/release-notes.html).
- qpdf 12.4.4 includes multiple security fixes for crafted PDF inputs, including
  memory-safety, stack-overflow, malformed-object and resource-exhaustion cases.

## Risk

The shipped WASM is a pre-fix qpdf build and must be treated as potentially
affected until the exact code paths are assessed. Protect/Unlock parses
user-supplied PDFs in the browser. AES-256 interoperability tests and npm
dependency audits do not clear this parser risk.

## Required remediation

- [ ] Build qpdf **12.4.4 or later** from the official signed source release.
- [ ] Pin the source digest and exact Emscripten SDK/compiler version.
- [ ] Generate the qpdf JavaScript glue and WASM as one matched pair.
- [ ] Record build flags, source/toolchain versions and artifact SHA-256 hashes.
- [ ] Include qpdf, zlib, libjpeg and Emscripten-port licence notices.
- [ ] Run Protect/Unlock, wrong-password, permission and malformed-PDF tests.
- [ ] Reopen outputs independently with Poppler and verify cancellation/cleanup.
- [ ] Obtain independent security review before release sign-off.

## Decision

Do not hand-edit the binary or silently bump the wrapper. Keep the current
production wrapper pinned until a source-built qpdf 12.4.4+ pair passes all
compatibility and security gates. This is a release blocker, not a completed
security review.

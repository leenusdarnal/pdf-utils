# External CC0 PDF regression samples

These small, generated PDF samples are sourced from the public repository
[tinytoolkit-org/pdf-sample-files](https://github.com/tinytoolkit-org/pdf-sample-files),
pinned to commit `4fd733c47ead5446b06372ab910cb78d1c7da55e`.

The upstream repository dedicates the files to **CC0 1.0 Universal** (public domain).
Its README states that the PDFs contain no real data and may be copied, modified and
redistributed. The upstream license is available at
https://github.com/tinytoolkit-org/pdf-sample-files/blob/4fd733c47ead5446b06372ab910cb78d1c7da55e/LICENSE.

| Stored file                | Upstream file              | Size (decoded) | Purpose                                                                             | Upstream Git blob                          |
| -------------------------- | -------------------------- | -------------: | ----------------------------------------------------------------------------------- | ------------------------------------------ |
| `sample-10-pages.pdf.b64`  | `out/sample-10-pages.pdf`  |   20,337 bytes | Multi-page selectable-text document                                                 | `cd24d9ed7c7ac203712c7aa2f21ab85e5d9c3d5f` |
| `sample-form.pdf.b64`      | `out/sample-form.pdf`      |   10,768 bytes | AcroForm text, multiline, checkbox, radio and dropdown fields                       | `db0c3360486b827e02e2929d9234a6d95f19bb47` |
| `sample-scanned.pdf.b64`   | `out/sample-scanned.pdf`   |  432,160 bytes | Three image-only scanned pages with no text layer                                   | `be086b3e2a18235a2d72c3b70a2ecd2733ad148f` |
| `sample-corrupted.pdf.b64` | `out/sample-corrupted.pdf` |    7,062 bytes | Malformed six-page PDF; qpdf/Poppler cannot parse it, so test verifies safe refusal | `0d0807c30a1310f7d7ab6dca08776ceb2e345fca` |

The `.b64` files are base64-encoded copies of the upstream PDF bytes so they can be
stored through the repository's UTF-8 file API. The E2E test decodes them to temporary
PDF files before passing them to Poppler and pdf-lib.

**Scope note:** these are externally sourced, CC0, generated test documents. The damaged sample adds a reproducible malformed-input case; it is not a naturally damaged customer document and does not close the broader real-world repair acceptance gate.

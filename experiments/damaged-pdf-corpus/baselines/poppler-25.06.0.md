# Poppler 25.06.0 baseline — synthetic damaged PDF pilot

**Component report:** Poppler 25.06.0 results for this parser only. The current consolidated four-reader matrix is `reader-compatibility-2026-12-22.md`. This remains preliminary parser evidence, not repair acceptance or test-input acceptance.

## Execution

- Parser/tool family: Poppler 25.06.0 (pdfinfo, pdftotext, pdftoppm).
- Source bytes: the seven integrity-verified files listed in ../candidates.json; each input SHA-256 was rechecked before parsing.
- Execution: unprivileged nobody account via setpriv; per-process CPU, address-space, output-file and wall-clock limits; no network access requested.
- Raster output: PNG written to a temporary baseline directory; only output byte counts and command outcomes are summarized here.
- Page size reported for all six files Poppler opened: 595.276 × 841.89 points (A4), one page.

## Results

| Candidate                  |          pdfinfo |                  pdftotext |           pdftoppm | Observation                                                                                                                          |
| -------------------------- | ---------------: | -------------------------: | -----------------: | ------------------------------------------------------------------------------------------------------------------------------------ |
| xref-truncated             |        0; 1 page |                0; 86 bytes | 0; 10,982-byte PNG | Poppler recovered the truncated xref and extracted the base document text.                                                           |
| eof-missing                |        0; 1 page |                0; 86 bytes | 0; 10,982-byte PNG | Missing EOF marker did not prevent Poppler from opening, extracting, or rasterizing.                                                 |
| header-truncated           |        0; 1 page |                0; 86 bytes | 0; 10,982-byte PNG | Missing PDF header did not prevent Poppler from opening, extracting, or rasterizing.                                                 |
| trailer-missing            | 1; no page count |                 1; 0 bytes |          1; no PNG | Refused: trailer dictionary and xref table could not be read.                                                                        |
| stream-length-mismatch     |        0; 1 page |                0; 86 bytes | 0; 10,982-byte PNG | Opened and recovered output with a Missing endstream or incorrect stream length warning.                                             |
| object-generation-mismatch |        0; 1 page | 0; 1 byte (form feed only) |  0; 2,622-byte PNG | Opened with xref/font warnings, but text content was not recovered; raster output was much smaller than the other cases.             |
| byte-flipped-mid-stream    |        0; 1 page | 0; 1 byte (form feed only) |  0; 2,622-byte PNG | Opened with content-stream operator errors, but text content was not recovered; raster output was much smaller than the other cases. |

Input hashes are the manifest hashes. For the detailed command errors, extraction preview and output sizes, see the accompanying baseline summary in the working acquisition record; this repository intentionally does not store the PDF bytes or generated rasters.

## Interpretation and limits

- Poppler opened or recovered six of seven candidates. This is parser tolerance, not proof that the input is valid or repairable.
- A zero exit code is not a success criterion for repair: the object-generation and byte-flip candidates returned almost no extracted text and much smaller raster outputs despite zero command exit codes.
- The stream-length mismatch produced warnings even though text and raster commands returned the expected base output.
- The missing-trailer case was refused by all three Poppler commands.
- These are seven synthetic mutations of one generated base, not seven independent authentic damaged documents.
- This is only one reader/parser family. qpdf, MuPDF and PDF.js baselines have not been run. No repair code, safety disposition, or fixture acceptance decision follows from these observations.

**Next:** qpdf and PDF.js remain outstanding. Consult `reader-compatibility-2026-12-22.md` for the consolidated Poppler, MuPDF, pypdf and pdfminer.six results. Formal cross-reader preservation comparison, safety review and fixture-role acceptance remain open. Keep all seven out of ordinary browser CI.

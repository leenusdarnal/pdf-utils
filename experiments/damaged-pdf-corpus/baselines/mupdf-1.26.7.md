# PyMuPDF 1.26.7 / MuPDF 1.26.12 baseline — synthetic damaged PDF pilot

**Component report:** PyMuPDF 1.26.7 / MuPDF 1.26.12 results for this parser only. The current consolidated four-reader matrix is `reader-compatibility-2026-12-22.md`. This remains preliminary parser evidence, not repair acceptance or test-input acceptance.

## Execution

- Python binding: PyMuPDF 1.26.7; MuPDF engine reported by PyMuPDF as 1.26.7.
- Source bytes: the seven integrity-verified files in ../candidates.json; SHA-256 and byte count were rechecked before opening.
- Execution: unprivileged nobody account; CPU 8 seconds, address space 768 MiB, output file 8 MiB and 32 file descriptors; no network access requested.
- For each file, opened from bytes, extracted page-1 text and rendered page 1 to an in-memory PNG. MuPDF warnings were captured separately.

## Results

| Candidate                  |         Open | Text extraction |                     Raster | Warnings / interpretation                                                                                                                                           |
| -------------------------- | -----------: | --------------: | -------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| xref-truncated             | Open; 1 page |        84 bytes | 596 × 842; 10,571-byte PNG | Recovered xref; warnings: cannot find startxref, trying to repair broken xref, repairing PDF.                                                                       |
| eof-missing                | Open; 1 page |        84 bytes | 596 × 842; 10,571-byte PNG | No warnings.                                                                                                                                                        |
| header-truncated           | Open; 1 page |        84 bytes | 596 × 842; 10,571-byte PNG | Warnings: cannot find version marker, trying to repair broken xref, repairing PDF.                                                                                  |
| trailer-missing            | Open; 1 page |        84 bytes | 596 × 842; 10,571-byte PNG | Warning: expected trailer marker, trying to repair broken xref, repairing PDF. This differs from Poppler, which refused this candidate.                             |
| stream-length-mismatch     | Open; 1 page |        84 bytes | 596 × 842; 10,571-byte PNG | No warnings observed in this run.                                                                                                                                   |
| object-generation-mismatch | Open; 1 page |        84 bytes | 596 × 842; 10,571-byte PNG | No warnings observed; text and rendering recovered in this run. This differs from Poppler, which emitted xref/font warnings and returned only a form feed for text. |
| byte-flipped-mid-stream    | Open; 1 page |         0 bytes |  596 × 842; 3,262-byte PNG | Warnings: bad ASCII85 data, read error treated as EOF, premature end of Flate data (repeated). Text was empty; raster output was smaller than the other candidates. |

All seven source hashes match the candidate manifest. Text byte counts refer to extracted page text only, not the trailing form-feed convention used by Poppler.

## Interpretation and limits

- MuPDF opened all seven candidates, but three required structural recovery/warnings (xref, header and trailer); the byte-flipped stream produced warnings and no text.
- The missing-trailer outcome differs by parser: Poppler refused it, while MuPDF reconstructed and rendered it. This is a parser-tolerance difference, not proof of restoration.
- The object-generation-mismatch outcome also differs: MuPDF recovered text and rendering; Poppler emitted xref/font errors, returned no text and produced a much smaller raster.
- Opening, returning a page, producing a PNG, or returning exit/success without an exception is not evidence of correct repair or preservation.
- These remain seven synthetic mutations of one generated base, not independent real-world damaged documents.
- qpdf and PDF.js baselines remain outstanding. No application repair result, content-preservation acceptance, or safety disposition follows from this run.

**Next:** qpdf and PDF.js remain outstanding. Consult `reader-compatibility-2026-12-22.md` for the consolidated Poppler, MuPDF, pypdf and pdfminer.six results. Formal cross-reader preservation comparison, safety review and fixture-role acceptance remain open. Keep inputs out of ordinary browser CI pending that review.

# Independent reader baseline — synthetic damaged-PDF pilot

**Status:** four reader implementations tested; qpdf and PDF.js remain outstanding. This is a parser-compatibility baseline only. It does not accept any file as a repair-success target.

## Provenance and execution

- Upstream source: `mintfax/pdfbin`, commit `12f80d37bb47e62429d53694afdecdf233972dca`.
- Pinned catalog Git blob: `7faefeaf8f98923be493cec12e3695f4b00807d8`; all seven fixture records declare CC0-1.0.
- The seven input byte streams were retrieved from the pinned Git blobs and rechecked against manifest byte count and SHA-256 before parser execution.
- Poppler 25.06.0 commands ran as unprivileged `nobody` with 30 CPU seconds, a 1 GiB address-space limit, a 64 MiB output-file limit and a 5-second timeout per command.
- PyMuPDF 1.26.7 / MuPDF 1.26.12 ran as unprivileged `nobody` with an 8-second CPU limit, 768 MiB address-space limit, an 8 MiB output-file limit and 32 file descriptors; rendering was kept in memory.
- pypdf 5.9.0 (`strict=False`) and pdfminer.six 20251230 were used as independent text-extraction parsers on the exact same hash-verified input bytes. Their individual per-process resource-limit settings were not preserved in the acquisition record, so those results are parser comparisons, not resource-stress measurements.
- Poppler and MuPDF rasterization used 72 DPI. pypdf and pdfminer.six were evaluated for text extraction only.
- Poppler emitted non-fatal Fontconfig cache warnings under the unprivileged account; raster outputs were still produced. These environment warnings are distinct from PDF syntax/parser warnings.

## Results matrix

| Candidate                    | Poppler 25.06.0                                                                                                       | MuPDF 1.26.12                                                                           | pypdf 5.9.0                                               | pdfminer.six 20251230                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------- |
| `xref-truncated`             | Opens/reconstructs; full text (86 bytes); PNG 10,982 bytes                                                            | Opens with xref repair; full text; PNG 10,571 bytes                                     | Fails: stream ended unexpectedly                          | Fails: no `/Root` object                      |
| `eof-missing`                | Opens; full text (86 bytes); PNG 10,982 bytes                                                                         | Opens without repair warning; full text; PNG 10,571 bytes                               | Fails after EOF-marker warning: stream ended unexpectedly | Opens; 87 text characters                     |
| `header-truncated`           | Opens with “May not be a PDF file” warning; full text; PNG 10,982 bytes                                               | Opens with version-marker warning and xref repair; full text; PNG 10,571 bytes          | Opens; full text                                          | Opens; 87 text characters                     |
| `trailer-missing`            | Refuses; trailer dictionary/xref unavailable; no text or PNG                                                          | Opens after xref repair; full text; PNG 10,571 bytes                                    | Fails while parsing an elementary object                  | Fails: no `/Root` object                      |
| `stream-length-mismatch`     | Opens; full text (86 bytes) but warns “Missing endstream or incorrect stream length”; PNG 10,982 bytes                | Opens; full text, no MuPDF warning; PNG 10,571 bytes                                    | Fails: non-Ascii85 digit `~`                              | Opens but extracts only a form-feed character |
| `object-generation-mismatch` | Opens after xref reconstruction, but font errors; text is only form-feed (1 byte); PNG 2,622 bytes and visually blank | Opens; full text, no warning; PNG 10,571 bytes                                          | Opens; full text                                          | Opens; 87 text characters                     |
| `byte-flipped-mid-stream`    | Opens with unknown-operator/argument errors; text is only form-feed (1 byte); PNG 2,622 bytes and visually blank      | Opens, but extracts no text; Ascii85/Flate warnings; PNG 3,262 bytes and visually blank | Fails: non-Ascii85 digit `±`                              | Fails: non-Ascii85 digit `±`                  |

## Interpretation

- **Reader tolerance is not repair quality.** The missing-trailer file is refused by Poppler, pypdf and pdfminer.six but recovered by MuPDF. The xref-truncated file is recovered by Poppler and MuPDF but rejected by pypdf and pdfminer.six.
- **Zero exit codes can conceal content loss.** Poppler returns success for the object-generation and byte-flipped files, yet text extraction produces only a form-feed and the raster output is visually blank.
- **A parser opening a file does not imply an uncorrupted output.** MuPDF recovers the trailer-missing case; Poppler recovers the xref-truncated, header-truncated and stream-length cases. Those are parser recovery behaviors, not evidence that the application can reconstruct an intended original.
- **The stream-length case differs by parser.** Poppler reports a stream-length warning but extracts the full base text; MuPDF also extracts the full text without a warning; pdfminer.six returns no meaningful text; pypdf errors while decoding the over-read ASCII85 stream.
- **The damaged content-stream control is not repair-ground-truth.** The byte-flipped case has no separately supplied known-good parent PDF in this pilot. Treat it as a content-integrity/refusal control, not a restoration benchmark.
- **The header metadata was corrected.** The pinned catalog description says `%PDF-1.7`, but the pinned builder's generated base is `%PDF-1.3`; the header-truncated manifest description intentionally avoids repeating the unsupported version claim.
- **Corpus diversity is limited.** These seven mutations share one generated base. They do not represent seven independent authentic damaged documents.

## Remaining gates

- qpdf parser/repair diagnostics have not been run; qpdf is not installed in the current container, and package installation could not be completed because registry/network DNS access was unavailable.
- PDF.js baseline has not been run. The repository pins `pdfjs-dist` 6.5.438, but it is not installed in the current working environment and could not be fetched from npm during this session.
- Formal pixel-difference/preservation comparison across readers, safety review, repair outcome classification and repair acceptance remain open.
- Keep all candidates out of ordinary Playwright CI until qpdf/PDF.js evidence, safety review and explicit fixture-role decisions are complete.
- Where a parser recovers a file, compare output page count, geometry, extracted text and raster against a known-good parent only when one exists. Do not invent a restoration oracle for the byte-flipped file.

## Conclusion

This pilot demonstrates materially different parser recovery strategies. Poppler, MuPDF, pypdf and pdfminer.six together provide a useful first compatibility matrix, but they do not establish qpdf interoperability, PDF.js behavior, application repair correctness or a production repair guarantee. The corpus remains `integrity-verified-partially-baselined`.

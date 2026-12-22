# Independent reader baseline — synthetic damaged-PDF pilot

**Status:** six parser implementations have now been exercised across two bounded CI runs. This is a parser-compatibility baseline only; all seven candidates remain unreviewed and none is accepted as a repair-success target.

## Provenance and execution

- Upstream source: `mintfax/pdfbin`, commit `12f80d37bb47e62429d53694afdecdf233972dca`.
- Pinned catalog Git blob: `7faefeaf8f98923be493cec12e3695f4b00807d8`; all seven fixture records declare CC0-1.0.
- The seven input byte streams were retrieved from the pinned Git blobs and rechecked against manifest byte count and SHA-256 before parser execution.
- Poppler 25.06.0 commands ran as unprivileged `nobody` with 30 CPU seconds, a 1 GiB address-space limit, a 64 MiB output-file limit and a 5-second timeout per command.
- PyMuPDF 1.26.7 / MuPDF 1.26.12 ran as unprivileged `nobody` with an 8-second CPU limit, 768 MiB address-space limit, an 8 MiB output-file limit and 32 file descriptors; rendering was kept in memory.
- pypdf 5.9.0 (`strict=False`) and pdfminer.six 20251230 were used as independent text-extraction parsers on the exact same hash-verified input bytes. Their individual per-process resource-limit settings were not preserved in the acquisition record, so those results are parser comparisons, not resource-stress measurements.
- A separate isolated GitHub Actions run (CI run `51082550393`, artifact ID `17558010843`) used qpdf 12.3.2, Poppler 26.01.0, MuPDF 1.27.0 and PDF.js (`pdfjs-dist`) 6.5.438 on Node.js 22.23.5 against the same seven hash-pinned bytes. Native readers used 8-second CPU, 12-second wall, 1 GiB address-space, 8 MiB output and 32-file-descriptor limits. PDF.js used a 512 MiB V8 heap cap and 16 GiB virtual-address ceiling to accommodate V8 WebAssembly reservations; CPU, wall and output limits remained active. Only the JSON summary was uploaded.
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

## qpdf 12.3.2 and PDF.js 6.5.438

The exact-head qpdf/PDF.js run used CI run `51082550393`, artifact `phase-10-damaged-pdf-independent-readers` (ID `17558010843`). It reverified each source Git blob SHA, byte count and SHA-256 before parsing.

| Candidate                    | qpdf `--check`                                      | qpdf `--show-npages` | PDF.js                              | PDF.js text bytes |
| ---------------------------- | --------------------------------------------------- | -------------------- | ----------------------------------- | ----------------: |
| `xref-truncated`             | Exit 3; damaged xref / missing `startxref` warnings | Exit 3; 1 page       | Opened; 1 page                      |                83 |
| `eof-missing`                | Exit 0; no syntax or stream-encoding errors         | Exit 0; 1 page       | Opened; 1 page                      |                83 |
| `header-truncated`           | Exit 3; missing PDF header and damage warnings      | Exit 3; 1 page       | Opened; 1 page                      |                83 |
| `trailer-missing`            | Exit 3; damaged xref/trailer warnings               | Exit 3; 1 page       | Rejected with `InvalidPDFException` |                 — |
| `stream-length-mismatch`     | Exit 3; expected `endstream` warning                | Exit 0; 1 page       | Opened; 1 page                      |                83 |
| `object-generation-mismatch` | Exit 3; object generation/xref warnings             | Exit 0; 1 page       | Opened; 1 page                      |                 0 |
| `byte-flipped-mid-stream`    | Exit 2; stream decoding error                       | Exit 0; 1 page       | Opened; 1 page                      |                83 |

PDF.js reports first-page geometry 595.2756 × 841.8898 points for each opened input. All 83-byte extracted-text results share SHA-256 `1b56ba90ef7ad80f11dbd4f0762c1b010562da9240ff8fef742f8dacdc06df02`; the zero-byte object-generation result has the empty-string SHA-256. PDF.js opening is not proof of text preservation: the object-generation mismatch opens but has no text items.

qpdf reports structural damage for six candidates, although `--show-npages` still returns one page for all seven. qpdf did not generate repaired outputs. These qpdf/PDF.js results are parser observations, not proof that the application can restore the intended document.

## Interpretation

- **Reader tolerance is not repair quality.** The missing-trailer file is refused by Poppler, pypdf and pdfminer.six but recovered by MuPDF. The xref-truncated file is recovered by Poppler and MuPDF but rejected by pypdf and pdfminer.six.
- **Zero exit codes can conceal content loss.** Poppler returns success for the object-generation and byte-flipped files, yet text extraction produces only a form-feed and the raster output is visually blank.
- **A parser opening a file does not imply an uncorrupted output.** MuPDF recovers the trailer-missing case; Poppler recovers the xref-truncated, header-truncated and stream-length cases. Those are parser recovery behaviors, not evidence that the application can reconstruct an intended original.
- **The stream-length case differs by parser.** Poppler reports a stream-length warning but extracts the full base text; MuPDF also extracts the full text without a warning; pdfminer.six returns no meaningful text; pypdf errors while decoding the over-read ASCII85 stream.
- **The damaged content-stream control is not repair-ground-truth.** The byte-flipped case has no separately supplied known-good parent PDF in this pilot. Treat it as a content-integrity/refusal control, not a restoration benchmark.
- **The header metadata was corrected.** The pinned catalog description says `%PDF-1.7`, but the pinned builder's generated base is `%PDF-1.3`; the header-truncated manifest description intentionally avoids repeating the unsupported version claim.
- **Corpus diversity is limited.** These seven mutations share one generated base. They do not represent seven independent authentic damaged documents.

## Remaining gates

- Formal pixel-difference/preservation comparison across readers, safety review, repair outcome classification and repair acceptance remain open.
- Keep all candidates out of ordinary Playwright CI until cross-reader content review, safety review and explicit fixture-role decisions are complete.
- Where a parser recovers a file, compare output page count, geometry, extracted text and raster against a known-good parent only when one exists. Do not invent a restoration oracle for the byte-flipped file.

## Conclusion

This pilot demonstrates materially different parser recovery strategies across Poppler, MuPDF, pypdf, pdfminer.six, qpdf and PDF.js. These results do not establish application repair correctness or a production repair guarantee. The corpus remains integrity-verified but the parser evidence is unreviewed for content preservation; no fixture is accepted.

## qpdf 12.3.2 results

qpdf 12.3.2 `--check` ran against all seven exact bytes in the targeted GitHub Actions diagnostic after the script independently reverified each candidate's byte count, SHA-256 and source Git blob SHA.

| Candidate                    | qpdf exit | Observation                                                                    |
| ---------------------------- | --------: | ------------------------------------------------------------------------------ |
| `xref-truncated`             |         3 | Reconstructed the xref table after `can't find startxref`; returned warnings.  |
| `eof-missing`                |         0 | No syntax or stream encoding errors reported.                                  |
| `header-truncated`           |         3 | Could not find the PDF header; reconstructed the xref table with warnings.     |
| `trailer-missing`            |         3 | Reconstructed the xref table but could not find the trailer dictionary.        |
| `stream-length-mismatch`     |         3 | Reported `expected endstream`; recovered the stream length as 196 bytes.       |
| `object-generation-mismatch` |         3 | Regenerated the xref but object `1 0` was not found in the file.               |
| `byte-flipped-mid-stream`    |         2 | Reported an ASCII85 decoding error and content-stream decode errors on page 1. |

qpdf exit 3 on several inputs means warnings while the operation succeeded; exit 2 for the byte-flipped content stream reports errors. These are qpdf parser/validation outcomes, not proof that application repair can restore the intended document. qpdf did not generate or validate repaired outputs.

PDF.js remains pending. Its first isolated child attempt failed before PDF parsing in Node's built-in Undici WebAssembly initialization (`Cannot allocate Wasm memory` under the 4 GiB virtual-address cap). This is a runner/runtime failure, not a PDF.js refusal. The child virtual-address limit has been raised to 8 GiB with its V8 heap still capped at 512 MiB; only a successful rerun and artifact inspection can complete the PDF.js row.

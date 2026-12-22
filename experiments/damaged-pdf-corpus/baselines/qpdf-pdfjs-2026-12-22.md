# qpdf and PDF.js baseline — synthetic damaged PDF pilot

**Evidence status:** four independent reader families have now been exercised. This is parser-observation evidence only; the candidates remain unaccepted as repair-success fixtures.

## Execution and provenance

- GitHub Actions CI run: `51081473620`.
- Artifact: `phase-10-damaged-pdf-independent-readers`, ID `17557326204`.
- Exact upstream catalog Git blob: `7faefeaf8f98923be493cec12e3695f4b00807d8`.
- All seven input PDFs were retrieved from Git blobs at upstream revision `12f80d37bb47e62429d53694afdecdf233972dca` and rechecked for Git blob SHA, byte count and SHA-256 before parsing.
- Tool versions: qpdf 12.3.2; Poppler 26.01.0; MuPDF 1.27.0; PDF.js (`pdfjs-dist`) 6.5.438 on Node.js 22.23.5.
- Each parser receives the same local bytes. Native reader processes have an 8-second CPU limit, 12-second wall timeout, 1 GiB address-space limit, 8 MiB output-file limit and 32-file-descriptor limit. PDF.js runs with a 512 MiB V8 heap cap and 16 GiB virtual-address-space ceiling to accommodate Node/V8 WebAssembly reservations; CPU, wall-clock and output limits still apply.
- Only the JSON summary was uploaded. PDF bytes and generated raster files remained in the runner's temporary directory.

## Results

| Candidate                    | qpdf `--check`                                      | qpdf `--show-npages` | PDF.js                              | PDF.js text bytes | Poppler PNG | MuPDF PNG |
| ---------------------------- | --------------------------------------------------- | -------------------- | ----------------------------------- | ----------------: | ----------: | --------: |
| `xref-truncated`             | Exit 3; damaged xref / missing `startxref` warnings | Exit 3; 1 page       | Opened; 1 page                      |                83 |      13,520 |    10,571 |
| `eof-missing`                | Exit 0; no syntax or stream-encoding errors         | Exit 0; 1 page       | Opened; 1 page                      |                83 |      13,520 |    10,571 |
| `header-truncated`           | Exit 3; missing PDF header and damage warnings      | Exit 3; 1 page       | Opened; 1 page                      |                83 |      13,520 |    10,571 |
| `trailer-missing`            | Exit 3; damaged xref/trailer warnings               | Exit 3; 1 page       | Rejected with `InvalidPDFException` |                 — |   No output |    10,571 |
| `stream-length-mismatch`     | Exit 3; expected `endstream` warning                | Exit 0; 1 page       | Opened; 1 page                      |                83 |      13,520 |    10,571 |
| `object-generation-mismatch` | Exit 3; object generation/xref warnings             | Exit 0; 1 page       | Opened; 1 page                      |                 0 |       3,543 |    10,571 |
| `byte-flipped-mid-stream`    | Exit 2; stream decoding error                       | Exit 0; 1 page       | Opened; 1 page                      |                83 |       3,543 |     3,262 |

All PDF.js-opened documents report first-page geometry 595.2756 × 841.8898 points. The 83-byte PDF.js text outputs share SHA-256 `1b56ba90ef7ad80f11dbd4f0762c1b010562da9240ff8fef742f8dacdc06df02`; the zero-byte text result for `object-generation-mismatch` has the SHA-256 of the empty string. PDF.js does not render a raster in this baseline; it reports page count, geometry and text only.

Poppler raster output hashes: 13,520-byte outputs share SHA-256 `878f5185e77e0358e4488b1205bee2768ac64c05320806bf19fec6591694bdcd`; the 3,543-byte `object-generation-mismatch` and `byte-flipped-mid-stream` outputs share SHA-256 `f4838edef36d79cb8c8903253756c9eb87280d379ada7a040b95733cd846830f`. MuPDF raster output hashes: 10,571-byte outputs share SHA-256 `de36c44db1cac92ee29218097e3adc0233cca30856b11fb8f32bc129209c1060`; the 3,262-byte byte-flipped output has SHA-256 `56ffe077e473f049cde06a9a7d20d1e1bde6ec1514c18a54f60703abf4c21283`. These are byte-size/hash observations, not a human visual or pixel-diff assessment.

## Interpretation

- qpdf reports a page count for all seven inputs, but `--check` warns or errors on six. A recovered page count is not a clean validation result.
- PDF.js opens six candidates, but the missing-trailer input is refused. The object-generation mismatch opens with **zero extracted text items**; opening is therefore not evidence of text preservation.
- PDF.js extracts the base text from the byte-flipped stream while Poppler extracts only a form-feed and emits content-stream operator errors; MuPDF reports ASCII85/Flate stream warnings and produces a smaller raster. The readers disagree about what can be recovered.
- Poppler refuses the missing-trailer candidate; qpdf and MuPDF can recover a page count/page and emit structural-repair warnings; PDF.js rejects the same input. This is a clear parser-tolerance difference.
- Raster hashes and sizes differ for object-generation and byte-flipped cases, but no pixel-level comparison or expert visual ground truth has been performed. Do not call any recovered raster correct.
- The four families (qpdf, Poppler, MuPDF and PDF.js) have all been run on the exact pinned bytes. Their outcomes are recorded as observations only, not as a repair pass/fail threshold.

## Remaining acceptance work

Cross-reader pixel/semantic comparison, expected-content and refusal-control classification, security review, and a human disposition for each synthetic case remain outstanding. These seven inputs are mutations of one generated base, not a representative real-world damaged-PDF corpus. Do not add them to ordinary browser CI or promote them as repair-success fixtures based on these parser results. No production repair code or PDF engine behavior is changed.

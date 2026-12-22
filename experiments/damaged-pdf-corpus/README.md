# Synthetic damaged-PDF pilot candidates

This directory records seven synthetic candidates. All seven byte streams have been retrieved from the pinned upstream Git blobs and matched to the catalog's exact byte count and SHA-256. Four reader implementations have now been run: Poppler 25.06.0, PyMuPDF/MuPDF 1.26.12, pypdf 5.9.0 and pdfminer.six 20251230. The consolidated matrix is recorded in baselines/reader-compatibility-2026-12-22.md; the two parser-specific reports remain as supporting detail. The corpus remains **partially baselined and unaccepted**: qpdf, PDF.js, formal preservation comparison, safety disposition and repair acceptance are still outstanding. Do not add these inputs to normal Playwright CI yet.

## Source and rights

The source is [mintfax/pdfbin](https://github.com/mintfax/pdfbin), pinned to upstream Git commit `12f80d37bb47e62429d53694afdecdf233972dca`. The pinned LICENSE explicitly dedicates both the fixture PDFs and `static/catalog.json` content to CC0-1.0. Site and pipeline code use a separate MIT licence.

The manifest preserves the upstream file ID, canonical URL, byte count, SHA-256, corruption description, source builder and Git blob SHA. The pinned catalog's blob SHA is `7faefeaf8f98923be493cec12e3695f4b00807d8`. On 22 December 2026, all seven files were retrieved from the exact pinned Git commit's `static/` blobs; their Git blob IDs, file sizes and SHA-256 values match the manifest. This establishes byte integrity against that revision, not independent parser behavior or current availability of the `pdfbin.net` hosting URLs.

## Candidate selection

Seven small synthetic corruption cases are listed to cover different failure modes. They are not seven independent authentic damaged documents, and several may share the same generated parent/template. The candidate set is intentionally not a claim of broad corpus diversity.

- `xref-truncated`: xref section truncated; xref recovery candidate.
- `eof-missing`: EOF marker missing; EOF handling candidate.
- `header-truncated`: header missing; import/refusal control, not necessarily repairable. The pinned catalog's description says `%PDF-1.7`, but the verified sibling bytes show the generated base begins `%PDF-1.3`; the manifest therefore avoids repeating the unsupported version claim.
- `trailer-missing`: trailer missing; trailer recovery candidate.
- `stream-length-mismatch`: stream length incorrect; stream-structure candidate.
- `object-generation-mismatch`: object/xref generation disagreement; object-reference candidate.
- `byte-flipped-mid-stream`: content byte altered; content-integrity/refusal control. The upstream builder can regenerate a shared clean base, but a separately hashed parent PDF is not included in this candidate set.

## Required next gate

For each parser-baseline run, obtain bytes from the recorded canonical URL or the pinned Git blob source in an isolated acquisition step. Recheck exact byte count and SHA-256 before invoking any parser. Record the source path used, acquisition timestamp, source revision, Git blob SHA and catalog blob SHA.

Then run qpdf, Poppler, MuPDF and PDF.js independently with bounded time and memory. Record tool versions, exit codes, stderr/stdout summaries, whether the document opens, page count, text extraction and representative rendering. Treat parser recovery as a baseline observation, not evidence that the source is valid or repairable.

No candidate is accepted as a repair target until its corruption is confirmed and its expected preservation checks are defined. A file that has no known-good parent must not be judged by invented restoration expectations. Keep parser-crash or otherwise hostile cases out of normal browser CI.

## Manifest status vocabulary

- `candidate`: discovered and recorded; no baseline acceptance implied.
- `acquired-unverified`: bytes downloaded but not yet integrity-verified.
- `integrity-verified`: exact size and SHA-256 match the pinned record.
- `baseline-classified`: independent parser observations recorded.
- `accepted-test-input`: safety and intended test role reviewed; still not necessarily a repair-success target.
- `rejected`: failed rights, integrity, safety, or classification review.

See `candidates.json` for machine-readable source and file metadata.

## Preliminary parser baseline

Poppler 25.06.0, PyMuPDF/MuPDF 1.26.12, pypdf 5.9.0 and pdfminer.six 20251230 have been run as unprivileged, resource-limited processes against the seven exact hash-pinned bytes. The consolidated outcomes and parser warnings are in baselines/reader-compatibility-2026-12-22.md; parser-specific reports preserve the Poppler and MuPDF details. The outcomes differ materially: MuPDF recovers a missing trailer that three other readers refuse, while Poppler can return success for inputs that produce blank raster output or no extracted text. These are parser observations, not repair-success results.

qpdf and PDF.js have not yet been run. Formal pixel-difference/preservation comparison, safety disposition and repair acceptance remain outstanding. Keep baseline_status as four-reader-partial-incomplete until the remaining independent-reader and human-review gates are recorded. Do not add candidate PDFs to normal browser CI.

# Synthetic damaged-PDF pilot candidates

This directory records seven synthetic candidates. All seven byte streams have been retrieved from the pinned upstream Git blobs and matched to the catalog's exact byte count and SHA-256. Preliminary Poppler 25.06.0 and PyMuPDF/MuPDF 1.26.7 baselines are now recorded in baselines/poppler-25.06.0.md and baselines/mupdf-1.26.7.md. The corpus remains **partially baselined and unaccepted**: qpdf and PDF.js results, cross-reader content comparison, safety disposition, and repair acceptance are still outstanding. Do not add these inputs to normal Playwright CI yet.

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

## qpdf and PDF.js baseline runner

The opt-in GitHub Actions job `damaged-pdf-independent-readers` runs only when a pull request title contains `damaged PDF baseline`, or when the CI workflow is manually dispatched. It installs qpdf, Poppler and MuPDF on a separate GitHub-hosted job and uses the repository-pinned `pdfjs-dist` 6.5.438 package for PDF.js text/geometry inspection.

The runner retrieves each candidate from the upstream Git blob API at the pinned catalog revision, verifies the catalog Git blob, each source Git blob SHA, byte count and SHA-256, then runs qpdf, pdfinfo/pdftotext/pdftoppm, mutool info/draw and PDF.js. The parser subprocesses have CPU, wall-clock, address-space, file-size and file-descriptor limits. PDF.js runs with a bounded Node heap and a separate virtual-address-space ceiling because V8 reserves larger virtual regions than native command-line tools. The runner writes only a JSON summary to the workflow artifact; source PDFs and generated rasters remain in a temporary directory and are not uploaded or committed.

PDF.js reports page count, first-page geometry and text extraction. Poppler and MuPDF also produce a first-page raster, recording byte sizes and SHA-256 values. These are comparison signals, not a pixel-diff or human visual acceptance. Parser warnings, failure, refusal, exit status, extracted-text loss and raster-size changes must be interpreted separately. No candidate becomes an accepted repair-success target automatically.

## Preliminary parser baseline

Poppler 25.06.0 and PyMuPDF/MuPDF 1.26.7 were first run as unprivileged, resource-limited processes. A separate GitHub Actions baseline then tested the same seven hash-pinned bytes with qpdf 12.3.2, Poppler 26.01.0, MuPDF 1.27.0 and PDF.js 6.5.438. The multi-reader results are recorded in `baselines/qpdf-pdfjs-2026-12-22.md`.

qpdf reports structural damage on six candidates, although its page-count command can still report one page for all seven. PDF.js opens six and rejects the missing-trailer file; the object-generation mismatch opens but yields zero text items. qpdf, Poppler, MuPDF and PDF.js disagree on some recovery and extraction outcomes. Poppler/MuPDF raster byte sizes and hashes are recorded as diagnostics only; no pixel-difference comparison or human visual ground truth has been performed. Parser acceptance is not repair success.

All four reader families have now been exercised, but cross-reader preservation review, safety disposition, and repair/test-fixture acceptance remain outstanding. The manifest state is `four-reader-observed-unreviewed`. Do not add these candidates to ordinary browser CI or treat any as accepted repair-success fixtures.

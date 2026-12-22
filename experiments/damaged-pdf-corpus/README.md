# Synthetic damaged-PDF pilot candidates

This directory records seven synthetic candidates. All seven byte streams have been retrieved from the pinned upstream Git blobs and matched to the catalog's exact byte count and SHA-256. Five reader implementations have now been run: Poppler 25.06.0, PyMuPDF/MuPDF 1.26.12, pypdf 5.9.0, pdfminer.six 20251230 and qpdf 12.3.2. The consolidated matrix is in baselines/reader-compatibility-2026-12-22.md; the Poppler and MuPDF reports retain parser-specific details. The corpus remains **partially baselined and unaccepted**: PDF.js, formal preservation comparison, safety disposition and repair acceptance are still outstanding. Do not add these inputs to normal Playwright CI yet.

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

Four reader implementations (Poppler, MuPDF, pypdf and pdfminer.six) have been run with bounded resources; see the consolidated matrix and parser-specific reports. qpdf and PDF.js remain the next independent-reader checks. Preserve tool versions, exit codes, warnings, open/page-count results, text extraction and representative raster outcomes. Treat parser recovery as a baseline observation, not evidence that the source is valid or repairable.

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

The opt-in runner `scripts/run-damaged-pdf-reader-baseline.mjs` uses the repository-pinned `pdfjs-dist` package and a runner-installed qpdf binary to measure the remaining two parser families. It fetches each candidate from the exact pinned upstream Git commit and verifies byte count, SHA-256 and Git blob SHA before any parser receives the file. Each parser runs in a child process with CPU, address-space, output-file, open-file and wall-clock limits. The temporary PDF inputs are deleted after each run.

The dedicated `damaged-pdf-reader-baseline` Actions job runs only when this PR title contains `damaged PDF baseline`, or on manual `workflow_dispatch`. qpdf runs in a child with a 15-second CPU limit, 1 GiB address-space limit, 8 MiB output-file limit and 64 open files. PDF.js runs in a separate Node child with `--no-experimental-fetch` (the child does not need network access; the parent has already downloaded and hash-verified the file), a 512 MiB V8 heap cap, an 8 GiB virtual-address-space limit, the same CPU/file limits, and a 20-second parent timeout. Disabling Node's built-in fetch in the child avoids initializing Undici's WebAssembly HTTP parser under the address-space limit. The parent fetches and verifies inputs; parser children receive local files only. It uploads one JSON artifact containing qpdf exit/warning results and PDF.js open/page-count/geometry/text-hash outcomes, including child diagnostics if the runtime fails. It does not upload PDFs or raster files and does not run in ordinary browser CI. A parser rejection is recorded as an outcome, not treated as a job failure; runtime/setup failures fail the job after the diagnostic JSON is written.

Run locally after installing qpdf and the exact repository dependencies:

```sh
node scripts/run-damaged-pdf-reader-baseline.mjs \
  --manifest experiments/damaged-pdf-corpus/candidates.json \
  --output artifacts/damaged-pdf-corpus/reader-baseline.json
```

These new results must be reviewed and added to the consolidated report before changing `baseline_status`. Even after all six readers run, parser opening and text extraction do not establish visual/content preservation or repair correctness.

## Independent reader baseline

Four reader implementations have been run as unprivileged, resource-limited processes against the seven exact hash-pinned bytes: Poppler 25.06.0, PyMuPDF 1.26.7 / MuPDF 1.26.12, pypdf 5.9.0 (`strict=False`) and pdfminer.six 20251230. The consolidated matrix is in `baselines/reader-compatibility-2026-12-22.md`; parser-specific details remain in the Poppler and MuPDF reports.

The results differ materially. MuPDF recovered the missing-trailer case that Poppler, pypdf and pdfminer.six refused. Poppler opened the object-generation and byte-flipped candidates with zero exit codes but produced only a form-feed for text and visually blank/small raster outputs. pypdf/pdfminer also differ on xref, EOF, stream-length and byte-flip inputs. Parser opening, exit codes and extraction success are not repair-success criteria.

PDF.js has not yet produced a valid parser result. The first opt-in CI attempt ran qpdf successfully on all seven files, then failed to start PDF.js because Node's Undici WebAssembly module could not reserve virtual memory under the original 4 GiB limit. The runner now allows an 8 GiB virtual-address range for the PDF.js child while retaining a 512 MiB V8 heap cap; this revised setting still needs a completed run. Formal pixel-difference/preservation comparison, safety disposition and repair acceptance remain outstanding. The manifest therefore records `baseline_status: five-reader-partial-incomplete`; all candidates remain unaccepted and excluded from normal browser CI.

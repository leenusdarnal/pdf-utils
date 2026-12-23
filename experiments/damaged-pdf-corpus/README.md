# Synthetic damaged-PDF pilot candidates

This directory records seven synthetic candidates whose source Git blob, byte count and SHA-256 are pinned and verified. Six parser implementations have now been exercised across two isolated CI runs: Poppler, MuPDF, pypdf, pdfminer.six, qpdf and PDF.js. See `baselines/reader-compatibility-2026-12-22.md` for the consolidated matrix and parser-specific reports for details. The results are **observations, not acceptance**: visual/content-preservation review, safety disposition and fixture-role decisions remain open. Keep these inputs out of ordinary Playwright CI.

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

All six parser implementations have been run against the same seven hash-verified inputs. The remaining work is review, not another parser installation:

- Compare extracted text, page geometry and available raster output across readers; inspect the actual raster images and distinguish rendering differences from missing/corrupt content.
- Classify each candidate's intended role (recovery experiment, refusal control, or reject) with explicit expected-preservation criteria. The byte-flipped case has no separately hashed clean parent, so do not invent a restoration oracle.
- Complete security/safety review and decide whether any candidate is suitable for an isolated repair experiment.
- Keep all candidates out of ordinary browser CI until the review and fixture-role decision is recorded.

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

## Six-parser baseline status

The six parser implementations are Poppler, MuPDF, pypdf, pdfminer.six, qpdf and PDF.js. The consolidated report records the first four implementations on their earlier pinned versions and qpdf/PDF.js plus updated Poppler/MuPDF versions in a separate exact-head CI run. Each run uses the same seven integrity-verified source bytes.

qpdf reports structural damage for six candidates, although its page-count command still reports one page for all seven. PDF.js opens six and refuses the missing-trailer case; it opens the object-generation mismatch but extracts zero text items. The earlier matrix also shows materially different recovery behavior: MuPDF recovers the missing-trailer file, while Poppler, pypdf and pdfminer.six refuse it; Poppler can return success while extracting only a form-feed or rendering a visually blank page.

These outcomes demonstrate parser tolerance differences, not repair quality. A successful open, zero exit code or recovered page count is not proof of content preservation. No repaired outputs were generated. The seven candidates are synthetic mutations of one generated base, not a representative real-world corpus.

The manifest records `six-reader-observed-unreviewed` and an empty `pending_readers` list because the six parser runs are complete. This does not mean review or acceptance is complete. Cross-reader visual/content comparison, safety disposition and fixture-role acceptance remain open.




## External paired-corruption datasets reviewed — 23 December 2026

### REPDF paired corpus — promising, but not cleared for use

The public [dfrc-korea/REPDF repository](https://github.com/dfrc-korea/REPDF)
describes 100 original PDFs and 1,000 intentionally corrupted variants. The
originals are 50 generated base documents exported through Microsoft Word Save
As and Print to PDF (100 outputs); each document has six pages containing
English, French, Spanish, Arabic, Hindi and Chinese. Ten controlled corruption
operations are applied to each base/export pair: header overwrite, xref removal,
trailer damage, page-tree breakage, object-header removal, font-map loss,
font-stream deletion, font/Unicode-map deletion, zlib stream tampering and
partial truncation. The source repository lists only the `original/`,
`corrupted/` directories and README; no LICENSE file or clear reuse terms were
visible in the repository reviewed. Do not download, redistribute or add it to
CI until the authors provide explicit reuse permission or an applicable license.

If rights are confirmed, the paired original/corrupted files would make a useful
controlled synthetic repair/refusal benchmark with a source-byte oracle and
multilingual text. They are not naturally damaged real-world documents: the
content is generated and the corruption is introduced deliberately. They must
therefore be classified as **synthetic paired-corruption fixtures**, not as
evidence that repair works on naturally damaged customer PDFs.

### KillerPDF Corpus — candidate for broad compatibility, not automatic repair acceptance

The [KillerPDF-Corpus](https://github.com/SteveTheKiller/KillerPDF-Corpus)
project describes a curated corpus of 17,248 legally includable PDFs with
per-file source/size/SHA-256 tracking, plus 80 intentionally damaged files kept
separate for security/crash testing. Its source inventory preserves individual
upstream license terms and also identifies external overlays that cannot be
redistributed. This may help expand general parser/interoperability coverage
after a small, rights-checked fixture subset is selected. The 80 deliberate
security/corruption files are not automatically repair-success targets; use
them only in a bounded, isolated refusal/crash-safety test and preserve their
source classification. Do not import the full corpus into normal browser CI.

The [PDF Association corpus index](https://github.com/pdf-association/pdf-corpora)
is a broader discovery index, not itself a license grant for any referenced
document. Check each underlying dataset and each file's license before use.

**Current disposition:** No external dataset from this review has been copied
into the project or used as repair acceptance evidence. The open requirement
for a rights-cleared naturally damaged real-world PDF with a defensible
preservation oracle remains unresolved.

# Synthetic damaged-PDF pilot candidates

This directory records a **candidate list only**. None of these files has yet passed the project's independent byte-integrity, parser-baseline, safety, or repair-outcome gates. Do not consume this manifest as a verified fixture list and do not add these inputs to normal Playwright CI yet.

## Source and rights

The source is [mintfax/pdfbin](https://github.com/mintfax/pdfbin), pinned to upstream Git commit `12f80d37bb47e62429d53694afdecdf233972dca`. Its README and LICENSE state that PDF fixture bytes are dedicated under CC0-1.0; the pinned `static/catalog.json` also records `CC0-1.0` on each selected item. The upstream site describes its URLs as immutable. The site/pipeline code has a separate MIT licence; that MIT licence is not the fixture licence.

The manifest preserves the upstream file ID, URL, declared byte count, SHA-256, corruption description and source builder. The pinned catalog's blob SHA is `7faefeaf8f98923be493cec12e3695f4b00807d8`; do not treat the mutable `main` catalog as evidence for the pinned revision. Before acquisition, retrieve the catalog from the exact revision and record its blob SHA, then confirm every selected record still matches this manifest.

## Candidate selection

Seven small synthetic corruption cases are listed to cover different failure modes. They are not seven independent authentic damaged documents, and several may share the same generated parent/template. The candidate set is intentionally not a claim of broad corpus diversity.

| Candidate                    | Defect class                        | Intended role                                                    |
| ---------------------------- | ----------------------------------- | ---------------------------------------------------------------- |
| `xref-truncated`             | xref section truncated              | xref recovery candidate                                          |
| `eof-missing`                | EOF marker missing                  | EOF handling candidate                                           |
| `header-truncated`           | header missing                      | import/refusal candidate; not necessarily repairable             |
| `trailer-missing`            | trailer missing                     | trailer recovery candidate                                       |
| `stream-length-mismatch`     | stream length incorrect             | stream-structure candidate                                       |
| `object-generation-mismatch` | object/xref generation disagreement | object-reference candidate                                       |
| `byte-flipped-mid-stream`    | content byte altered                | content-integrity/refusal control; no known-good parent supplied |

## Required next gate

For each candidate, download from its recorded URL in an isolated acquisition step and verify exact byte count, PDF signature where applicable, and SHA-256 before invoking any parser. Record the actual downloaded bytes' hash, acquisition timestamp, source revision, and manifest/catalog blob SHA.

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

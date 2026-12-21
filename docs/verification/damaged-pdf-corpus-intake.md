# Phase 10 — damaged PDF corpus intake

## Purpose

Expand Compare/Repair verification without claiming that every malformed PDF is repairable. The current suite contains one generated classic cross-reference offset corruption. That is useful regression coverage, but it is not a representative damaged-document corpus.

This document defines the evidence and intake gate for the next implementation slice. It does not add third-party PDF bytes, change repair behaviour, or certify recovery quality.

## Research findings

Reviewed on 21 December 2026:

| Source                                                                          | What it offers                                                                                                                                     | Rights / handling                                                                                                                                 | Decision                                                                                                                                          |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [KillerPDF Corpus](https://github.com/SteveTheKiller/KillerPDF-Corpus)          | Curated corpus with source, size and SHA-256 manifests; its README reports 80 deliberately damaged files kept separate for security/crash testing. | No single corpus-wide licence. Individual files retain upstream terms.                                                                            | Use as a discovery index, not blanket permission to copy or run every file.                                                                       |
| [Synthetic PDF Testset for File Format Validation](https://doi.org/10.22000/53) | 88 deliberately malformed PDFs covering headers, trailers, xref tables, catalogs, page trees, resources and content streams.                       | CC BY-SA 4.0; attribution and ShareAlike obligations apply.                                                                                       | Useful controlled validation set, but keep separate from default MIT/CC0 fixtures unless the owner accepts the obligations.                       |
| [OpenPreserve Format Corpus](https://github.com/openpreserve/format-corpus)     | Includes JHOVE error examples and other format-validation cases.                                                                                   | Its accepted import distinguishes CC0 from CC BY-SA material; 50 GovDocs files were excluded because redistribution rights could not be verified. | Candidate discovery only. Confirm each file's exact source, licence and redistribution permission.                                                |
| [PDF Association Stressful PDF Corpus](https://pdfa.org/stressful-pdf-corpus/)  | Large issue-tracker attachment corpus spanning many PDF technologies.                                                                              | Files are external-only; individual attachment rights are not uniform. The corpus warns that files may be malicious.                              | Do not vendor or execute as routine browser regression. Consider only isolated, manually approved testing with per-file rights and safety review. |
| [CC0 sample PDF corpus](https://github.com/tinytoolkit-org/pdf-sample-files)    | Deterministic synthetic samples, including a PDF truncated at 55% of its bytes.                                                                    | CC0 according to its repository documentation.                                                                                                    | Suitable for negative/refusal controls, not evidence of recovering meaningful content from authentic damaged documents.                           |

The KillerPDF repository's SOURCES.md records the Synthetic PDF Testset as CC BY-SA 4.0 and describes its OpenPreserve import as 144 CC0 files plus 89 CC BY-SA files, with 50 GovDocs files excluded for uncertain redistribution rights. Its licensing guide states that individual source licences remain in force. These distinctions must be retained in any future selection.

## Intake rules

A candidate is eligible for the repair-evaluation set only when all of the following are recorded:

1. Stable upstream URL and pinned source revision or immutable record identifier.
2. Exact file-level rights evidence and required attribution; repository-level licensing alone is insufficient.
3. SHA-256, byte count, and a stable local fixture identifier.
4. Provenance describing whether the file is an authentic damaged document, a synthetic corruption of a known-good source, or merely a document rejected by a validator.
5. Independent baseline observations from at least qpdf and one reader/parser (Poppler, MuPDF, or PDF.js), with tool versions and complete outcomes.
6. A documented corruption class and evidence that the file actually exhibits it. A JHOVE/qpdf warning is not by itself proof that the file is damaged.
7. A safety review for scripts, launch actions, embedded files, external references, extreme object/page counts, decompression bombs and parser-crash potential.
8. A known-good parent and expected content/geometry only for synthetic corruption cases. For naturally damaged documents, do not invent an expected original.
9. An explicit outcome class: recoverable, partially recoverable, intentionally unrecoverable, unsupported, or indeterminate. Preserve the distinction between application refusal and successful recovery.
10. A reviewable record of what a successful output must preserve and what cannot be verified.

Do not treat fuzz inputs, zero-byte files, truncated-at-55% samples, and deliberately malicious security fixtures as ordinary repair-success targets. Keep parser robustness/security testing separate from user-facing recovery evaluation.

## Evaluation design

Build a small, diverse, rights-cleared pilot before expanding its size. Include separate strata for:

- Cross-reference and startxref defects.
- Trailer, EOF and incremental-update damage.
- Object-offset and object-stream damage.
- Missing or truncated objects/streams.
- Page-tree, resource and content-stream structural damage.
- Valid-but-problematic files that trigger validator warnings without confirmed corruption (control group).

For every input, record whether it opens in qpdf, Poppler, MuPDF and PDF.js before repair. Run Repair only after baseline classification. Validate outputs with at least two independent readers, compare page count and page geometry, compare extracted text where meaningful, and raster-compare representative pages where a known-good parent exists. Record missing pages/content and partial recovery explicitly.

Never count "output file created", "parser opened it", or "no exception" as successful repair. A repair pass must not silently discard content or overstate restoration. Keep the original bytes unchanged and preserve source/output hashes.

## Acceptance criteria for the next implementation slice

- A manifest schema captures the intake fields above and validates required provenance, rights, hashes and classification.
- At least one item from each selected corruption stratum is independently classified before it is used as a repair target.
- Every selected file has item-level redistribution permission compatible with the repository's fixture policy, or is fetched only from its official source under an explicitly reviewed external-test arrangement.
- Security/fuzz samples are isolated from ordinary Playwright CI and never run against untrusted network resources.
- Browser regression coverage uses a tiny, deterministic, checksum-pinned subset with strict runtime and memory limits.
- Compare/Repair reports preserve the distinction between repaired, partially recovered, refused, unsupported and indeterminate inputs.
- The QA matrix and roadmap state exactly what was tested; no phase is closed based only on corpus acquisition.

## Explicit non-goals

- No production repair algorithm changes in this intake/specification slice.
- No broad "repairs damaged PDFs" marketing claim.
- No adoption of a large external corpus wholesale.
- No redistribution of GovDocs, issue-tracker attachments, or other files with unclear rights.
- No disabling or relaxing existing regression gates to accommodate new samples.

## Next actions

1. Inspect candidate source archives and manifests at pinned revisions.
2. Identify a minimal set with clear item-level rights; reject ambiguous records.
3. Acquire candidates in an isolated workflow and verify hashes before parsing.
4. Run qpdf, Poppler, MuPDF and PDF.js baselines with timeouts and record the classification.
5. Implement the manifest validator and add only approved low-risk fixtures to CI.
6. Add repair and refusal assertions according to the evidence class, then reconcile the QA matrix.

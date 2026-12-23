# OCR benchmark execution — two-engine preliminary results

**Execution date:** 23 December 2026  
**Repository commit:** `d49c38ba3d1302ded7b8f62737e900fbcf6cf5c0`  
**Workflow:**
[run 51248893924](https://github.com/leenusdarnal/pdf-utils/actions/runs/51248893924)
**Artifact:** `phase-10-ocr-benchmark-results` (artifact ID `17627247532`)  
**Artifact SHA-256:** `d0e2495b9b815301393165d3e84b2add884c11f80af88ce60305d071682e1fbf`

## Execution scope

PaddleOCR.js 0.4.2 (PP-OCRv5 English) and Tesseract.js 7.0.0
(`eng/4.0.0_best_int`) each processed the same 16 pinned, expert-transcribed
English pages from two historical-print works. The comparator verified identical
fixture IDs, source-image SHA-256 values and ground-truth SHA-256 values across
both JSONL result files. Both runs completed all 16 pages, with zero empty
outputs and zero per-page runtime errors.

This is a 23 December repeat of the earlier three-engine pilot recorded in
[the 19 December manual acceptance report]
(../../verification/phase-10-manual-acceptance.md#ocr-benchmark-pilot-three-engine-comparison).
It is an execution-level pilot, not a representative OCR acceptance corpus.
The corpus covers two works and 16 pages; it does not establish performance on
other languages, modern documents, handwriting, or the wider range of scanned
PDF layouts.

## Aggregate normalized results

Rates below are percentages. Weighted WER/CER aggregate edit counts over all
expected words/characters in the 16 pages. Macro means and medians are computed
across the 16 per-page rates. These summaries must be read with the worst-page
results; the mean alone hides severe layout-specific failures.

**Tesseract.js 7.0.0**

- Weighted WER: 7.23%; weighted CER: 2.66%.
- Mean page WER: 8.47%; mean page CER: 3.05%.
- Median page WER: 5.24%; median page CER: 1.95%.

**PaddleOCR.js 0.4.2**

- Weighted WER: 28.06%; weighted CER: 26.14%.
- Mean page WER: 32.30%; mean page CER: 26.67%.
- Median page WER: 4.65%; median page CER: 2.21%.

Tesseract's weighted normalized WER was 7.23% and weighted CER 2.66%.
PaddleOCR's corresponding rates were 28.06% and 26.14%. PaddleOCR's much lower
median than mean is caused by very poor results on the illustrated Conchologia
pages, not by uniformly poor results on every fixture.

## Worst-page and layout findings

- PaddleOCR worst normalized WER: 86.04% on `conchologia-1849-page-60`;
  worst normalized CER: 69.60% on the same page.
- Tesseract worst normalized WER: 19.21% on `conchologia-1849-page-460`;
  worst normalized CER: 11.78% on `conchologia-1849-page-80`.
- Across the four Conchologia fixtures (illustrated pages), PaddleOCR normalized
  WER ranged from 63.87% to 86.04%, and CER from 63.79% to 69.60%. Tesseract's
  normalized WER on those pages ranged from 12.99% to 19.21%, and CER from
  2.64% to 11.78%.
- The 12 Birds of Great Britain pages were materially less challenging for both
  engines. Per-page results still vary; neither average nor median is a substitute
  for a page-level review.
- Mean line-sequence error rate was 30.01% for Tesseract and 61.32% for PaddleOCR.
  This metric is sensitive to line segmentation and ordering and is not a pure
  reading-order score or an independent measure of transcription quality.

## Runtime observations

- PaddleOCR initialization: approximately 34.28 seconds; summed per-page
  inference: approximately 268.18 seconds.
- Tesseract initialization: approximately 0.31 seconds; summed per-page
  inference: approximately 53.27 seconds.

These are single CI executions and should not be treated as stable benchmarks or
hardware-independent comparisons. They are useful for identifying a major
latency difference in this execution environment only.

## Reproducibility

The artifact contains:

- `paddleocr-js.jsonl` — SHA-256
  `d7b7c7fbf3eba009876c28c368a4e138e4b106d66bec45c294a598168334006b`
- `tesseract-js.jsonl` — SHA-256
  `1691fb8c15f563d135f1bcd446c9db5f1cc9e830f0f2bfa9457e980db0250c58`

The artifact archive SHA-256 is recorded above. It was downloaded from the
workflow artifact and inspected locally. The raw JSONL files are preserved in
that artifact, not copied into the repository.

## Interpretation and next gates

1. The two-engine pilot favors Tesseract on this 16-page corpus, especially on
   illustrated pages. It does not prove that Tesseract is best for every PDF type.
2. PaddleOCR's results show a serious failure mode on illustrated page layouts;
   do not promote it as a production replacement from this run.
3. The dependent Kraken-offline job was cancelled when the PR branch was updated
   while the workflow was running. This artifact therefore contains only the
   PaddleOCR.js and Tesseract.js records.
4. The 19 December baseline already contains a completed three-engine comparison.
   A fresh exact-head run of all three engines is still required to supersede that
   baseline with the updated adapter schema and line-sequence metrics.
5. Add cross-book held-out evaluation and independent review of worst pages.
   Human transcription/reading-order review remains an external acceptance gate.

**Production decision:** Keep Tesseract as the production OCR default. No product
OCR settings, models, language defaults, dependencies or PDF text-layer behavior
are changed by these results.

# Three-engine OCR reproduction — 23 December 2026

**Workflow run:**
[run 51251677388](https://github.com/leenusdarnal/pdf-utils/actions/runs/51251677388)
**Exact benchmark commit:** `6001b2924d10e60abc60837335fc210521cf085c`  
**Artifact:** `phase-10-ocr-three-engine-results`, ID `17629802977`  
**Artifact SHA-256:** `5f492ec7e880d1e307e4f2ed958e6e1755a1d2babee68ac9af55b7f7c668a674`

## Execution verification

- PaddleOCR.js 0.4.2 / PP-OCRv5 English, Tesseract.js 7.0.0 /
  `eng/4.0.0_best_int`, and Kraken 7.2.0 / PP-OCRv6 medium multilingual
  each processed all 16 pinned expert-transcribed pages.
- The comparator completed successfully. Fixture IDs, source-image SHA-256
  values and ground-truth SHA-256 values match across all three JSONL files.
  Each engine returned 16 non-empty records with zero per-page runtime errors.
- The corpus comprises 10 pages from *Birds of Great Britain* (1907) and
  6 pages from *Conchologia Iconica* (1849). It is the same narrow two-volume
  pilot as the 19 December baseline, not a separately held-out corpus.

## Normalized WER/CER

Rates are percentages. Weighted rates aggregate edit counts over all expected
words or characters; macro mean and median are calculated from the 16 page-level
rates. Weighted and macro metrics answer different questions and should both be
reviewed alongside worst-page results.

| Engine | Weighted WER | Weighted CER | Mean page WER | Mean page CER |
| --- | ---: | ---: | ---: | ---: |
| Kraken 7.2 | 2.01% | 1.07% | 2.59% | 1.41% |
| Tesseract.js 7.0.0 | 7.23% | 2.66% | 8.47% | 3.05% |
| PaddleOCR.js 0.4.2 | 28.06% | 26.14% | 32.30% | 26.67% |

Weighted edit totals (normalized profile):

- Kraken: 118 word edits / 5,876 expected words; 304 character edits /
  28,524 expected characters.
- Tesseract: 425 word edits / 5,876 expected words; 760 character edits /
  28,524 expected characters.
- PaddleOCR: 1,649 word edits / 5,876 expected words; 7,456 character edits /
  28,524 expected characters.

Diplomatic mean WER/CER was 5.77% / 2.21% for Kraken, 12.48% / 4.32% for
Tesseract, and 34.94% / 27.48% for PaddleOCR. Weighted diplomatic WER/CER
was 5.23% / 1.86%, 10.93% / 3.87%, and 30.32% / 26.84%, respectively.

## Worst-page and line-sequence results

| Engine | Worst normalized WER | Worst normalized CER |
| --- | --- | --- |
| Kraken | 11.51%, Birds page 51 | 8.74%, Birds page 51 |
| Tesseract | 19.21%, Conchologia page 460 | 11.78%, Conchologia page 80 |
| PaddleOCR | 86.04%, Conchologia page 60 | 69.60%, Conchologia page 60 |

Mean normalized line-sequence error was 14.60% for Kraken, 30.01% for
Tesseract and 61.32% for PaddleOCR. This metric is affected by both line
segmentation and line order; it is not a pure reading-order score.

## Runtime observations

- PaddleOCR recorded a 20.60-second initialization value; summed per-page
  inference was 231.06 seconds (median 14.28 seconds per page).
- Tesseract recorded a 0.253-second initialization value; summed per-page
  inference was 45.21 seconds (median 2.78 seconds per page).
- Kraken reports per-page end-to-end command time, including process/model
  startup: mean 60.99 seconds and median 56.75 seconds.

These are measurements from one hosted CI execution. The browser engines and
offline Python CLI do not have identical runtime environments; the timings
are diagnostic and are not hardware-independent performance guarantees.

## Artifact file integrity

- `paddleocr-js.jsonl`: SHA-256
  `ab1fea3159770910383dfbed0aa81d19566e6c7720a58b3ea0efe51ee57aeea5`.
- `tesseract-js.jsonl`: SHA-256
  `7b5b4392e819d188582f40dade2ab4273f7671f53a82c67e376516d0d5dd0145`.
- `kraken.jsonl`: SHA-256
  `c02e601d5cd21df4ce8ecde2808cfbc095470377f138411e7af723aac4eb4060`.
- Kraken recognition model SHA-256:
  `15313b51ace64cbfa81f8f6ef25ad64f04e5a6fb7f7823e67b107527bc081ac9`.

The JSONL files are retained in the workflow artifact rather than duplicated
in the repository. The artifact archive digest above pins the downloaded ZIP.

## Interpretation and release boundary

Kraken again produced the lowest error rates in this 16-page sample. It is an
offline Python/PyTorch engine, not a drop-in browser replacement. Tesseract
continues to outperform PaddleOCR on this corpus overall and has much lower
worst-page error on the illustrated Conchologia pages. PaddleOCR's large
illustrated-page errors make it unsuitable for promotion based on this evidence.

This run reproduces the broad ranking in the 19 December three-engine baseline
and adds verified weighted edit totals and the updated line-sequence metric.
It does not create independent held-out evidence, expand language coverage,
prove general OCR accuracy, or certify any engine for release. Worst-page
transcriptions, reading order, segmentation, held-out works/volumes, and
desktop latency/memory still require further review.

**Production decision:** Tesseract remains the production OCR default.
No production OCR path, model, language setting, dependency, text-layer
behavior or quality threshold was changed by this benchmark.

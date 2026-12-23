# Arabic line OCR comparison — 23 December 2026

## Scope

This is a reproducible **line-crop recognition** comparison on the publisher-defined Moroccan Official Gazette (Bulletin Officiel) Arabic holdout. It contains 1,212 manually verified line-image/reference pairs. Both engines received the same image bytes and reference text. The comparison script independently checked all image SHA-256 values, ground-truth SHA-256 values, IDs and recomputed metrics before producing the report.

- Dataset: [Zenodo 10.5281/zenodo.21702529](https://doi.org/10.5281/zenodo.21702529), CC BY 4.0
- Holdout JSONL SHA-256: `c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d`
- Image archive SHA-256: `e5836edf3bba4a4b49ed6cb2018cc08fcf0f026d48605fe14a329acf6fda3f75`
- Evaluated lines: 1,212 per engine; zero failed recognition calls for either engine
- CI evidence: [Phase 10 research run 51370856929](https://github.com/leenusdarnal/pdf-utils/actions/runs/51370856929), artifact `17680554860` (SHA-256 `78246a4f51fbf5e85b683ffba68fcf989a8486fb9248adb14cba1dc3ccae1e87`)

## Engine configuration

|                   | Tesseract.js                                                       | Kraken                                                             |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Engine            | Tesseract.js 7.0.0                                                 | Kraken 7.2.0                                                       |
| Model             | `4.0.0_best_int/ara.traineddata.gz`                                | PP-OCRv6-medium/multilingual                                       |
| Model SHA-256     | `f4746c44b02342dd5b3d4f0198000f47d7c49f1a229e63e0f436c0592dcd9639` | `15313b51ace64cbfa81f8f6ef25ad64f04e5a6fb7f7823e67b107527bc081ac9` |
| Recognition input | Publisher line crops                                               | Same publisher line crops; segmentation disabled                   |
| Runtime           | Node 22.23.5, Linux x64                                            | Python 3.12.16, Linux x86_64                                       |
| Hardware mode     | CPU                                                                | CPU, FP32                                                          |

The Kraken adapter enables Unicode BiDi reordering with right-to-left base direction to align recognition output with the dataset's documented logical (memory) text order.

## Corpus-weighted results

Error rates are edit errors divided by reference units; rates are not capped at 100%.

| Metric | Tesseract diplomatic | Kraken diplomatic | Tesseract normalized | Kraken normalized |
| ------ | -------------------: | ----------------: | -------------------: | ----------------: |
| WER    | 12.35%               | 22.46%            | 12.35%               | **7.96%**         |
| CER    | 3.99%                | 6.57%             | 2.62%                | **1.63%**         |

The normalized profile applies Unicode NFC and collapses whitespace. It preserves Arabic diacritics, punctuation, tatweel and letter variants; it does not strip marks or punctuation. The diplomatic profile scores raw Unicode code points. The sizeable Kraken diplomatic-to-normalized difference shows that Unicode canonical representation materially affects this dataset's score; both profiles are retained rather than selecting only the more favorable one.

## Per-line distribution and worst cases

| Metric         | Engine    | Median | P95    | Worst line                                    |
| -------------- | --------- | -----: | -----: | --------------------------------------------- |
| Normalized WER | Tesseract | 10.53% | 40.00% | `1 (118)__page_006__region_009.png` — 133.33% |
| Normalized WER | Kraken    | 0.00%  | 33.33% | `1 (118)__page_006__region_009.png` — 100.00% |
| Normalized CER | Tesseract | 1.98%  | 9.09%  | `1 (118)__page_006__region_009.png` — 160.00% |
| Normalized CER | Kraken    | 0.00%  | 5.61%  | `1 (154)__page_005__region_014.png` — 256.25% |

The worst CER rates exceed 100% because some short lines contain long spurious punctuation runs; this is possible when insertion errors outnumber reference characters. These outliers must not be hidden by corpus averages. Both engines have severe failures on short publication-date/footer-like lines.

## Runtime

| Engine       | Total batch time | Mean per line             | Empty predictions |
| ------------ | ---------------: | ------------------------: | ----------------: |
| Tesseract.js | 99.0 s           | 81.7 ms (summary latency) | 2                 |
| Kraken       | 1,072.5 s        | 884.9 ms                  | 0                 |

On this CPU runner and this configuration, Kraken took about 10.8× as long as Tesseract. This is a line-crop diagnostic, not a target desktop or mobile performance benchmark.

## Interpretation

- Kraken has lower **normalized corpus-weighted** WER/CER and lower normalized median/P95 line error rates on this one holdout.
- Tesseract has lower **diplomatic/raw** corpus-weighted WER/CER on the same holdout. The gap between diplomatic and normalized Kraken scores makes the normalization policy particularly important.
- Neither engine is uniformly better on every line; worst-case short lines remain poor, with error rates above 100%.
- The publisher holdout is one language/domain and line-crop only. This experiment does not evaluate full-page segmentation, reading order, region association, RTL page layout, searchable-PDF text placement, diverse fonts/scans, or held-out works/volumes.
- Different model training data and transcription conventions may affect results. The dataset's manually verified references do not make this a broad independent expert acceptance exercise.

## Decision

**Do not change the production OCR default. Tesseract remains the default.** This single line-crop comparison is evidence for further investigation, not a production-quality certification or engine-promotion decision. Continue with expert-reviewed worst-line analysis, held-out works/volumes, full-page multilingual fixtures, reading-order scoring and target-runtime performance testing before any default change.

## Reproduction

The exact workflow run above uploads the full raw JSONL outputs and both summaries. To repeat the full benchmark, add the `full-arabic-ocr-benchmark` label to a pull request or manually dispatch the Phase 10 research workflow. The workflow pins the dataset and model hashes, evaluates the complete 1,212-line holdout and independently validates the two engine outputs before writing the comparison JSON and Markdown.

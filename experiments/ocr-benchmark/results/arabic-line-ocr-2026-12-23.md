# Arabic line OCR evaluation — 23 December 2026

## Run and provenance

- Workflow: [Phase 10 research run 51340620043](https://github.com/leenusdarnal/pdf-utils/actions/runs/51340620043)
- Artifact: `phase-10-arabic-line-ocr`, ID `17666560987`
- Artifact SHA-256: `570eac353267176aed600628939c2721896189b57a66cd1dd064d3972b971582`
- Corpus: Moroccan Official Gazette (Bulletin Officiel), Zenodo DOI [10.5281/zenodo.21702529](https://doi.org/10.5281/zenodo.21702529), version 1.0.0, CC BY 4.0.
- Holdout SHA-256: `c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d`
- Image archive SHA-256: `e5836edf3bba4a4b49ed6cb2018cc08fcf0f026d48605fe14a329acf6fda3f75`
- The complete publisher-defined 1,212-line holdout was evaluated. No training split was downloaded.

## Engine and runtime

| Field                | Value                                                                     |
| -------------------- | ------------------------------------------------------------------------- |
| Engine               | Tesseract.js 7.0.0                                                        |
| Language             | Arabic (`ara`)                                                            |
| Model package        | `@tesseract.js-data/ara@1.0.0`                                            |
| Model                | `4.0.0_best_int/ara.traineddata.gz`                                       |
| Model SHA-256        | `f4746c44b02342dd5b3d4f0198000f47d7c49f1a229e63e0f436c0592dcd9639`        |
| OEM / PSM            | LSTM only / single line                                                   |
| Runtime              | Node.js 22.23.5, Linux x64                                                |
| Initialization       | 146.334 ms                                                                |
| Total inference time | 97,906.784 ms                                                             |
| Per-line latency     | median 91.729 ms; p95 119.004 ms; max 140.390 ms                          |
| Sampled process RSS  | initial 62,103,552 bytes; peak 142,766,080 bytes; final 139,345,920 bytes |

RSS is sampled at 100 ms intervals and is not a peak-memory guarantee or PSS measurement.

## Corpus-weighted accuracy

All 1,212 records completed without a runtime error. Two predictions were empty.

| Metric         | Errors |    Reference units |   Rate |
| -------------- | -----: | -----------------: | -----: |
| Diplomatic WER |  1,788 |       14,476 words | 12.35% |
| Diplomatic CER |  3,502 | 87,812 code points |  3.99% |
| Normalized WER |  1,788 |       14,476 words | 12.35% |
| Normalized CER |  2,299 | 87,812 code points |  2.62% |

Normalization applies NFC and collapses Unicode whitespace only. Arabic diacritics, punctuation, tatweel and letter variants are preserved. The diplomatic score compares raw output and therefore also counts line-ending/whitespace differences.

Per-line normalized WER: median 10.53%, p95 40.00%, worst 133.33%.
Per-line normalized CER: median 1.98%, p95 9.09%, worst 160.00%.
Error rates can exceed 100% when insertions exceed the reference length.

## Worst cases

- Worst line for both CER and WER: `1 (118)__page_006__region_009.png`; 24 character edits against 15 reference characters (160% CER) and 4 word edits against 3 reference words (133.33% WER).
- Empty prediction 1: `1 (139)__page_006__region_001_line_0022.png` (15 reference characters, 3 words).
- Empty prediction 2: `1 (154)__page_001__region_008_line_0002.png` (53 reference characters, 8 words).

Highest page-level weighted normalized CER:

| Page | Lines |    WER |   CER |
| ---- | ----: | -----: | ----: |
| 012  |    18 | 18.98% | 5.47% |
| 006  |    58 | 18.27% | 4.35% |
| 009  |    50 | 16.78% | 3.62% |
| 003  |    77 | 13.18% | 3.52% |
| 005  |    68 | 17.79% | 3.47% |

## Interpretation and limitations

- This is a real-world degraded-scan **line-crop recognition** holdout, not full-page OCR. It does not evaluate page segmentation, region assignment, reading order, RTL visual presentation, searchable-PDF text placement or preservation of page geometry.
- It is a Tesseract.js Arabic baseline only. No PaddleOCR Arabic or Kraken Arabic comparison was performed, so the result does not rank engines.
- The aggregate CER is substantially lower than WER; the worst lines and two empty predictions show that the average hides severe line-level failures. The 133.33%/160% worst-line rates must not be capped or hidden.
- The run did not visually inspect the worst-page images or independently adjudicate the publisher transcriptions. The artifact contains hashes and raw text predictions, not the source images.
- Model package metadata reports MIT for the package and identifies upstream model data from the Apache-2.0 `naptha/tessdata` repository; verify the exact model contents and notices before redistributing weights.
- These results do not establish full-page Arabic OCR quality, broad multilingual quality, a release threshold, or a production-default change. Tesseract remains the production/default OCR engine.

## Raw artifact checksums

| File                            | SHA-256                                                            |
| ------------------------------- | ------------------------------------------------------------------ |
| `corpus-manifest.json`          | `e22540ec88b13dfdd08afc5b453f2236a41e52ec3b4b4b72ba96b0f95c0b34b7` |
| `arabic-tesseract-summary.json` | `0836a8256782fc4c25d9b0462300819976d11edf9844a9a592e48ccf350acdfe` |
| `arabic-tesseract-lines.jsonl`  | `d55aabe8b88fad35bc3baf9a6be51c25d86d0dd089a1188076dddeef7189cdcb` |

Preserve the corpus DOI and CC BY 4.0 attribution when using the dataset. Do not commit the source images or model weights to the application repository.

## Independent exact-input repeat — 23 December 2026

An independent second complete run was executed on the report-bearing PR head:
[Phase 10 research run 51342656264](https://github.com/leenusdarnal/pdf-utils/actions/runs/51342656264).
Artifact ID `17666037790`, SHA-256
`b792c83935904a51b5d7379987c339d52edfad2f87300aec598322fc7c7a899f`.

The repeat evaluated the same 1,212 lines with the same source-image and
ground-truth hashes, the same Tesseract.js/model versions and the same
configuration. A record-by-record comparison found **zero differences** in
image IDs, image hashes, ground-truth hashes, reference text, prediction text,
runtime error state or per-line metrics across all 1,212 records. Corpus-weighted
WER/CER, both diplomatic and normalized, all per-line median/p95/worst metrics,
the two empty predictions and the worst-line identity were exactly reproduced.

| Repeat-run metric                   |                          Value |
| ----------------------------------- | -----------------------------: |
| Runtime errors / empty predictions  |                          0 / 2 |
| Normalized weighted WER / CER       |                 12.35% / 2.62% |
| Diplomatic weighted WER / CER       |                 12.35% / 3.99% |
| Initialization                      |                      93.729 ms |
| Total elapsed                       |                  61,612.169 ms |
| Per-line latency median / p95 / max |    57.292 / 74.766 / 88.354 ms |
| Sampled peak RSS                    | 162,643,968 bytes (~155.1 MiB) |

The output files have different SHA-256 hashes because the JSONL records include
per-line timing data. The second run's summary and raw JSONL hashes are
`f645fd5cfc6db28f51cdae3f7fb0269b5eca335bd1708f68f39b221c78d447f2` and
`650ba4f00e19061a27cc98b5168e48afb71e0b6e6ff171f4e88452a93c6a9ce8`;
the corpus manifest hash is unchanged at
`e22540ec88b13dfdd08afc5b453f2236a41e52ec3b4b4b72ba96b0f95c0b34b7`.

This repeat supports deterministic predictions for this pinned runtime/model
and corpus. Runtime and sampled RSS varied between runs; these measurements
are not a target-device performance or memory acceptance test. All limitations
above remain.

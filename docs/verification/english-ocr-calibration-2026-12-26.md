# English OCR calibration — 26 December 2026

**Status:** diagnostic calibration evidence; not product-quality certification and not a production-configuration change.

## Scope and provenance

The scheduled extended browser regression [run #51930374987](https://github.com/leenusdarnal/pdf-utils/actions/runs/51930374987) completed successfully on 26 December 2026. Its deep-regression job ran the existing English Tesseract parameter experiments using Tesseract.js 7.0.0 and the pinned `eng/4.0.0_best_int` model.

The six-page comparison uses expert transcriptions from two historical English volumes in FineBooks/BHL dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`. Each page was compared across the same source image and ground-truth transcription hashes. The result is a small historical-print diagnostic sample, not a representative or independently held-out evaluation of modern English PDFs.

## Six-page configuration comparison

The table reports the unweighted mean of per-page normalized error rates. Lower is better.

| Tesseract page segmentation | Thresholding       | Mean WER  | Mean CER  | Worst WER | Worst CER |
| --------------------------- | ------------------ | --------: | --------: | --------: | --------: |
| AUTO (PSM 3)                | Otsu (method 0)    | **6.90%** | **2.99%** | 17.57%    | 9.22%     |
| SINGLE_COLUMN (PSM 4)       | Otsu (method 0)    | 18.57%    | 13.87%    | 87.39%    | 71.31%    |
| AUTO (PSM 3)                | Sauvola (method 2) | 11.97%    | 8.17%     | 49.10%    | 37.36%    |
| SINGLE_COLUMN (PSM 4)       | Sauvola (method 2) | 12.02%    | 7.73%     | 49.55%    | 34.80%    |

The AUTO + Otsu result was the strongest overall and avoided the severe single-column failure on the illustrated Conchologia page. The result supports retaining automatic layout analysis and the default Otsu-style thresholding rather than promoting a different preset from this small sample.

### AUTO + Otsu page-level results

| Source page                            | Normalized WER | Normalized CER |
| -------------------------------------- | -------------: | -------------: |
| Birds of Great Britain (1907), page 23 | 0.74%          | 0.12%          |
| Birds of Great Britain (1907), page 25 | 2.20%          | 0.55%          |
| Birds of Great Britain (1907), page 26 | 5.92%          | 1.50%          |
| Birds of Great Britain (1907), page 41 | 1.51%          | 0.51%          |
| Birds of Great Britain (1907), page 51 | 13.49%         | 9.22%          |
| Conchologia Iconica (1849), page 60    | 17.57%         | 6.06%          |

Worst-page WER was on Conchologia Iconica page 60; worst-page CER was on Birds of Great Britain page 51. Those outliers remain visible and must not be hidden by the mean.

## Interpretation

- Keep the product OCR scope English-only and the shipped Tesseract.js 7 engine/model unchanged.
- The shipped runtime already uses automatic page segmentation (PSM.AUTO). This calibration gives no evidence to replace it with single-column mode or Sauvola thresholding.
- The experiment recognizes page images directly. It does **not** measure searchable-PDF text placement, Poppler/PDF.js extraction ordering, PDF export fidelity, or quality on modern digitally-generated documents.
- Six historical pages cannot certify general English OCR accuracy. The remaining acceptance work still needs more representative modern and scanned English inputs, independently reviewed worst-page crops, searchable-PDF order checks, and realistic desktop latency/memory measurements.
- Do not add OCR engines, extra language packs, remote OCR services, or large models as a result of this calibration. No runtime parameter, dependency, asset or supported-language change is made by this report.

## Exact reproducibility details

All six images are pinned to dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`. The browser job records both source-image and expert-transcription SHA-256 values in its log. The six pairs are:

| Source page                     | Image SHA-256                                                      | Ground-truth SHA-256                                               |
| ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Birds of Great Britain, page 23 | `bf386903f3b59397c2c0cc481026c87c56e59e4c4adcbfd9cdb01105d5084933` | `5bba392fe5c87ede1698ab2fc5e37e52b5c00ed15b8c6303a1e2e8d178642bb8` |
| Birds of Great Britain, page 25 | `33ca5c531051075379dbaa1cb473a4413d9461a75b64d5cc867188ab0ff35656` | `d5f778dc011c3eed3275eed025085e98dae29ff6247f7a237f2c2142ff08df83` |
| Birds of Great Britain, page 26 | `8a2a7e7c29d32a09d6424a3e0341263046702d68e816bf729b057e6036aafbf7` | `c4d77608fd1f7515478a4c4b8d76409834e5ab23fd388347b7f21cd71bb84874` |
| Birds of Great Britain, page 41 | `4e1b7f863312cffe7cfe2a2b19a633ce19bc50a4fd56f16b2f619c4deff00e44` | `6a3009fe771a7a012de8adae948463d534b4397b39035ef1ec9061c87bd5454b` |
| Birds of Great Britain, page 51 | `66788339f782867cdb8ade53ba4eca51b51f8fbd01752a2b8c7f909f840dd5c7` | `c1157b6eeaccd3ec64ee131f3066e810d465038ef72194c4684be6423f25a106` |
| Conchologia Iconica, page 60    | `8778610ec729c70a574f358237dcc709ad14f4840ada1414c0bcb2f8a52a2cab` | `4ac6fa86afb3271cf2a9df33307c89057e29d9901f5c8f859f825b853f445593` |

The complete per-configuration/per-page metrics, model version, confidence and diagnostic output are retained in scheduled run #51930374987. No OCR fixture images or PDF content are added to the application runtime.

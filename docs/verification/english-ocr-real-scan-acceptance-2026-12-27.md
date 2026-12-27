# English OCR real-scan acceptance — 27 December 2026

**Status:** Automated acceptance coverage added; measured results must be taken from the exact-head extended browser CI run before marking the OCR quality gate complete.

## Scope and source provenance

The new deep browser regression runs the production PDF Utils searchable-OCR flow against six real, full-resolution scans with expert transcriptions. It does not call Tesseract directly as a substitute for the product path.

The scans are pinned to FineBooks dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`:

- Five pages from _Birds of Great Britain and Ireland_ (1907), BHL item 35947, held by the American Museum of Natural History Library. BHL item metadata reports `NOT_IN_COPYRIGHT`.
- One page from _Conchologia iconica_ (1849), BHL item 35904, held by the Smithsonian Libraries and Archives. BHL item metadata reports `NOT_IN_COPYRIGHT`.
- The expert transcription corpus is the IMPACT-BHL ground-truth collection, declared CC BY 3.0. The test includes attribution to IMPACT / Biodiversity Heritage Library.
- The test pins the SHA-256 of each source image and each checked-in transcription. Fixture bytes are fetched only in the extended CI test; no page images, PDFs, model files or new dependencies are added to the shipped application.

Sources:

- FineBooks, _BHL IMPACT Ground Truth_: https://huggingface.co/datasets/finebooks/bhl-impact-gt
- Dataset revision: https://huggingface.co/datasets/finebooks/bhl-impact-gt/tree/b7bda5fac0471d6d2237360abc799c6d13559465
- BHL item 35947: https://www.biodiversitylibrary.org/item/35947
- BHL item 35904: https://www.biodiversitylibrary.org/item/35904
- BHL reuse guidance: https://about.biodiversitylibrary.org/help/copyright-and-reuse/
- Attribution: IMPACT Centre of Competence & Biodiversity Heritage Library (2012), _IMPACT-BHL ground truth_ (PRImA PAGE XML, CC BY 3.0).

BHL states that reuse depends on the copyright status of each item and the applicable jurisdiction. The test relies on the item-level `NOT_IN_COPYRIGHT` metadata and does not generalize that status to other BHL material.

## What the deep regression measures

File: `e2e/searchable-ocr-real-scans.spec.ts`. It is tagged `@deep` and runs in the scheduled / manually dispatched extended browser workflow, not in every pull-request browser run.

The test creates a six-page image-only PDF from the pinned scans and submits it through the real English OCR UI. It then downloads the searchable result and checks it independently with Poppler and PDF.js.

For every page, CI emits:

- Normalized WER and CER for Poppler raw extraction and PDF.js text-item extraction.
- Worst-page WER and worst-page CER, including the exact scan names.
- Line-sequence error as a diagnostic for segmentation and reading-order changes.
- Recognized word counts and the full per-page metrics.

WER is sequence-sensitive: transposed, missing or inserted words are scored as edit errors. Measuring the output through both Poppler and PDF.js checks that the searchable PDF exposes a useful text sequence to independent readers, rather than merely proving that Tesseract recognized some words.

The benchmark also records end-to-end OCR time, milliseconds per page, pages per minute, Chromium main-thread JS heap samples, and test-runner RSS samples. The latter is a CI process-level signal, not a measurement of total device memory. The Chromium heap metric is the page renderer's main-thread JS heap; it is not a full accounting of every worker allocation or the entire browser process.

## Automated guardrails

The initial acceptance bounds intentionally allow historical-print variation and are not a product-wide accuracy promise:

| Measure                                                | Required bound |
| ------------------------------------------------------ | -------------: |
| Mean Poppler normalized WER                            |          ≤ 15% |
| Mean Poppler normalized CER                            |           ≤ 8% |
| Worst-page Poppler normalized WER                      |          ≤ 25% |
| Worst-page Poppler normalized CER                      |          ≤ 15% |
| Mean PDF.js normalized WER                             |          ≤ 15% |
| Mean PDF.js normalized CER                             |           ≤ 8% |
| Worst-page PDF.js normalized WER                       |          ≤ 25% |
| Worst-page PDF.js normalized CER                       |          ≤ 15% |
| Six-page end-to-end OCR time on the CI Chromium runner |  ≤ 240 seconds |
| Sampled Chromium main-thread JS heap, when reported    |      ≤ 768 MiB |

Line-sequence error is reported but not used as a hard gate yet because the manually transcribed source preserves typographic line breaks while OCR paragraph segmentation may merge or split lines. Word-sequence WER remains a strict reading-order gate.

## First measured production-path result

Extended browser CI run [52041601552](https://github.com/leenusdarnal/pdf-utils/actions/runs/52041601552) completed successfully on the six-page fixture. The successful retry emitted the following measurements from the actual searchable-PDF workflow:

| Page | Real scan                                        | Normalized WER | Normalized CER | Line-sequence error |
| ---: | ------------------------------------------------ | -------------: | -------------: | ------------------: |
|    1 | Birds of Great Britain and Ireland (1907), p. 23 |          0.74% |          0.12% |               7.32% |
|    2 | Birds of Great Britain and Ireland (1907), p. 25 |          2.20% |          0.55% |              26.47% |
|    3 | Birds of Great Britain and Ireland (1907), p. 26 |          5.92% |          1.50% |              46.43% |
|    4 | Birds of Great Britain and Ireland (1907), p. 41 |          1.51% |          0.51% |              15.00% |
|    5 | Birds of Great Britain and Ireland (1907), p. 51 |         13.49% |          9.22% |              40.00% |
|    6 | Conchologia iconica (1849), p. 60                |         17.57% |          6.06% |              39.71% |

Poppler and PDF.js reported identical text and identical metrics for all six pages.

- Mean normalized WER: **6.90%**.
- Mean normalized CER: **2.99%**.
- Worst-page WER: **17.57%**, _Conchologia iconica_ (1849), page 60.
- Worst-page CER: **9.22%**, _Birds of Great Britain and Ireland_ (1907), page 51.
- Worst line-sequence error: **46.43%**, _Birds of Great Britain and Ireland_ (1907), page 26.
- End-to-end six-page OCR time: **21.055 seconds** (about **3.51 seconds/page**, **17.1 pages/minute**) on the GitHub-hosted Chromium runner.
- Sampled runner RSS peak: **450.5 MiB**; reported sampled growth rounded to **0 MiB**.
- Chromium main-thread JS heap: **23.8 MiB** before, **45.9 MiB** sampled peak, **27.6 MiB** after.

The line-sequence diagnostic is materially worse than WER/CER on several pages. Word-sequence accuracy and extraction order are preserved between the two independent readers, but line segmentation and line-boundary fidelity are not yet strong enough to claim reliable layout reconstruction. Keep the product promise to searchable text, not exact visual/paragraph reconstruction.

**Flakiness note:** the first Playwright attempt did not complete within its 600-second test timeout; the automatic retry completed and produced the measurements above. The test now uses a 240-second overall timeout, a 180-second OCR-ready wait, and best-effort CDP cleanup so a future stall fails faster without masking the original timeout. This is a test-harness reliability issue still to be watched; the successful retry does not erase the first-attempt timeout.

These figures satisfy the current six-page historical-corpus thresholds, but the corpus is still only six pages from two nineteenth-/early-twentieth-century books. It does not satisfy the separate modern English scan acceptance requirement.

## Interpretation and known limits

This is a reproducible real-scan quality regression with multiple pages and two distinct historical books. It is materially stronger than the prior one-page BHL product-path test and synthetic-only layout test, but it is not a statistically representative sample of modern office scans, low-quality mobile captures, faint thermal receipts, handwriting, or every multi-column layout.

The historical six-page calibration previously measured AUTO + Otsu means of 6.90% WER / 2.99% CER, with worst-page WER 17.57% and worst-page CER 9.22%. Those direct-recognition results are diagnostic context, not substitutes for the new searchable-PDF output measurements.

Keep the product implementation unchanged unless the new results identify a reproducible defect. The product remains English-only, Tesseract.js 7 with the pinned `eng/4.0.0_best_int` model, one lazily loaded local worker, sequential page processing, bounded canvases, and deterministic cleanup. Do not add another OCR engine, language model, remote service, or runtime dependency to improve this benchmark.

## Modern receipt corpus privacy disposition

The ICDAR 2019 SROIE dataset was investigated as a candidate for modern receipt coverage. The sample metadata and word annotations contain names, addresses, telephone numbers, email addresses, cashier/customer fields, invoice references and payment-related details. Some fields are masked, but the corpus does not guarantee removal of personal or commercially sensitive information. The attempted browser image preview did not return a usable image for independent visual screening.

**Decision:** do not copy raw SROIE images or their unredacted annotations into this public repository or CI. A safe future use would require a dedicated privacy-preserving fixture-preparation process: redact identifying regions in the image, remove the corresponding annotation tokens, validate remaining word boxes and reading order against the redacted image, and pin the exact dataset revision and file hashes. Until that work exists, SROIE is not acceptance evidence and must not be treated as a release gate.

The current privacy-safe regression coverage is:

- synthetic English single-column, table and small-text layouts with exact generated ground truth;
- a three-page external CC0 scanned PDF fixture;
- six full-resolution historical scans with pinned expert transcriptions and item-level public-domain metadata.

The controlled fixtures establish reproducible regressions, not statistical coverage of modern receipts, handwriting, all scan qualities or all document layouts.

**Close-out record:** the six-page historical production-path acceptance passed on PR #265 exact head `93b99d40d4b81929c1f7367a794ba2ebaf6f17c0` (extended run [#52045875475](https://github.com/leenusdarnal/pdf-utils/actions/runs/52045875475); standard CI [#52045875468](https://github.com/leenusdarnal/pdf-utils/actions/runs/52045875468)). PR #265 merged to main as `41372e716d68909064386ef642640afe98105e4f`. This closes the automated historical-scan regression for the current English-only product scope; it does not certify broad modern-document accuracy.

## Expanded sixteen-page historical English acceptance

The expanded regression in PR #268 carries the production searchable-PDF OCR path across sixteen SHA-256-pinned full-page scans from two FineBooks/BHL works: twelve pages from _Birds of Great Britain and Ireland_ (1907) and four illustrated pages from _Conchologia Iconica_ (1849). It reuses existing ground-truth text already present in the repository; no OCR images or receipt data are added to the product bundle.

The test compares extraction independently through Poppler and PDF.js. It records per-page normalized WER/CER, worst-page identities, line-sequence diagnostics, elapsed time, throughput, sampled runner RSS and Chromium main-thread heap, and asserts that the monitored processing path makes no external requests. Its guardrails are mean WER ≤15%, mean CER ≤8%, worst-page WER ≤25%, worst-page CER ≤15% for each reader, and OCR elapsed time ≤240 seconds. The Playwright test timeout is 360 seconds and the extended workflow job timeout is 15 minutes.

**Status:** passed on PR #266 exact head `5f9a743d3c70dc046b210165de97444ff1358026`, extended run [#52047871666](https://github.com/leenusdarnal/pdf-utils/actions/runs/52047871666). The mainline rerun passed on PR #268 exact head `8ae6766b24d30c7c2160c7665b69fe185bd00f80`, extended run [#52049520571](https://github.com/leenusdarnal/pdf-utils/actions/runs/52049520571), using a prebuilt production preview. The test passed on its first attempt with no retries.

### Measured searchable-PDF output

Poppler and PDF.js returned identical extracted text and identical per-page metrics for all sixteen pages.

- Mean normalized WER: **8.47%**.
- Mean normalized CER: **3.05%**.
- Worst-page WER: **19.21%**, _Conchologia iconica_ (1849), page 460.
- Worst-page CER: **11.78%**, _Conchologia iconica_ (1849), page 80.
- Mean line-sequence error: **30.01%**; worst **46.43%**, _Birds of Great Britain and Ireland_ (1907), page 26.
- End-to-end OCR time: **52.113 seconds** (**3.257 seconds/page**, **18.42 pages/minute**) on the GitHub-hosted Chromium runner.
- Sampled runner RSS peak: **544.0 MiB**; sampled peak growth: **19.5 MiB**.
- Chromium main-thread JS heap: **226.4 MiB** before, **251.8 MiB** sampled peak, **50.6 MiB** after.

| Page | Scan                         |    WER |    CER | Line-sequence error |
| ---: | ---------------------------- | -----: | -----: | ------------------: |
|    1 | Birds (1907), page 19        |  4.57% |  2.40% |              34.78% |
|    2 | Birds (1907), page 23        |  0.74% |  0.12% |               7.32% |
|    3 | Birds (1907), page 25        |  2.20% |  0.55% |              26.47% |
|    4 | Birds (1907), page 26        |  5.92% |  1.50% |              46.43% |
|    5 | Birds (1907), page 36        |  0.71% |  0.25% |              15.00% |
|    6 | Birds (1907), page 41        |  1.51% |  0.51% |              15.00% |
|    7 | Birds (1907), page 51        | 13.49% |  9.22% |              40.00% |
|    8 | Birds (1907), page 76        |  2.47% |  0.60% |              22.22% |
|    9 | Birds (1907), page 261       |  0.57% |  0.13% |              12.50% |
|   10 | Birds (1907), page 301       |  3.45% |  0.84% |              21.21% |
|   11 | Conchologia (1849), page 20  | 12.99% |  2.64% |              31.82% |
|   12 | Conchologia (1849), page 60  | 17.57% |  6.06% |              39.71% |
|   13 | Conchologia (1849), page 80  | 18.32% | 11.78% |              46.15% |
|   14 | Conchologia (1849), page 160 | 17.68% |  4.38% |              44.44% |
|   15 | Conchologia (1849), page 260 | 14.05% |  2.84% |              36.84% |
|   16 | Conchologia (1849), page 460 | 19.21% |  4.97% |              40.32% |

The WER/CER means and worst-page results meet the predeclared guardrails (mean WER ≤15%, mean CER ≤8%, worst WER ≤25%, worst CER ≤15%) for both readers. OCR elapsed time of 52.264 seconds is below the 240-second limit. The browser heap peak is below the 768 MiB ceiling. The network monitor recorded no external requests from the OCR operation.

**Reliability note:** the earlier dev-server run [#52047871666](https://github.com/leenusdarnal/pdf-utils/actions/runs/52047871666) had a first-attempt timeout because the lazy OCR component remained on its loading placeholder; its automatic retry passed. PR #268 moved the acceptance onto a prebuilt production preview and added explicit waits for the Searchable OCR heading, upload prompt and attached file input. The exact-head production-preview run [#52049520571](https://github.com/leenusdarnal/pdf-utils/actions/runs/52049520571) passed on the **first attempt**, with no retry or cold-load timeout.

### Interpretation

The WER/CER results are strong for this fixed historical corpus, but the line-sequence error shows that OCR does not reconstruct exact paragraph and line layout reliably on illustrated pages. The product promise remains searchable/copyable text, not faithful visual or semantic layout reconstruction. These two historical books do not certify modern office documents, low-quality thermal receipts, handwriting, all mobile captures or every English layout.

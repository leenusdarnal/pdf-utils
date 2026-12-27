# English OCR real-scan acceptance — 27 December 2026

**Status:** Automated acceptance coverage added; measured results must be taken from the exact-head extended browser CI run before marking the OCR quality gate complete.

## Scope and source provenance

The new deep browser regression runs the production PDF Utils searchable-OCR flow against six real, full-resolution scans with expert transcriptions. It does not call Tesseract directly as a substitute for the product path.

The scans are pinned to FineBooks dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`:

- Five pages from *Birds of Great Britain and Ireland* (1907), BHL item 35947, held by the American Museum of Natural History Library. BHL item metadata reports `NOT_IN_COPYRIGHT`.
- One page from *Conchologia iconica* (1849), BHL item 35904, held by the Smithsonian Libraries and Archives. BHL item metadata reports `NOT_IN_COPYRIGHT`.
- The expert transcription corpus is the IMPACT-BHL ground-truth collection, declared CC BY 3.0. The test includes attribution to IMPACT / Biodiversity Heritage Library.
- The test pins the SHA-256 of each source image and each checked-in transcription. Fixture bytes are fetched only in the extended CI test; no page images, PDFs, model files or new dependencies are added to the shipped application.

Sources:

- FineBooks, *BHL IMPACT Ground Truth*: https://huggingface.co/datasets/finebooks/bhl-impact-gt
- Dataset revision: https://huggingface.co/datasets/finebooks/bhl-impact-gt/tree/b7bda5fac0471d6d2237360abc799c6d13559465
- BHL item 35947: https://www.biodiversitylibrary.org/item/35947
- BHL item 35904: https://www.biodiversitylibrary.org/item/35904
- BHL reuse guidance: https://about.biodiversitylibrary.org/help/copyright-and-reuse/
- Attribution: IMPACT Centre of Competence & Biodiversity Heritage Library (2012), *IMPACT-BHL ground truth* (PRImA PAGE XML, CC BY 3.0).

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

| Measure                                                 | Required bound |
| ------------------------------------------------------- | --------------: |
| Mean Poppler normalized WER                             | ≤ 15%           |
| Mean Poppler normalized CER                             | ≤ 8%            |
| Worst-page Poppler normalized WER                       | ≤ 25%           |
| Worst-page Poppler normalized CER                       | ≤ 15%           |
| Mean PDF.js normalized WER                              | ≤ 15%           |
| Mean PDF.js normalized CER                              | ≤ 8%            |
| Worst-page PDF.js normalized WER                        | ≤ 25%           |
| Worst-page PDF.js normalized CER                        | ≤ 15%           |
| Six-page end-to-end OCR time on the CI Chromium runner  | ≤ 240 seconds   |
| Sampled Chromium main-thread JS heap, when reported     | ≤ 768 MiB       |

Line-sequence error is reported but not used as a hard gate yet because the manually transcribed source preserves typographic line breaks while OCR paragraph segmentation may merge or split lines. Word-sequence WER remains a strict reading-order gate.

## Interpretation and known limits

This is a reproducible real-scan quality regression with multiple pages and two distinct historical books. It is materially stronger than the prior one-page BHL product-path test and synthetic-only layout test, but it is not a statistically representative sample of modern office scans, low-quality mobile captures, faint thermal receipts, handwriting, or every multi-column layout.

The historical six-page calibration previously measured AUTO + Otsu means of 6.90% WER / 2.99% CER, with worst-page WER 17.57% and worst-page CER 9.22%. Those direct-recognition results are diagnostic context, not substitutes for the new searchable-PDF output measurements.

Keep the product implementation unchanged unless the new results identify a reproducible defect. The product remains English-only, Tesseract.js 7 with the pinned `eng/4.0.0_best_int` model, one lazily loaded local worker, sequential page processing, bounded canvases, and deterministic cleanup. Do not add another OCR engine, language model, remote service, or runtime dependency to improve this benchmark.

**Close-out rule:** add the exact extended-CI run link and measured aggregate / worst-page / reading-order / performance values here only after the test passes on its exact PR head. If a guardrail fails, diagnose the underlying output or resource issue and adjust production code only when evidence supports the change.

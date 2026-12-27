# English OCR real-scan acceptance — 27 December 2026

**Status:** Six-page production-path acceptance passed on PR #265. PR #266 expands the production searchable-PDF acceptance to sixteen pinned English scans and adds an awaited cancellation-cleanup regression. The sixteen-page result must pass on its exact PR head before the expanded quality gate can be marked complete.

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

## Expanded sixteen-page English corpus

PR [#266](https://github.com/leenusdarnal/pdf-utils/pull/266) expands the same production-path test to all sixteen expert-transcribed English pages in the existing FineBooks/BHL pilot: twelve pages from *Birds of Great Britain and Ireland* (1907) and four illustrated pages from *Conchologia Iconica* (1849). This is not an independent held-out corpus, but it increases page coverage, includes long running text and illustrated layouts, and preserves exact source-image and transcription SHA-256 checks.

The 16-page direct-recognition pilot (separate from the searchable-PDF product path) recorded Tesseract.js 7.0.0 weighted normalized WER 7.23%, weighted CER 2.66%, macro mean page WER 8.47%, macro mean page CER 3.05%, worst page WER 19.21% on Conchologia page 460, and worst page CER 11.78% on Conchologia page 80. Its mean line-sequence diagnostic was 30.01%. These research results justify retaining the current English Tesseract configuration for this limited corpus, but must not be substituted for the PR #266 production-path Poppler/PDF.js results.

The 16-page product-path acceptance retains conservative bounds: mean normalized WER ≤15%, mean CER ≤8%, worst-page WER ≤25%, worst-page CER ≤15% for both Poppler and PDF.js, and elapsed OCR ≤360 seconds. It reports each page's metrics and the worst-page identity. The six-page measurements above remain a separate historical baseline, not the new expanded result.

## Interpretation and known limits

This is a reproducible real-scan quality regression with multiple pages and two distinct historical books. It is materially stronger than the prior one-page BHL product-path test and synthetic-only layout test, but it is not a statistically representative sample of modern office scans, low-quality mobile captures, faint thermal receipts, handwriting, or every multi-column layout.

The historical six-page calibration previously measured AUTO + Otsu means of 6.90% WER / 2.99% CER, with worst-page WER 17.57% and worst-page CER 9.22%. Those direct-recognition results are diagnostic context, not substitutes for the new searchable-PDF output measurements.

Keep the product implementation unchanged unless the new results identify a reproducible defect. The product remains English-only, Tesseract.js 7 with the pinned `eng/4.0.0_best_int` model, one lazily loaded local worker, sequential page processing, bounded canvases, and deterministic cleanup. Do not add another OCR engine, language model, remote service, or runtime dependency to improve this benchmark.

## Modern English receipt corpus review

ICDAR 2019 SROIE was investigated as a possible modern English receipt corpus. Its public test rows expose word-level transcripts and bounding boxes, but the inspected examples and annotations also contain cashier/customer names, telephone numbers, email addresses, business addresses, invoice identifiers and bank/payment details. A dataset-level CC BY 4.0 declaration does not remove privacy concerns in the source content. No SROIE images or raw annotations are imported into this repository or CI.

- Dataset card: https://huggingface.co/datasets/jsdnrs/ICDAR2019-SROIE
- Source repository: https://github.com/jsdnrs/ICDAR2019-SROIE
- Original challenge: https://rrc.cvc.uab.es/?ch=13
- Paper: Huang et al., _ICDAR2019 Competition on Scanned Receipt OCR and Information Extraction_ (2019), DOI 10.1109/ICDAR.2019.00244.

A future modern-scan benchmark needs a privacy-reviewed, rights-cleared, manually inspected subset with deterministic redaction of names, contact details, account/payment information and unique identifiers; ground truth must be regenerated against the redacted image and reading order independently reviewed. Until such fixtures exist, modern receipt/office scan accuracy remains an explicit limitation, not a passed acceptance claim.

**Close-out rule:** add the exact extended-CI run link and measured aggregate / worst-page / reading-order / performance values here only after the test passes on its exact PR head. If a guardrail fails, diagnose the underlying output or resource issue and adjust production code only when evidence supports the change.

# Phase 10 OCR engine evaluation plan

**Current product decision (24 December 2026):** English-only OCR using the existing Tesseract.js 7 production path. Keep the pinned `eng/4.0.0_best_int` model, one lazy-loaded LSTM-only worker, browser-local processing and one-page-at-a-time rendering. Do not add PaddleOCR, Kraken, ONNX Runtime, another production engine or additional language models. Historical comparison reports below are retained as research evidence only; they do not define supported product languages or justify expanding runtime dependencies.

**Lightweight runtime profile:** worker and language data load only when OCR is actually requested; a single worker is reused for the document and terminated on completion/cancellation; pages are rendered and recognized sequentially; existing selectable-text pages are skipped; temporary canvases are capped at 6,144 px per side and 16 million pixels; the output is a line-positioned invisible text layer. Build assets include only the three Tesseract.js 7 LSTM-compatible WASM bundles required for browser SIMD capability selection.

**Measured asset footprint (clean CI build):** the pinned `tesseract.js-core@7.0.0` package contains 18 core artifacts totaling 45,244,609 bytes. The production asset script copies only the three LSTM-only browser bundles (11,701,723 bytes total), removing 33,542,886 bytes (74.1%) from the copied core-asset footprint. The complete generated OCR asset set measured 14,765,903 bytes including the worker and English model. This is a deployment-artifact reduction, not a 74.1% reduction in an individual user's first OCR download: Tesseract.js selects and loads only one compatible core bundle for the browser, and OCR stays outside the initial app load.

## Why this evaluation is needed

**Repository baseline pinned for this evaluation:** `tesseract.js` 7.0.0 with the `eng` `4.0.0_best_int` model package. Benchmark reports must distinguish the JS wrapper version from the underlying language-data model version.

The earlier six-page FineBooks/BHL experiment showed that tuning on one scan is not sufficient. The nine-page figures are retained as historical pilot evidence only; they have been superseded for current comparison by the 16-page exact-head run documented below. The expanded run uses PaddleOCR.js 0.4.2 (PP-OCRv5/en), Tesseract.js 7.0.0 (eng/4.0.0_best_int), and offline Kraken 7.2 / PP-OCRv6 medium multilingual against identical source scans and expert-transcription hashes. Do not combine the nine-page and 16-page figures or treat either small sample as a general OCR certification. Kraken timing remains end-to-end CLI duration, including process/model startup, and is not directly comparable to browser inference-only timings.

## Candidate assessment

| Candidate                                | Browser feasibility                                                                                                                   | Historical-print relevance                                                                                          | Current disposition                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Tesseract.js 7 + existing English model  | Proven in this application using WebAssembly and a dedicated worker                                                                   | Strong reproducible baseline; current corpus has material page-level outliers                                       | Keep as baseline; do not change production parameters from a single-page win                 |
| PaddleOCR.js (`@paddleocr/paddleocr-js`) | Official PaddleOCR browser SDK. Supports browser inference, worker mode, ONNX Runtime Web WASM backend, and PP-OCRv5 model selection. | Modern detector/recognizer and layout pipeline; historical English performance on our scans is unknown              | **Prototype completed; not promoted after poor 16-page accuracy**                            |
| Kraken                                   | Python/PyTorch toolkit, not a drop-in browser library                                                                                 | Strongest accuracy in the 16-page pilot (2.59% normalized WER / 1.41% CER); worst page still 11.51% WER / 8.74% CER | **Offline research candidate; expand corpus before any promotion**                           |
| OCR4all / Calamari                       | Desktop/server-oriented workflow                                                                                                      | Published historical-print workflows and high-quality results with training/manual correction                       | Optional offline comparator if Kraken does not cover the source typography                   |
| OCRmyPDF / Tesseract CLI                 | Server/desktop workflow                                                                                                               | Useful independent searchable-PDF reference; not a browser engine                                                   | Use for cross-checks, not a client-side replacement                                          |
| Vision-language OCR                      | Usually remote or multi-billion-parameter local models                                                                                | Promising in selected historical-document studies                                                                   | Out of scope for the privacy-first local default; optional separately consented service only |

### PaddleOCR.js implementation facts

The official browser deployment guide documents `@paddleocr/paddleocr-js`, the `PaddleOCR.create()` API, model selection by language and OCR version, custom model assets, worker mode, and ONNX Runtime Web configuration. The SDK exposes recognized line polygons/text/scores and per-call detection/recognition timing. This is enough to justify a small isolated prototype; it does **not** prove the package/model combination is fast, small, accurate, or compatible with this app's supported browsers.

The current browser SDK guide demonstrates PP-OCRv5 and documents a WASM backend; the broader PaddleOCR documentation also describes newer model generations. Treat the SDK-supported model list and the pinned English model artifacts as the source of truth for the prototype. Do not assume that a model available in the Python package is automatically supported by the browser SDK. Model and dictionary licenses must be checked at the exact artifact revision.\n\nBefore adding the dependency to production:

- Pin the exact SDK, ONNX Runtime Web and model artifact versions.
- Verify the SDK package and each downloaded model/dictionary license independently.
- Record model file sizes and SHA-256 checksums; do not rely on unpinned remote model URLs.
- Test WASM SIMD/thread requirements, cross-origin isolation requirements (if any), CSP, CORS, offline caching, worker startup, memory peaks, and browser support.
- Ensure the model files can be self-hosted under the application's base path and GitHub Pages deployment.
- Confirm that line polygons can be mapped to the PDF page coordinate system without changing the existing source-page geometry.
- Check whether the SDK supports the chosen English model explicitly; do not infer this from a Chinese-language quick-start example.

## Existing evidence and literature caveats

The literature review found:

- Historical-print studies describe Kraken as suitable for specialized typefaces and ligatures, and show that engines can be complementary rather than universally ranked. One 19th-century commentary comparison reported a small Tesseract advantage on Latin-dominant text and a larger Kraken advantage on polytonic Greek.
- A 2025 early-print study reported a Kraken + ByT5 pipeline reducing CER on 15th-century incunabula, while more labor-intensive fine-tuned approaches performed better. This does not predict performance on the FineBooks/BHL English scans.
- PaddleOCR's technical reports use their own evaluation sets and document benchmarks; those scores are not directly comparable to this repository's expert transcriptions.
- Reading order is a separate axis from recognition. WER/CER alone can hide column-order errors. Evaluate block/line sequence in addition to character and word edit rates.
- Post-OCR language-model correction has mixed published results and can damage already-correct text. Do not enable it as an automatic correction step without controlled evaluation and an undoable, clearly labelled workflow.

## Reproducible evaluation protocol

### Corpus

Use the existing expert-transcribed FineBooks/BHL fixtures as the initial fixed test set:

- 1907 _Birds of Great Britain_ pages 19, 23, 25, 26, 36, 41, 51, 76, 261 and 301.
- 1849 _Conchologia Iconica_ pages 20, 60, 80, 160, 260 and 460.

The expanded corpus contains 16 English pages. Seven added transcriptions are stored verbatim in `e2e/fixtures/finebooks-gt/`; the manifest records the source PageIDs and barcodes. All pages are pinned to FineBooks/BHL dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`. This remains a narrow two-volume English sample, not a representative or held-out evaluation of the full 2,165-page, four-language dataset. Do not claim independent held-out performance: a separately reserved and untouched test split has not yet been established. Further expansion must record source-image and ground-truth provenance, licenses, dimensions and SHA-256 hashes, and stratify by print era/typeface, layout, image degradation, orientation, illustrations and unusual glyphs/ligatures.

### Fair engine comparison

1. Run all engines on identical source image bytes and page dimensions.
2. Preserve an untuned/off-the-shelf baseline for each engine. Any tuned run must be separately labelled and must not replace the baseline.
3. Record exact engine, SDK, model, runtime and preprocessing versions; model checksums; browser/OS/device; execution backend; warm/cold cache state; and all parameters.
4. Compare raw OCR output before any post-correction.
5. Measure diplomatic and normalized WER/CER using the repository's existing accuracy implementation. Report corpus mean, median, per-page values, worst-page values, and confidence intervals or page-bootstrap ranges where appropriate.
6. Add reading-order evaluation: compare recognized line order with ground-truth line/block order using a documented sequence or successor-edge metric. Keep this separate from WER/CER.
7. Measure cold-start and warm inference latency, model download bytes, peak browser-process RSS where available, JS heap, and worker cleanup after one page and multi-page batches.
8. Export searchable PDFs through a common adapter and validate with Poppler `pdfinfo` / `pdftotext`, PDF.js text extraction, and raster comparison. Check text order, coordinates, invisible rendering, page geometry, and source immutability.
9. Repeat on Chromium, Firefox and WebKit where the runtime supports them. Record unsupported backends as explicit limitations, not silent fallbacks.

### Promotion gates

A candidate must:

- Improve aggregate normalized and diplomatic CER/WER over the existing baseline without a material regression on any corpus stratum or worst-page threshold.
- Preserve reading order at least as well as the current output.
- Produce a valid searchable PDF that passes independent-reader checks.
- Meet agreed cold-start, page latency, model download, memory and cleanup budgets on representative desktop and mobile hardware.
- Pass the full existing formatting, quality, browser and deployment workflows at the exact PR head.

No production engine or default change is authorized by this research alone.

## Immediate implementation sequence

1. Build an isolated PaddleOCR.js proof-of-concept branch with no change to the production OCR path.
2. Pin a self-hosted English mobile detection/recognition model pair and record licenses, sizes and hashes.
3. Add a benchmark adapter that emits the same structured metrics as the existing Tesseract experiments.
4. Run the fixed corpus and report per-page accuracy, line order, latency and memory.
5. **Completed:** compare PaddleOCR.js against Tesseract.js on the same 16 pages and include Kraken as an offline comparator. Paddle failed the accuracy gate; retain Tesseract as the baseline, not as release-certified.
6. **Completed:** execute all three engines on the expanded 16-page corpus in exact-head CI and retain the JSONL artifact. **Completed:** add a normalized line-sequence diagnostic to all three adapters. **Outstanding:** independently review worst-page failures, create a separately held-out split, add a human-reviewed reading-order evaluation distinct from line segmentation, and measure target-device memory/latency before any production decision.

## Latest exact-head 16-page results (19 December 2026)

The 16-page exact-head run completed successfully in CI run **50419552457**, artifact **17282113559** (phase-10-ocr-three-engine-results). All three JSONL files contain 16 records and the comparison validator checks identical fixture IDs, image SHA-256 hashes and ground-truth SHA-256 hashes before computing comparisons.

| Metric (unweighted mean of 16 page scores) | Kraken 7.2 / PP-OCRv6 medium multilingual | Tesseract.js 7.0.0 / eng best_int | PaddleOCR.js 0.4.2 / PP-OCRv5 en |
| ------------------------------------------ | ----------------------------------------: | --------------------------------: | -------------------------------: |
| Normalized WER                             |                                     2.59% |                             8.47% |                           32.30% |
| Normalized CER                             |                                     1.41% |                             3.05% |                           26.67% |
| Diplomatic WER                             |                                     5.77% |                            12.48% |                           34.94% |
| Diplomatic CER                             |                                     2.21% |                             4.32% |                           27.48% |

| Engine       | Worst normalized WER / CER | Worst page                     |
| ------------ | -------------------------: | ------------------------------ |
| Kraken       |             11.51% / 8.74% | Birds of Great Britain page 51 |
| Tesseract.js |             19.21% / 4.97% | Conchologia Iconica page 460   |
| PaddleOCR.js |            86.04% / 69.60% | Conchologia Iconica page 60    |

PaddleOCR.js has a median normalized WER/CER of 4.65% / 2.21%, but its mean and worst-page scores are dominated by severe failures on illustrated Conchologia pages. This is why median or mean alone is insufficient. Kraken remains best on this small sample, but its offline Python/PyTorch runtime is not a browser replacement. Kraken end-to-end command timing (including process/model startup) averages 85.43 seconds per page (median 79.15 seconds); initialization and pure inference timings are not separately measured. These timings are not directly comparable to browser-engine inference timings.

The corpus is still only 16 English pages from two volumes. It is not a statistically representative sample, and a separately reserved held-out test set has not yet been established. WER/CER do not measure reading order. No production engine/default change is authorized. The current production baseline is retained for continuity, not certified as release-ready.

## References

- PaddleOCR browser deployment guide: https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/inference_deployment/cross_platform/browser.en.md
- PaddleOCR.js SDK documentation: https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js
- PaddleOCR 3.0 technical report: https://arxiv.org/abs/2507.05595
- Kraken project and model tooling: https://github.com/mittagessen/kraken
- Kraken 7.1 release and historical model benchmark table: https://github.com/mittagessen/kraken/releases/tag/v7.1
- OCR4all historical-print workflow: https://doi.org/10.3390/app9224853
- Kraken + ByT5 early-print evaluation: https://doi.org/10.3390/electronics14153083
- 19th-century commentary OCR comparison: https://doi.org/10.1145/3476887.3476911
- Survey of post-OCR processing: https://doi.org/10.1145/3453476
- Reading-order inference for complex layouts: https://doi.org/10.1007/978-3-032-36207-0_18

---

Research is decision support, not an accuracy claim. The results must be reproduced against this repository's own fixtures before any implementation decision is promoted.

Evaluation scope: documentation and test planning only; no runtime behavior or production OCR defaults are changed by this PR.

## External OCR ground-truth tracks — research update (21 December 2026)

The current 16-page FineBooks/BHL corpus remains a pilot only. External data must be added as distinct tracks with dataset-specific rights, annotation granularity and document-level splits. Do not combine line-crop datasets with full-page results in one WER/CER aggregate.

### Candidate datasets and acquisition rules

| Dataset                                                                                         | Verified coverage and annotations                                                                                                                                                                                                           | Stated rights / files                                                                                                                                                                                                     | Intended track and caveats                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [BnL Historical Newspapers Ground Truth Packs](https://data.bnl.lu/data/historical-newspapers/) | Pre-1878 Luxembourg newspaper material; German, French and Luxembourgish; 33,000 double-keyed corrected text lines (19,000 Antiqua, 14,000 Fraktur) and 1,700 raw uncropped text blocks paired with ALTO                                    | BnL states Public Domain / CC0. Ground-truth and raw packs are separate ZIP downloads from the dataset page.                                                                                                              | Line recognition and line-segmentation tracks. The line pack is not a page-level held-out set; split by source issue/title and inspect metadata before fixing an untouched test split. Do not infer complete reading-order annotations from line crops.                                                                                                            |
| [KB IMPACT ground truth](https://lab.kb.nl/dataset/ground-truth-impact-project)                 | Dutch: 2,055 book pages (1630–1796), 1,024 newspaper pages (1618–1885), 1,179 parliamentary pages (1814–1945), plus 205 radio-bulletin pages. TIFF master images with corresponding PAGE XML text/layout ground truth; ALTO is also listed. | KB states Public Domain / CC0. Book TIFF archive is 15.1 GB, newspapers 16.7 GB; XML archives are small. A metadata spreadsheet maps files to records.                                                                    | Strong candidate for page-level historical OCR/layout. Do not download whole TIFF archives by default. Select a bounded source-group subset through the metadata spreadsheet; check test-batch pages that may not link to live source items and verify each image/XML pair. Inspect PAGE XML to confirm reading-order and line annotation coverage before scoring. |
| [Berlin State Library Historical Newspapers Ground Truth](https://zenodo.org/records/2583866)   | 50 German historical newspaper pages with PAGE XML, full-resolution TIF, binarized TIF and associated OCR. gt_page.zip is 813.9 kB; img_full.zip is 31.0 MB.                                                                                | Zenodo item states CC0-1.0; item file MD5 values are published on the record.                                                                                                                                             | Small independent page-layout/reading-order candidate. Before treating it as line ground truth, inspect the original PAGE XML: a derived evaluation card reports region-level order and zero TextLine elements, so line-recognition and baseline scoring are not assumed.                                                                                          |
| [Moroccan Official Gazette Arabic line corpus](https://zenodo.org/records/21702529)             | 12,890 Arabic line crops from scanned Gazette issues with manually verified UTF-8 JSONL transcriptions. The publisher-defined real_holdout_test.jsonl contains 1,212 lines; its filenames must be excluded from training.                   | Zenodo states CC BY 4.0. images.zip 145.7 MB (MD5 92a23fa2b77a04ada35812cb34c83cc7); merged.jsonl 2.5 MB (MD5 99071657c9b295b87cefacc96fdeae30); real_holdout_test.jsonl 242.9 kB (MD5 5dcc7d21a062b98d9401824577ba28ce). | Separate Arabic line-recognition track only; it does not measure page segmentation, page reading order or searchable-PDF output. Preserve the provided holdout exactly.                                                                                                                                                                                            |
| [OCR-D-LAYOUT-GT-DTA](https://zenodo.org/records/19348674)                                      | 5,944 German historical pages. For 4,413 DTA pages, PAGE XML supplies regions and reading order plus text-line annotations for the same images; additional graphic-region and marginalia subsets.                                           | Zenodo states CC BY-SA 4.0. Main archive 4.9 GB, line archive 124.6 MB, other archives larger; file listing CSV is 1 MB.                                                                                                  | Valuable structural/segmentation track after explicit ShareAlike compliance review and selection of a bounded subset. Do not redistribute adapted benchmark data without checking the obligations.                                                                                                                                                                 |

**Rights policy:** a dataset record's stated license is not automatically proof of rights for every underlying historical item. Preserve the issuing institution's item-level rights/attribution and exclude items that cannot be cleared. Do not bundle third-party benchmark corpora into the application or release artifacts by default.

### Multilingual prototype candidate

Tesseract.js publishes language-specific data packages, including @tesseract.js-data/ara@1.0.0; the package listing identifies it as an Arabic traineddata package. This makes an isolated Arabic worker experiment technically plausible, but it does not establish historical Arabic accuracy, model suitability, package/model provenance, or suitability for production. Before running or shipping it, pin the package and traineddata hashes, inspect the exact model source/license, confirm Arabic right-to-left output ordering and normalization, and compare raw results with the publisher-provided 1,212-line held-out split. Keep this separate from the English FineBooks pilot and keep the production eng configuration unchanged.

### Required ingestion and benchmark sequence

1. Download only the official archive files needed for one track. Verify the publisher's MD5 (or stronger SHA-256 if provided) before extraction; record the original archive hash, dataset version, download URL/date, license, attribution and file list.
2. Build a manifest mapping each image or line crop to its exact transcription/annotation file and stable source/document/page/line ID. Validate dimensions, missing files, duplicate hashes, duplicate/near-duplicate pages, encoding and malformed annotation XML/JSON before any OCR run.
3. Split full-page datasets by source work/volume/issue, not by random page or line. Use the publisher's fixed held-out split unchanged for the Arabic corpus. Never train or tune on held-out examples.
4. Keep distinct tracks: (a) full-page recognition and text order, (b) line recognition, (c) baseline/region segmentation, (d) reading-order relations, (e) language/script robustness. Do not report a single cross-track average.
5. Compare identical image bytes, fixed models and parameters. Report raw and normalized CER/WER, line/region metrics, reading-order relation accuracy, per-item results, corpus-weighted and macro summaries, median, worst page/document, failures and latency. Publish the normalization/tokenization policy for each script; preserve diacritics and historical spelling in diplomatic scores.
6. Include the acquisition manifest and scoring tools in version control; keep large raw images, model weights and generated OCR out of Git. CI should download only a bounded sample or use a manually triggered job and verify hashes; full dataset ingestion must not become an every-commit test.

### Annotation workflow

Use eScriptorium/Kraken or another PAGE-compatible editor for expert correction of regions, baselines, line transcription and reading order. Freeze the original scan and generated ALTO; use numbered overlays only as a reviewer aid. A person must verify missing/split/merged lines, drop-cap attachment, captions, page furniture and column transitions. Export/re-import PAGE XML and confirm that region and line order survives. The order evaluator in PR #191 scores the order of matched detected lines only; it does not replace annotation or evaluate missed lines.

### Completion status

- [x] Survey candidate datasets, file formats, stated licenses and annotation granularity.
- [ ] Download and verify a bounded, rights-cleared full-page dataset subset.
- [ ] Inspect original PAGE XML pairing and reading-order semantics.
- [ ] Add a separate Arabic line-recognition adapter and run the official held-out split.
- [ ] Add expert-reviewed PAGE/order annotations for the four Kraken diagnostic pages.
- [ ] Establish document-disjoint held-out page sets and publish worst-page/stratified metrics.
- [ ] Measure peak process RSS and large mixed-document OCR behavior.
- [ ] Complete independent-reader searchable-PDF validation across the expanded corpus.

The dataset survey is research, not a completed benchmark run or OCR quality claim. No production language, model, OCR default or bundle dependency is changed by this work.


## Latest English calibration — 26 December 2026

The scheduled extended browser run [#51930374987](https://github.com/leenusdarnal/pdf-utils/actions/runs/51930374987) compared AUTO/PSM 3 and SINGLE_COLUMN/PSM 4 with Otsu and Sauvola on six expert-transcribed historical English pages. AUTO + Otsu had the best unweighted mean (6.90% normalized WER / 2.99% CER); the worst pages still reached 17.57% WER and 9.22% CER. The experiment supports retaining automatic segmentation and the existing lightweight production stack, but it is not broad English OCR acceptance. Full page-level hashes, results and limitations are in [the dated calibration report](english-ocr-calibration-2026-12-26.md).

# Phase 10 OCR engine evaluation plan

**Status:** exact-head 16-page three-engine pilot completed in CI. Expanded worst-page review, a separately held-out test split, reading-order scoring and target-device memory/latency acceptance remain outstanding.  
**Decision:** Kraken is the strongest accuracy candidate in this 16-page pilot, but remains an offline research comparator. Keep Tesseract.js as the current production baseline; do not promote PaddleOCR.js. No OCR engine is release-certified.

## Why this evaluation is needed

**Repository baseline pinned for this evaluation:** `tesseract.js` 7.0.0 with the `eng` `4.0.0_best_int` model package. Benchmark reports must distinguish the JS wrapper version from the underlying language-data model version.

The earlier six-page FineBooks/BHL experiment showed that tuning on one scan is not sufficient. The nine-page three-engine pilot ran PaddleOCR.js 0.4.2 (PP-OCRv5/en), Tesseract.js 7.0.0 (eng/4.0.0_best_int), and offline Kraken 7.2 / PP-OCRv6 medium multilingual against identical source scans and expert transcription hashes. Unweighted mean normalized WER/CER: Kraken 2.75% / 1.61%; Tesseract 7.05% / 2.67%; Paddle 21.81% / 17.03%. Mean diplomatic WER/CER: Kraken 6.40% / 2.54%; Tesseract 10.41% / 3.88%; Paddle 24.70% / 18.05%. Kraken's worst normalized WER/CER is 11.51% / 8.74% on Birds of Great Britain page 51. Paddle's worst page remains Conchologia page 60 (86.04% WER / 69.60% CER), with page 260 also a severe outlier. The initial Kraken JSONL timing fields were null. The follow-up exact-head run now records per-page end-to-end CLI duration (including process/model startup): mean 55.07 s, median 49.79 s, range 40.66–74.56 s across nine pages. InitializationMs and inferenceMs remain null; this is not isolated model-inference latency and must not be compared directly with browser-engine inference timings. These are unweighted page means on a small pilot, not a general OCR certification. All three JSONL outputs are retained in GitHub Actions artifact `phase-10-ocr-three-engine-results` (run 50358287104).

## Candidate assessment

| Candidate                                | Browser feasibility                                                                                                                   | Historical-print relevance                                                                                             | Current disposition                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Tesseract.js 7 + existing English model  | Proven in this application using WebAssembly and a dedicated worker                                                                   | Strong reproducible baseline; current corpus has material page-level outliers                                          | Keep as baseline; do not change production parameters from a single-page win                 |
| PaddleOCR.js (`@paddleocr/paddleocr-js`) | Official PaddleOCR browser SDK. Supports browser inference, worker mode, ONNX Runtime Web WASM backend, and PP-OCRv5 model selection. | Modern detector/recognizer and layout pipeline; historical English performance on our scans is unknown                 | **First browser candidate to prototype and benchmark**                                       |
| Kraken                                   | Python/PyTorch toolkit, not a drop-in browser library                                                                                 | Strongest accuracy in this nine-page pilot (2.75% normalized WER / 1.61% CER); worst page still 11.51% WER / 8.74% CER | **Offline research candidate; expand corpus before any promotion**                           |
| OCR4all / Calamari                       | Desktop/server-oriented workflow                                                                                                      | Published historical-print workflows and high-quality results with training/manual correction                          | Optional offline comparator if Kraken does not cover the source typography                   |
| OCRmyPDF / Tesseract CLI                 | Server/desktop workflow                                                                                                               | Useful independent searchable-PDF reference; not a browser engine                                                      | Use for cross-checks, not a client-side replacement                                          |
| Vision-language OCR                      | Usually remote or multi-billion-parameter local models                                                                                | Promising in selected historical-document studies                                                                      | Out of scope for the privacy-first local default; optional separately consented service only |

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
5. **Completed:** compare PaddleOCR.js against Tesseract.js on the same nine pages. Paddle failed the accuracy/latency gate; retain Tesseract as the baseline, not as release-certified.
6. **Completed:** execute all three engines on the expanded 16-page corpus in exact-head CI and retain the JSONL artifact. **Outstanding:** independently review worst-page failures, create a separately held-out split, add line-order scoring, and measure target-device memory/latency before any production decision.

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

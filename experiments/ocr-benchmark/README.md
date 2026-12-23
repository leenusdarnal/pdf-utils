# Isolated OCR engine benchmark

This folder is an opt-in research harness. It is not imported by the application and does not change the production Tesseract.js path.

## Engines and execution boundaries

- **PaddleOCR.js** runs in a browser worker through the official `@paddleocr/paddleocr-js` SDK. The SDK is pinned to 0.4.2 in the prototype install command.
- **Tesseract.js** runs through the repository's existing self-hosted worker assets and pinned 7.0.0 English model.
- **Kraken** is an offline Python reference. It is not presented as a browser candidate. Its output is normalized into the same JSONL record format.

The harness uses the same pinned scan URLs and canonical expert transcriptions for every engine. It records the SHA-256 of every scan and transcription; `compare-results.mjs` rejects records with mismatched hashes or fixture IDs. It reports diplomatic and normalized WER/CER plus a normalized line-sequence error rate per page. The line-sequence score is Levenshtein distance over non-empty normalized lines divided by the expected line count; it is sensitive to both line order and line segmentation, not a pure reading-order metric. Aggregate averages are not a substitute for the worst-page result.

## Corpus and attribution

The expanded fixed corpus now contains **16 expert-transcribed English pages** from two FineBooks/BHL volumes: ten Birds of Great Britain (1907) pages and six Conchologia Iconica (1849) pages. Seven added pages (Birds pages 36, 76 and 261; Conchologia pages 20, 80, 160 and 460) were selected from the same pinned expert ground-truth dataset. The added transcriptions are stored verbatim in `e2e/fixtures/finebooks-gt/`, with source PageIDs and barcodes recorded in the manifest. Original ligatures, unusual spellings, punctuation and line breaks are preserved. This is a broader pilot, not a representative sample of all 2,165 pages.

Ground-truth transcription source: IMPACT Centre of Competence & Biodiversity Heritage Library (2012), IMPACT-BHL PAGE XML, CC-BY 3.0. Attribute **IMPACT / Biodiversity Heritage Library**. The scan images are served from the pinned FineBooks dataset revision. BHL item-level rights and holding-institution attribution must be retained when adding further scans or redistributing source images; do not assume every BHL item has identical reuse terms.

## Run the browser prototypes

From the repository root:

```sh
npm install --no-save --package-lock=false @paddleocr/paddleocr-js@0.4.2
npm run predev
node experiments/ocr-benchmark/scripts/copy-onnx-wasm.mjs
npm exec -- vite build --config experiments/ocr-benchmark/vite.config.ts
npm exec -- vite preview --config experiments/ocr-benchmark/vite.config.ts --host 127.0.0.1 --port 4179
```

Open `http://127.0.0.1:4179`, select PaddleOCR.js or Tesseract.js, and run the pinned corpus. Use Vite preview rather than the dev server: ONNX Runtime dynamically imports its WASM glue modules, which Vite's dev server otherwise attempts to transform from the public asset directory. Both engines receive the same source image bytes at native dimensions and the same canonical transcriptions. The UI reports model initialization, per-page inference timings, raw line output, per-page scores and worst-page metrics. To automate the actual browser run and save JSONL output, run `node experiments/ocr-benchmark/scripts/run-browser-benchmark.mjs paddleocr-js` and repeat with `tesseract-js` after building the prototype; the script starts the isolated Vite preview server, launches Chromium, waits for all 16 pages, and saves results under `artifacts/ocr-benchmark/`. Paddle uses PP-OCRv5 English with worker mode and WASM. The helper copies the exact installed `onnxruntime-web` WASM binaries and their matching JavaScript/ES-module glue files to the static prototype path and records its version, avoiding the SDK worker's fallback CDN version. The Vite server and preview both set COOP/COEP headers so the browser is cross-origin isolated for the SDK's threaded WASM build. The initial benchmark deliberately uses one WASM thread to keep resource usage conservative; thread-count tuning is a separate experiment. No production model or OCR default is changed.

## Shared adapter record

Each engine writes one JSON object per scan:

```json
{
  "schemaVersion": 1,
  "engine": "paddleocr-js",
  "engineVersion": "0.4.2",
  "model": "PP-OCRv5/en",
  "fixtureId": "bhl-1907-page-19",
  "imageSha256": "<sha256>",
  "groundTruthSha256": "<sha256>",
  "text": "<raw OCR text>",
  "timing": { "initializationMs": 0, "inferenceMs": 0 },
  "runtime": { "backend": "wasm", "worker": true },
  "metrics": { "diplomatic": {}, "normalized": {}, "lineSequenceErrorRate": 0 }
}
```

The same schema is used for Tesseract.js and Kraken. Keep raw output immutable; any corrected or normalized output must be a separate artifact. A valid three-engine comparison must match both hashes for every fixture before scores are compared. The current schema-v1 comparator also requires `metrics.lineSequenceErrorRate`; regenerate JSONL files made by earlier adapters before comparing them with the updated harness.

Compare the exported files:

```sh
node experiments/ocr-benchmark/scripts/compare-results.mjs artifacts/ocr-benchmark/paddleocr-js.jsonl artifacts/ocr-benchmark/tesseract-js.jsonl artifacts/ocr-benchmark/kraken.jsonl
```

## Kraken offline adapter

Use the reviewed Kraken **7.2.0** runtime and the pinned PP-OCRv6 medium multilingual recognition model. This model is trained on historical and contemporary printed/handwritten material across 44 languages and 10 scripts. Its published English held-out result is 5.90% CER / 20.35% WER; that is the model authors' in-domain evaluation, not a prediction of performance on this pilot corpus. The published test split is not manuscript-disjoint, so independent testing on our held-out pages remains essential.

Create a dedicated Python environment and install the exact engine version:

```sh
python -m venv .venv-kraken
. .venv-kraken/bin/activate
python -m pip install 'kraken==7.2.0'
python experiments/ocr-benchmark/scripts/download-kraken-model.py --output artifacts/kraken-model/medium.safetensors
python experiments/ocr-benchmark/scripts/download-fixtures.py --manifest experiments/ocr-benchmark/fixtures.json --output-dir artifacts/ocr-scans
python experiments/ocr-benchmark/scripts/run-kraken.py --manifest experiments/ocr-benchmark/fixtures.json --output artifacts/ocr-benchmark/kraken.jsonl --image-dir artifacts/ocr-scans --model artifacts/kraken-model/medium.safetensors
```

The model download is a one-time, explicit action. The helper verifies the published Zenodo MD5 before saving the model. Inference then runs offline on CPU with full precision, using Kraken's baseline segmenter and no extra binarization stage. The adapter records the model SHA-256, engine version, input hashes, per-page diplomatic/normalized WER/CER and normalized line-sequence error rate. The model is Apache-2.0; preserve the model DOI and attribution in any redistributed benchmark archive.

### Diagnose segmentation versus recognition

For a worst-page investigation (initial target: `bhl-1907-page-51`), run the isolated diagnostic after downloading the pinned scans and model:

```sh
python experiments/ocr-benchmark/scripts/diagnose-kraken-segmentation.py \
  --manifest experiments/ocr-benchmark/fixtures.json \
  --fixture-id bhl-1907-page-51 \
  --image-dir artifacts/ocr-scans \
  --model artifacts/kraken-model/medium.safetensors \
  --output-dir artifacts/ocr-benchmark/diagnostics/bhl-1907-page-51
```

The tool exports Kraken's segmentation as ALTO, writes a numbered polygon overlay and individual line crops, then compares repeated full-page pipeline runs with recognition-only runs over those crops using the same pinned model. It records input/model hashes, per-run timings, WER/CER and line-alignment differences. The automatic crops are **not** human-reviewed and are only a first diagnostic; their scores cannot establish the effect of segmentation independently. Each full-page and crop-recognition result also reports matched lines, insertion/deletion counts, one-to-one substitutions and replacement blocks with unequal line counts (boundary-mismatch candidates). These are sequence-alignment diagnostics, not semantic classifications or proof of a specific split/merge cause.

For a true segmentation-bypass comparison, prepare a human-reviewed crop manifest against the exact source image hash:

```json
{
  "imageSha256": "<sha256 of the exact source image>",
  "crops": [{ "id": "line-0001", "x": 120, "y": 240, "width": 1400, "height": 72, "order": 1 }]
}
```

Pass it with `--reviewed-crops path/to/reviewed-crops.json`. Coordinates are source-image pixels; every crop must be inside the image and IDs must be unique. Preserve the reviewed manifest and overlay with the run artifacts. The report distinguishes human-reviewed crops from automatic ALTO bounds and records repeat output hashes so nondeterminism is visible. Peak process memory is not measured by this script and remains a separate profiling gate.

## Kraken runtime and memory profiling

The separate runtime profiler measures Kraken 7.2.0 through its task API in one persistent CPU process. It records Python/Kraken import time, segmentation-model load, recognition-model load, per-page segmentation and recognition durations, repeated output hashes, and sampled process-tree RSS. It then runs the ordinary Kraken CLI for each same page and compares the exact output text. This parity check is important: the API timings are not directly comparable with CLI timings unless the output matches.

Run it against the four current worst-page fixtures after downloading the scans and pinned model:

```sh
python experiments/ocr-benchmark/scripts/profile-kraken-inference.py \
  --image artifacts/ocr-scans/bhl-1907-page-51.webp \
  --image artifacts/ocr-scans/bhl-1907-page-26.webp \
  --image artifacts/ocr-scans/conchologia-1849-page-20.webp \
  --image artifacts/ocr-scans/conchologia-1849-page-60.webp \
  --model artifacts/kraken-model/medium.safetensors \
  --output-dir artifacts/ocr-benchmark/runtime-profile \
  --repeats 2
```

The report writes `runtime-profile.json` plus API/CLI text sidecars. CPU, full precision, batch size 1, one intra-op thread and two line workers mirror the existing CLI defaults. Adjust `--num-line-workers` only as a separate documented experiment. Model-load and inference timings are distinct; CLI timings include their own process startup and model load. `exactTextMatchesEveryApiRepeat` must be true before comparing API and CLI inference timings.

Memory is a 50 ms sampled sum of RSS over the Python process and its child processes. Shared pages can be counted more than once and brief peaks can be missed; this is not PSS, GPU memory, browser-process memory or a device memory acceptance result. The profiler is Linux-only because it reads `/proc`. It is opt-in research tooling and does not modify production OCR or change the default engine.

## Measured Kraken runtime and segmentation diagnostic — 22 December 2026

CI run `51070215840`, artifact `phase-10-kraken-segmentation-diagnostic` (artifact ID `17554505535`), completed on four worst-page fixtures using Kraken 7.2.0, CPU, FP32, batch size 1, one intra-op thread and two line workers. The pinned recognition model SHA-256 was `15313b51ace64cbfa81f8f6ef25ad64f04e5a6fb7f7823e67b107527bc081ac9`; the packaged BLLA segmentation model SHA-256 was `a3ccc7309fe8df62d1cbd372706edc73db6a2a32806e3758522ed8528a734073`.

The current exact-head runtime profile is recorded in `runtime-profile-2026-12-22.md` (CI run `51076100115`, artifact `17558321292`). Runtime imports took 3.379 s, packaged segmentation-model load 0.927 s and recognition-model load 0.575 s. The persistent Task API averages across two repeats were:

| Fixture                    | Segmentation (s) | Recognition (s) | API inference sum (s) | Separate CLI total (s) | Deterministic / CLI parity |
| -------------------------- | ---------------: | --------------: | --------------------: | ---------------------: | -------------------------- |
| `bhl-1907-page-51`         |           11.801 |          66.045 |                77.846 |                 90.230 | Yes / Yes                  |
| `bhl-1907-page-26`         |           11.694 |          67.778 |                79.472 |                 94.772 | Yes / Yes                  |
| `conchologia-1849-page-20` |           12.227 |          27.347 |                39.574 |                 48.732 | Yes / Yes                  |
| `conchologia-1849-page-60` |           13.554 |          82.493 |                96.046 |                107.134 | Yes / Yes                  |

All four pages produced deterministic Task API text across repeats, and each CLI text hash exactly matched both API repeats. This validates output parity for these four fixtures and this pinned configuration only.

The 50 ms sampled process-tree RSS reached `4,320,739,328` bytes (4.02 GiB) across 11,529 samples. The highest phase sample occurred during segmentation inference on `conchologia-1849-page-20`, repeat 2. RSS is a sum of sampled `VmRSS` for the Python process and descendants; shared pages may be counted more than once and short-lived peaks may be missed. This is not PSS, a kernel-recorded lifetime peak, browser memory or a device-memory acceptance result. Treat the magnitude as an investigation signal, not a production threshold.

The same run repeated full-page CLI recognition and recognition-only runs over **automatic ALTO polygon crops**. All full-page and crop outputs were deterministic across two repeats. Normalized WER/CER (full page → automatic crops) were:

| Fixture                    | Full-page WER / CER | Automatic-crop WER / CER |
| -------------------------- | ------------------: | -----------------------: |
| `bhl-1907-page-51`         |      11.51% / 8.74% |           11.90% / 8.82% |
| `bhl-1907-page-26`         |       3.74% / 2.72% |            3.43% / 2.65% |
| `conchologia-1849-page-20` |       7.14% / 3.96% |            5.19% / 4.20% |
| `conchologia-1849-page-60` |       2.93% / 0.53% |            3.38% / 0.61% |

These crop results are **not** a clean segmentation-causality test: the crops are derived from automatic ALTO polygons, are not human-reviewed, and may clip or include incorrect content. The mixed gains/losses do not justify changing the segmentation method or OCR default. The next valid comparison still requires source-image-hash-pinned, expert-reviewed crop boundaries and review of reading order/detection separately.

## Fairness and acceptance

- All engines receive byte-identical source scans at native dimensions; no engine-specific preprocessing in the primary comparison.
- Keep tuned/preprocessed experiments separate from the off-the-shelf baseline.
- Preserve expert transcriptions, provenance, license, dimensions and hashes. Do not add machine-generated text as ground truth.
- Report per-page diplomatic and normalized WER/CER, mean, median, worst page, latency, model bytes, memory and line-order metrics.
- A candidate is not promoted on mean accuracy alone. Any worst-page regression, reading-order regression, text-layer export failure, privacy failure or unacceptable mobile memory peak blocks promotion.
- The manual Acrobat, Poppler, mobile and physical-print checklist remains a human acceptance task; browser automation cannot claim those checks.

## Known limitations

The original nine-page results are a historical pilot only. The exact-head 16-page three-engine run completed in CI run 50419552457; artifact 17282113559 contains 16 records per engine. Unweighted mean normalized WER/CER: Kraken 2.59% / 1.41%; Tesseract.js 8.47% / 3.05%; PaddleOCR.js 32.30% / 26.67%. Mean diplomatic WER/CER: Kraken 5.77% / 2.21%; Tesseract.js 12.48% / 4.32%; PaddleOCR.js 34.94% / 27.48%. Worst normalized WER/CER: Kraken 11.51% / 8.74% (Birds page 51); Tesseract.js 19.21% / 4.97% (Conchologia page 460); PaddleOCR.js 86.04% / 69.60% (Conchologia page 60). Kraken remains the best accuracy result in this small pilot, but is an offline Python/PyTorch engine. Paddle's median scores mask severe illustrated-page failures. The current corpus remains a narrow English-only sample from two volumes, not a statistically representative benchmark. The wider FineBooks/BHL ground-truth corpus contains 2,165 expert-transcribed pages across six volumes and four languages; it is the preferred source for stratified expansion and a separately held-out test split. Preserve language/model parity and source provenance. A CI OCR run is a reproducible pilot, not a release-quality statistical evaluation; independent held-out evaluation, expert worst-page review, and target-device latency/memory acceptance remain outstanding. The new line-sequence metric is a segmentation-and-order diagnostic only; it does not establish reading-order accuracy.

## Latest exact-head evidence

The expanded 16-page three-engine comparison passed in CI run `50419552457` (artifact `17282113559`). The run also passed all 170 Playwright browser tests, including the scan-heavy Compare/Repair cancellation and worker-cleanup profile. See `docs/verification/ocr-engine-evaluation.md` for the full accuracy table and `docs/verification/phase-10-manual-acceptance.md` for measured memory results and outstanding human acceptance gates. These automated results do not certify OCR quality, target-device memory, Acrobat compatibility, or physical printing.
The 16-page accuracy figures are unweighted per-page means; no confidence interval or reading-order score is currently reported.

## Line-sequence metric

All three adapters now emit `metrics.lineSequenceErrorRate`. The expected and recognized text are split on line breaks, each non-empty line is normalized with NFKC, English-locale uppercase and punctuation-insensitive alphanumeric filtering, and Levenshtein distance is computed over the resulting line arrays. The distance is divided by the expected non-empty line count (zero when the reference has no non-empty lines). This score penalizes both line reordering and line merging/splitting. It is useful for identifying layout/sequence regressions but is not a pure reading-order metric. Do not set a release threshold from the current 16-page pilot.

The dedicated CI diagnostic now runs the same two-repeat experiment on four difficult pages selected from the current expert-transcribed corpus: `bhl-1907-page-51`, `bhl-1907-page-26`, `conchologia-1849-page-20` and `conchologia-1849-page-60`. It downloads only those fixtures, reuses one verified model download, and stores each page's report/overlay/crops in a separate subdirectory of the `phase-10-kraken-segmentation-diagnostic` artifact. These pages are worst-page triage targets, not a representative or held-out test set. The automatic crop outputs remain preliminary; do not infer segmentation causality until a source-image-hash-pinned human-reviewed crop manifest has been reviewed and run.

## Reading-order evaluation (research-only)

The Kraken segmentation diagnostic's automatic ALTO polygons do not constitute expert line-order ground truth. Use the separate evaluator to freeze the exact ALTO output, export stable line IDs and score an expert-reviewed order without rerunning recognition:

```sh
python experiments/ocr-benchmark/scripts/evaluate-reading-order.py \\
  --alto artifacts/ocr-benchmark/diagnostics/bhl-1907-page-51/segmentation.alto.xml \\
  --image artifacts/ocr-scans/bhl-1907-page-51.webp \\
  --output-dir artifacts/ocr-benchmark/reading-order/bhl-1907-page-51
```

The command writes `line-inventory.json` with each line's ID, serialized index, text, polygon and bounds, plus source-image and ALTO SHA-256 hashes. Review the numbered line IDs against the overlay and author a separate JSON order manifest:

```json
{
  "imageSha256": "<exact source image SHA-256>",
  "altoSha256": "<exact ALTO SHA-256>",
  "lineIds": ["line-0001", "line-0003", "line-0002"]
}
```

The IDs are tied to the exact ALTO hash; if segmentation changes, regenerate the inventory and review the order again. Score the reviewed order with `--reviewed-order reviewed-order.json`. A candidate order can additionally be scored with `--candidate-order candidate-order.json`. Pairwise precedence scores use only matched detected lines; missing IDs are reported separately and must be reviewed as detection/segmentation issues, not silently counted as order errors. When fewer than two lines match, there are no comparable pairs and `pairwisePrecedenceAccuracy` is `null`, not a misleading perfect score. This evaluator does not infer ground truth, create a column-aware ordering algorithm, or measure OCR accuracy. It is an evidence-collection utility, not a quality gate. Keep all annotation manifests and outputs as research artifacts; do not add them to production OCR.

## Arabic line-recognition track (research-only)

The full Kraken/Tesseract line-crop comparison from the 1,212-line publisher holdout is recorded in [`results/arabic-engine-comparison-2026-12-23.md`](results/arabic-engine-comparison-2026-12-23.md). It preserves diplomatic and normalized CER/WER, per-line tails, runtime and the no-promotion decision.

The first Tesseract.js full-holdout baseline and an independent repeat are
recorded in
[`results/arabic-line-ocr-2026-12-23.md`](results/arabic-line-ocr-2026-12-23.md).
Both runs covered all 1,212 publisher-defined Arabic line crops and produced
identical per-line predictions and metrics. This is a Tesseract baseline, not
an engine ranking or a full-page Arabic OCR acceptance result.

Add the `full-arabic-ocr-benchmark` label to a pull request, or manually dispatch the Phase 10 research workflow, to run the opt-in **Arabic line OCR comparison**. It adds Kraken 7.2.0 with the
pinned PP-OCRv6 medium multilingual model (Apache-2.0) on the exact same
publisher images and references. The Kraken adapter recognizes supplied line
crops with segmentation disabled and Kraken's Unicode BiDi output reordering enabled with a right-to-left base direction, matching the publisher references' logical (memory) order. It records per-line source/ground-truth hashes,
raw predictions, normalized and diplomatic CER/WER, and per-line worst cases.
The comparator independently recomputes metrics and rejects missing lines,
duplicate image IDs, altered source-image hashes, altered transcription
hashes, mismatched publisher holdout pins, or inconsistent reported metrics.
The comparison artifact preserves both raw engine outputs and a machine-
readable/Markdown summary. It remains line-crop recognition evidence only:
no page layout, segmentation, reading order, RTL visual placement or
searchable-PDF acceptance.

A separate opt-in benchmark is available for the Moroccan Official Gazette Arabic line corpus (Zenodo DOI [10.5281/zenodo.21702529](https://doi.org/10.5281/zenodo.21702529), CC BY 4.0). It uses the publisher-defined `real_holdout_test.jsonl` containing 1,212 manually verified Arabic line images. The publisher says the reference text is Unicode logical (memory) order and unnormalized. This is a **line-crop recognition** track; it does not test full-page layout, region segmentation, reading order, or searchable-PDF placement. Do not combine its numbers with the 16-page FineBooks English full-page results.

The scripts download only `images.zip` and `real_holdout_test.jsonl`; they do not download the training/validation JSONL. The downloader first retrieves `checksums.txt`, verifies it against Zenodo's published MD5 metadata, parses its SHA-256 entries, compares them with the reviewed pinned values, then verifies both data files before extraction. The downloader tries the record's official Zenodo API content URL and its official record-page download URL, and does not accept a result unless the pinned hash matches. Extraction is limited to held-out images. The generated manifest records provenance, license, attribution, source order and image paths.

Install the exact Tesseract.js Arabic language data package in a disposable environment and run the full holdout:

```sh
npm ci --no-audit --no-fund
npm install --no-save --package-lock=false @tesseract.js-data/ara@1.0.0
node experiments/ocr-benchmark/scripts/prepare-arabic-line-corpus.mjs \
  --output-dir artifacts/arabic-line-corpus
node experiments/ocr-benchmark/scripts/run-arabic-line-benchmark.mjs \
  --corpus-dir artifacts/arabic-line-corpus \
  --output-dir artifacts/arabic-line-ocr
```

Use `--limit 20` only for a smoke test; it is not the publisher's full held-out evaluation. Results are streamed as immutable JSONL with raw reference and prediction, per-line image/reference hashes, timing and errors. The summary reports diplomatic and NFC/whitespace-normalized CER/WER, corpus-weighted error rates, per-line median/p95/worst results, empty/error counts, startup/latency and sampled Node process RSS. The normalization intentionally preserves Arabic diacritics, punctuation, tatweel and letter variants. Raw prediction text is not bidi-reordered or language-model corrected.

## Full Arabic holdout CI execution

The initial full run is recorded in [`results/arabic-line-ocr-2026-12-23.md`](results/arabic-line-ocr-2026-12-23.md); it is a Tesseract.js baseline only and does not constitute full-page Arabic OCR acceptance.

The full 1,212-line Arabic holdout is an opt-in Phase 10 research job, selected
by a pull-request title containing `Arabic line OCR` (or manual workflow
dispatch). The CI job downloads the publisher-pinned archive and reference
manifest, verifies the publisher checksums and the reviewed SHA-256 pins,
validates archive paths, installs the isolated Arabic language-data package,
and runs every held-out line with Tesseract.js in single-line mode. It uploads
the corpus manifest, immutable JSONL predictions and a machine-readable
summary as a time-limited workflow artifact. The routine browser suite and
production bundle are unaffected.

Do not treat the line-crop score as full-page Arabic OCR acceptance. Review
corpus-weighted and per-line CER/WER, worst-line images, empty/error counts,
model/package hashes, initialization and latency, and sampled memory. Keep
Arabic diacritics, punctuation and tatweel in the diplomatic score; the
normalized score only applies NFC and whitespace normalization. Record the
exact workflow run, artifact digest and result summary in a dated report
before making any product-language or default-engine decision.

The Tesseract.js model is an experimental candidate; the benchmark pins `@tesseract.js-data/ara@1.0.0` and records the installed package/model versions and SHA-256. Verify model/package attribution and license before redistributing weights. No application dependency, production language setting, OCR default or worker behavior changes. A line-crop accuracy score does not establish page-level Arabic OCR quality.

## Reproducible three-engine CI execution

The dedicated **Phase 10 research** workflow has an opt-in end-to-end run for the
16-page corpus. To request it, open a pull request whose title contains
`PaddleOCR`; the title selector runs the isolated PaddleOCR.js browser prototype
and Tesseract.js adapter on identical pinned scan/transcription inputs. It then
runs offline Kraken 7.2.0 and compares all three JSONL result sets. The workflow
uploads per-engine records and consolidated three-engine results as research
artifacts. This is intentionally outside routine CI because it downloads model
assets and runs full-page OCR across the corpus.

Treat the output as a reproducible diagnostic, not a production-engine decision.
Review model, version and input hashes, per-page WER/CER, line-sequence error,
latency and worst-page regressions. A successful workflow establishes only that
the benchmark ran; it does not certify OCR quality or authorize changing the
production Tesseract default. Any promotion requires expert-reviewed,
representative and held-out evidence, including page-level review.

## Recorded benchmark results

- [Three-engine reproduction results](results/three-engine-reproduction-2026-12-23.md)
- [Two-engine repeat results](results/two-engine-pilot-2026-12-23.md)

Both reports preserve artifact/input hashes and distinguish execution evidence from
held-out OCR acceptance. The 19 December three-engine baseline remains recorded in
the manual acceptance report. Tesseract remains the production OCR default.

## Held-out BHL cross-book OCR track (research-only)

`fixtures-crossbook.json` defines six full-page scans from two additional BHL volumes not used in the repository's existing 16-page English pilot: three German pages from _Das Chitinskelett von Eosentomon_ (1913) and three French pages from _Histoire naturelle des poissons_, tome 10 (1835). The pages use the FineBooks `bhl-impact-gt` expert transcriptions at pinned dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`. The selected transcriptions contain no U+FFFD unknown-glyph placeholders.

The German source volume is marked `NOT_IN_COPYRIGHT` and the French volume is marked public domain in the FineBooks BHL item metadata (`item` config; item IDs 37582 and 25923). The ground-truth dataset declares CC-BY 3.0. Attribution and item-level rights statements are retained in the manifest. Do not generalize these rights statements to other BHL items; verify each item's metadata independently before adding further fixtures.

The opt-in **BHL cross-book OCR** workflow runs Tesseract.js 7.0.0 with language-matched `deu`/`fra` data and Kraken 7.2.0 with the pinned PP-OCRv6 multilingual model on identical full-page images. It verifies image and transcription hashes before producing per-page diplomatic/normalized WER/CER and line-sequence metrics. The full run is triggered by a pull request titled with `BHL cross-book OCR`; it is intentionally separate from routine CI.

This is a six-page held-out-by-volume sample relative to the repository's existing pilot, not proof that either model has never seen the source material during pretraining. It is too small to certify multilingual OCR quality or justify changing the production default. Keep Tesseract as the production default pending broader expert-reviewed, held-out evaluation.

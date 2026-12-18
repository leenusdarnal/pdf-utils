# Isolated OCR engine benchmark

This folder is an opt-in research harness. It is not imported by the application and does not change the production Tesseract.js path.

## Engines and execution boundaries

- **PaddleOCR.js** runs in a browser worker through the official `@paddleocr/paddleocr-js` SDK. The SDK is pinned to 0.4.2 in the prototype install command.
- **Tesseract.js** runs through the repository's existing self-hosted worker assets and pinned 7.0.0 English model.
- **Kraken** is an offline Python reference. It is not presented as a browser candidate. Its output is normalized into the same JSONL record format.

The harness uses the same pinned scan URLs and canonical expert transcriptions for every engine. It records the SHA-256 of every scan and transcription; `compare-results.mjs` rejects records with mismatched hashes or fixture IDs. It reports diplomatic and normalized WER/CER per page. Aggregate averages are not a substitute for the worst-page result.

## Corpus and attribution

The initial fixed corpus now contains **nine expert-transcribed pages** from two FineBooks/BHL volumes: seven previously used pages plus Birds of Great Britain (1907), page 301, and Conchologia Iconica (1849), page 260. The new transcriptions are taken verbatim from dataset revision `b7bda5fac0471d6d2237360abc799c6d13559465`; original ligatures, unusual spellings, punctuation and line breaks are preserved.

Ground-truth transcription source: IMPACT Centre of Competence & Biodiversity Heritage Library (2012), IMPACT-BHL PAGE XML, CC-BY 3.0. Attribute **IMPACT / Biodiversity Heritage Library**. The scan images are served from the pinned FineBooks dataset revision. BHL item-level rights and holding-institution attribution must be retained when adding further scans or redistributing source images; do not assume every BHL item has identical reuse terms.

## Run the browser prototypes

From the repository root:

```sh
npm install --no-save --package-lock=false @paddleocr/paddleocr-js@0.4.2
npm run predev
node experiments/ocr-benchmark/scripts/copy-onnx-wasm.mjs
npm exec -- vite --config experiments/ocr-benchmark/vite.config.ts --host 127.0.0.1
```

Open `http://127.0.0.1:4179`, select PaddleOCR.js or Tesseract.js, and run the pinned corpus. Both receive the same source image bytes at native dimensions and the same canonical transcriptions. The UI reports model initialization, per-page inference timings, raw line output, per-page scores and worst-page metrics. To automate the actual browser run and save JSONL output, use `node experiments/ocr-benchmark/scripts/run-browser-benchmark.mjs paddleocr-js` and repeat with `tesseract-js`; the script starts the isolated Vite server, launches Chromium, waits for all nine pages, and saves results under `artifacts/ocr-benchmark/`. Paddle uses PP-OCRv5 English with worker mode and WASM. The helper copies the exact installed `onnxruntime-web` WASM binaries to the static prototype path and records its version, avoiding the SDK worker's fallback CDN version. Use one WASM thread in this initial non-cross-origin-isolated prototype; increase threads only after configuring COOP/COEP headers. No production model or OCR default is changed.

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
  "metrics": { "diplomatic": {}, "normalized": {} }
}
```

The same schema is used for Tesseract.js and Kraken. Keep raw output immutable; any corrected or normalized output must be a separate artifact. A valid three-engine comparison must match both hashes for every fixture before scores are compared.

Compare the exported files:

```sh
node experiments/ocr-benchmark/scripts/compare-results.mjs artifacts/ocr-benchmark/paddleocr-js.jsonl artifacts/ocr-benchmark/tesseract-js.jsonl artifacts/ocr-benchmark/kraken.jsonl
```

## Kraken offline adapter

Download the exact pinned scans once, then run Kraken in a dedicated Python environment:

```sh
python experiments/ocr-benchmark/scripts/download-fixtures.py --manifest experiments/ocr-benchmark/fixtures.json --output-dir artifacts/ocr-scans
python -m venv .venv-kraken
. .venv-kraken/bin/activate
python -m pip install 'kraken==<reviewed-version>'
python experiments/ocr-benchmark/scripts/run-kraken.py --manifest experiments/ocr-benchmark/fixtures.json --output artifacts/kraken.jsonl --image-dir artifacts/ocr-scans --model <local-recognition-model-path>
```

The adapter deliberately requires an explicit local recognition model path; it does not download a model silently. The current invocation uses Kraken's baseline line segmenter and does not add a separate binarization stage. Verify model provenance/license and record the model SHA-256 before comparing results.

## Fairness and acceptance

- All engines receive byte-identical source scans at native dimensions; no engine-specific preprocessing in the primary comparison.
- Keep tuned/preprocessed experiments separate from the off-the-shelf baseline.
- Preserve expert transcriptions, provenance, license, dimensions and hashes. Do not add machine-generated text as ground truth.
- Report per-page diplomatic and normalized WER/CER, mean, median, worst page, latency, model bytes, memory and line-order metrics.
- A candidate is not promoted on mean accuracy alone. Any worst-page regression, reading-order regression, text-layer export failure, privacy failure or unacceptable mobile memory peak blocks promotion.
- The manual Acrobat, Poppler, mobile and physical-print checklist remains a human acceptance task; browser automation cannot claim those checks.

## Known limitations

Nine pages are a small, English-dominant pilot, not a statistically representative benchmark. The wider FineBooks/BHL ground-truth corpus contains 2,165 expert-transcribed pages across six volumes and four languages; it is the preferred source for a stratified expansion. Expand with a held-out split and preserve language/model parity. CI builds the prototype and executes both PaddleOCR.js and Tesseract.js against all nine pages in Chromium, then uploads the JSONL results as a 30-day workflow artifact. Kraken accuracy remains unmeasured until the offline adapter is run with a reviewed local model. A CI OCR run is a reproducible pilot, not a release-quality statistical evaluation.

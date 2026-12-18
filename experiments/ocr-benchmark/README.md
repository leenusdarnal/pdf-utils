# Isolated OCR engine benchmark

This folder is an opt-in research harness. It is not imported by the application and does not change the production Tesseract.js path.

## Engines and execution boundaries

- **PaddleOCR.js** runs in a browser worker through the official `@paddleocr/paddleocr-js` SDK. The SDK is pinned to 0.4.2 in the prototype install command.
- **Tesseract.js** runs through the repository's existing self-hosted worker assets and pinned 7.0.0 English model.
- **Kraken** is an offline Python reference. It is not presented as a browser candidate. Its output is normalized into the same JSONL record format.

The harness uses the same pinned scan URLs and canonical expert transcriptions for every engine. It records the SHA-256 of every scan and transcription; `compare-results.mjs` rejects records with mismatched hashes or fixture IDs. It reports diplomatic and normalized WER/CER per page. Aggregate averages are not a substitute for the worst-page result.

## Run the browser prototypes

From the repository root:

```sh
npm install --no-save --package-lock=false @paddleocr/paddleocr-js@0.4.2
npm run predev
npm exec -- vite --config experiments/ocr-benchmark/vite.config.ts --host 127.0.0.1
```

Open `http://127.0.0.1:4179`, select PaddleOCR.js or Tesseract.js, and run the pinned corpus. Both receive the same source image bytes at native dimensions and the same canonical transcriptions. The UI reports model initialization, per-page inference timings, raw line output, per-page scores and worst-page metrics. Paddle uses PP-OCRv5 English with worker mode and WASM; model availability must be confirmed by the SDK at runtime. No production model or OCR default is changed.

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
node experiments/ocr-benchmark/scripts/compare-results.mjs artifacts/paddleocr-js-benchmark.jsonl artifacts/tesseract-js-benchmark.jsonl artifacts/kraken.jsonl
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

The initial corpus is the repository's seven expert-transcribed FineBooks/BHL pages. The benchmark is not statistically representative of all historical print. Expand only with licensed source scans and independently reviewed expert transcriptions. Kraken accuracy and PaddleOCR.js English model behavior remain unmeasured until actual runs are completed.

import { PaddleOCR } from '@paddleocr/paddleocr-js';
import { measureOcrAccuracy } from '../../../src/lib/pdf/ocr-accuracy';
import manifest from '../fixtures.json';
import page19 from '../../../e2e/fixtures/bhl-1907-page-19.txt?raw';
import page23 from '../../../e2e/fixtures/bhl-1907-page-23.txt?raw';
import page25 from '../../../e2e/fixtures/bhl-1907-page-25.txt?raw';
import page26 from '../../../e2e/fixtures/bhl-1907-page-26.txt?raw';
import page41 from '../../../e2e/fixtures/bhl-1907-page-41.txt?raw';
import page51 from '../../../e2e/fixtures/bhl-1907-page-51.txt?raw';
import conchologia60 from '../../../e2e/fixtures/conchologia-1849-page-60.txt?raw';

type Fixture = (typeof manifest.fixtures)[number];
const groundTruthById: Record<string, string> = {
  'bhl-1907-page-19': page19,
  'bhl-1907-page-23': page23,
  'bhl-1907-page-25': page25,
  'bhl-1907-page-26': page26,
  'bhl-1907-page-41': page41,
  'bhl-1907-page-51': page51,
  'conchologia-1849-page-60': conchologia60
};

type ResultRecord = {
  schemaVersion: 1;
  engine: 'paddleocr-js';
  engineVersion: '0.4.2';
  model: string;
  fixtureId: string;
  imageSha256: string;
  groundTruthSha256: string;
  text: string;
  timing: { initializationMs: number; inferenceMs: number };
  runtime: { backend: string; worker: boolean };
  metrics: ReturnType<typeof measureOcrAccuracy>;
};

const status = document.querySelector<HTMLParagraphElement>('#status')!;
const output = document.querySelector<HTMLPreElement>('#results')!;
const runButton = document.querySelector<HTMLButtonElement>('#run')!;
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const modelSelect = document.querySelector<HTMLSelectElement>('#model')!;
let records: ResultRecord[] = [];

async function sha256(bytes: ArrayBuffer | string): Promise<string> {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function loadFixture(fixture: Fixture): Promise<{ image: Blob; groundTruth: string }> {
  const imageResponse = await fetch(fixture.imageUrl, { cache: 'no-store' });
  if (!imageResponse.ok) throw new Error(`${fixture.id}: scan download failed (${imageResponse.status})`);
  const image = await imageResponse.blob();
  const groundTruth = groundTruthById[fixture.id];
  if (!groundTruth) throw new Error(`${fixture.id}: no expert transcription is mapped`);
  if (image.type !== 'image/webp') throw new Error(`${fixture.id}: expected WebP, received ${image.type}`);
  return { image, groundTruth };
}

runButton.addEventListener('click', async () => {
  runButton.disabled = true;
  downloadButton.disabled = true;
  records = [];
  output.textContent = '';
  let ocr: Awaited<ReturnType<typeof PaddleOCR.create>> | undefined;
  try {
    status.textContent = 'Initializing PaddleOCR.js worker and English model…';
    const initializationStart = performance.now();
    ocr = await PaddleOCR.create({
      lang: 'en',
      ocrVersion: modelSelect.value,
      worker: true,
      ortOptions: { backend: 'wasm', numThreads: 2, simd: true }
    });
    const initializationMs = performance.now() - initializationStart;

    for (const fixture of manifest.fixtures) {
      status.textContent = `Running ${fixture.id}…`;
      const { image, groundTruth } = await loadFixture(fixture);
      const imageBytes = await image.arrayBuffer();
      const imageSha256 = await sha256(imageBytes);
      const groundTruthSha256 = await sha256(groundTruth);
      const inferenceStart = performance.now();
      const [result] = await ocr.predict(image);
      const inferenceMs = performance.now() - inferenceStart;
      const text = result.items.map((item) => item.text).join('\n');
      const record: ResultRecord = {
        schemaVersion: 1,
        engine: 'paddleocr-js',
        engineVersion: '0.4.2',
        model: `${modelSelect.value}/en`,
        fixtureId: fixture.id,
        imageSha256,
        groundTruthSha256,
        text,
        timing: { initializationMs, inferenceMs },
        runtime: { backend: String(result.runtime?.provider ?? 'wasm'), worker: true },
        metrics: measureOcrAccuracy(groundTruth, text)
      };
      records.push(record);
      output.textContent += JSON.stringify({
        fixtureId: record.fixtureId,
        normalizedWer: record.metrics.normalized.wordErrorRate,
        normalizedCer: record.metrics.normalized.characterErrorRate,
        diplomaticWer: record.metrics.diplomatic.wordErrorRate,
        diplomaticCer: record.metrics.diplomatic.characterErrorRate,
        inferenceMs,
        imageSha256,
        groundTruthSha256
      }, null, 2) + '\n';
    }

    const worst = [...records].sort(
      (a, b) => b.metrics.normalized.wordErrorRate - a.metrics.normalized.wordErrorRate
    )[0];
    const meanWer = records.reduce((sum, item) => sum + item.metrics.normalized.wordErrorRate, 0) / records.length;
    const meanCer = records.reduce((sum, item) => sum + item.metrics.normalized.characterErrorRate, 0) / records.length;
    output.textContent += '\nSUMMARY\n' + JSON.stringify({
      engine: 'paddleocr-js',
      model: `${modelSelect.value}/en`,
      pages: records.length,
      meanNormalizedWer: meanWer,
      meanNormalizedCer: meanCer,
      worstPage: worst?.fixtureId,
      worstNormalizedWer: worst?.metrics.normalized.wordErrorRate,
      worstNormalizedCer: worst?.metrics.normalized.characterErrorRate
    }, null, 2);
    status.textContent = 'Completed. Export raw JSONL and compare against Tesseract.js and Kraken records.';
    downloadButton.disabled = false;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    await ocr?.dispose();
    runButton.disabled = false;
  }
});

downloadButton.addEventListener('click', () => {
  const jsonl = records.map((record) => JSON.stringify(record)).join('\n') + '\n';
  const url = URL.createObjectURL(new Blob([jsonl], { type: 'application/x-ndjson' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'paddleocr-js-benchmark.jsonl';
  link.click();
  URL.revokeObjectURL(url);
});

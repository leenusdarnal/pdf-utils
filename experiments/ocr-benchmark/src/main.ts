import { PaddleOCR } from '@paddleocr/paddleocr-js';
import { createWorker, PSM } from 'tesseract.js';
import { measureOcrAccuracy } from '../../../src/lib/pdf/ocr-accuracy';
import manifest from '../fixtures.json';
import page19 from '../../../e2e/fixtures/bhl-1907-page-19.txt?raw';
import page23 from '../../../e2e/fixtures/bhl-1907-page-23.txt?raw';
import page25 from '../../../e2e/fixtures/bhl-1907-page-25.txt?raw';
import page26 from '../../../e2e/fixtures/bhl-1907-page-26.txt?raw';
import page41 from '../../../e2e/fixtures/bhl-1907-page-41.txt?raw';
import page51 from '../../../e2e/fixtures/bhl-1907-page-51.txt?raw';
import conchologia60 from '../../../e2e/fixtures/conchologia-1849-page-60.txt?raw';
import page301 from '../../../e2e/fixtures/bhl-1907-page-301.txt?raw';
import conchologia260 from '../../../e2e/fixtures/conchologia-1849-page-260.txt?raw';

import page36 from '../../../e2e/fixtures/finebooks-gt/bhl-1907-page-36.txt?raw';
import page76 from '../../../e2e/fixtures/finebooks-gt/bhl-1907-page-76.txt?raw';
import page261 from '../../../e2e/fixtures/finebooks-gt/bhl-1907-page-261.txt?raw';
import conchologia20 from '../../../e2e/fixtures/finebooks-gt/conchologia-1849-page-20.txt?raw';
import conchologia80 from '../../../e2e/fixtures/finebooks-gt/conchologia-1849-page-80.txt?raw';
import conchologia160 from '../../../e2e/fixtures/finebooks-gt/conchologia-1849-page-160.txt?raw';
import conchologia460 from '../../../e2e/fixtures/finebooks-gt/conchologia-1849-page-460.txt?raw';

type Fixture = (typeof manifest.fixtures)[number];
const groundTruthById: Record<string, string> = {
  'bhl-1907-page-19': page19,
  'bhl-1907-page-23': page23,
  'bhl-1907-page-25': page25,
  'bhl-1907-page-26': page26,
  'bhl-1907-page-41': page41,
  'bhl-1907-page-51': page51,
  'conchologia-1849-page-60': conchologia60,
  'bhl-1907-page-301': page301,
  'conchologia-1849-page-260': conchologia260,
  'bhl-1907-page-36': page36,
  'bhl-1907-page-76': page76,
  'bhl-1907-page-261': page261,
  'conchologia-1849-page-20': conchologia20,
  'conchologia-1849-page-80': conchologia80,
  'conchologia-1849-page-160': conchologia160,
  'conchologia-1849-page-460': conchologia460
};

type ResultRecord = {
  schemaVersion: 1;
  engine: 'paddleocr-js' | 'tesseract-js';
  engineVersion: string;
  model: string;
  fixtureId: string;
  imageSha256: string;
  groundTruthSha256: string;
  text: string;
  timing: { initializationMs: number; inferenceMs: number };
  runtime: { backend: string; worker: boolean; ortVersion?: string };
  metrics: ReturnType<typeof measureOcrAccuracy>;
};

const status = document.querySelector<HTMLParagraphElement>('#status')!;
const output = document.querySelector<HTMLPreElement>('#results')!;
const runButton = document.querySelector<HTMLButtonElement>('#run')!;
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const engineSelect = document.querySelector<HTMLSelectElement>('#engine')!;
const modelSelect = document.querySelector<HTMLSelectElement>('#model')!;
let records: ResultRecord[] = [];

async function sha256(bytes: ArrayBuffer | string): Promise<string> {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join(
    ''
  );
}

async function loadFixture(fixture: Fixture): Promise<{ image: Blob; groundTruth: string }> {
  const imageResponse = await fetch(fixture.imageUrl, { cache: 'no-store' });
  if (!imageResponse.ok)
    throw new Error(`${fixture.id}: scan download failed (${imageResponse.status})`);
  const image = await imageResponse.blob();
  const groundTruth = groundTruthById[fixture.id];
  if (!groundTruth) throw new Error(`${fixture.id}: no expert transcription is mapped`);
  if (image.type !== 'image/webp')
    throw new Error(`${fixture.id}: expected WebP, received ${image.type}`);
  return { image, groundTruth };
}

runButton.addEventListener('click', async () => {
  runButton.disabled = true;
  downloadButton.disabled = true;
  records = [];
  output.textContent = '';
  let paddle: Awaited<ReturnType<typeof PaddleOCR.create>> | undefined;
  let tesseract: Awaited<ReturnType<typeof createWorker>> | undefined;
  const engine = engineSelect.value;
  try {
    status.textContent = `Initializing ${engine}…`;
    const initializationStart = performance.now();
    let ortVersion: string | undefined;
    if (engine === 'paddleocr-js') {
      if (!crossOriginIsolated) {
        throw new Error(
          'PaddleOCR.js requires COOP/COEP headers for its threaded WASM runtime. Use the supplied Vite server or preview configuration.'
        );
      }
      const runtimeResponse = await fetch('/ocr-benchmark/onnxruntime/version.json');
      if (!runtimeResponse.ok) {
        throw new Error(
          'ONNX Runtime WASM assets are missing. Run the copy-onnx-wasm script first.'
        );
      }
      const runtimeInfo = (await runtimeResponse.json()) as { version: string };
      ortVersion = runtimeInfo.version;
      paddle = await PaddleOCR.create({
        lang: 'en',
        ocrVersion: modelSelect.value,
        worker: true,
        ortOptions: {
          backend: 'wasm',
          wasmPaths: '/ocr-benchmark/onnxruntime/',
          numThreads: 1,
          simd: true
        }
      });
    } else {
      tesseract = await createWorker('eng', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract/core',
        langPath: '/tesseract/lang',
        gzip: true,
        workerBlobURL: false,
        cacheMethod: 'none'
      });
      await tesseract.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: '1'
      });
    }
    const initializationMs = performance.now() - initializationStart;

    for (const fixture of manifest.fixtures) {
      status.textContent = `Running ${engine} on ${fixture.id}…`;
      const { image, groundTruth } = await loadFixture(fixture);
      const imageBytes = await image.arrayBuffer();
      const imageSha256 = await sha256(imageBytes);
      const groundTruthSha256 = await sha256(groundTruth);
      const inferenceStart = performance.now();
      let text = '';
      let backend = 'wasm';
      if (paddle) {
        const [result] = await paddle.predict(image);
        text = result.items.map((item) => item.text).join('\n');
        backend = String(result.runtime?.provider ?? 'wasm');
      } else if (tesseract) {
        const recognition = await tesseract.recognize(image);
        text = recognition.data.text;
      }
      const inferenceMs = performance.now() - inferenceStart;
      const record: ResultRecord = {
        schemaVersion: 1,
        engine,
        engineVersion: engine === 'paddleocr-js' ? '0.4.2' : '7.0.0',
        model: engine === 'paddleocr-js' ? `${modelSelect.value}/en` : 'eng/4.0.0_best_int',
        fixtureId: fixture.id,
        imageSha256,
        groundTruthSha256,
        text,
        timing: { initializationMs, inferenceMs },
        runtime: { backend, worker: true, ...(ortVersion ? { ortVersion } : {}) },
        metrics: measureOcrAccuracy(groundTruth, text)
      };
      records.push(record);
      output.textContent +=
        JSON.stringify(
          {
            engine: record.engine,
            fixtureId: record.fixtureId,
            normalizedWer: record.metrics.normalized.wordErrorRate,
            normalizedCer: record.metrics.normalized.characterErrorRate,
            lineSequenceErrorRate: record.metrics.lineSequenceErrorRate,
            diplomaticWer: record.metrics.diplomatic.wordErrorRate,
            diplomaticCer: record.metrics.diplomatic.characterErrorRate,
            inferenceMs,
            imageSha256,
            groundTruthSha256
          },
          null,
          2
        ) + '\n';
    }

    const worstWer = [...records].sort(
      (a, b) => b.metrics.normalized.wordErrorRate - a.metrics.normalized.wordErrorRate
    )[0];
    const worstCer = [...records].sort(
      (a, b) => b.metrics.normalized.characterErrorRate - a.metrics.normalized.characterErrorRate
    )[0];
    const meanWer =
      records.reduce((sum, item) => sum + item.metrics.normalized.wordErrorRate, 0) /
      records.length;
    const meanCer =
      records.reduce((sum, item) => sum + item.metrics.normalized.characterErrorRate, 0) /
      records.length;
    output.textContent +=
      '\nSUMMARY\n' +
      JSON.stringify(
        {
          engine,
          pages: records.length,
          meanNormalizedWer: meanWer,
          meanNormalizedCer: meanCer,
          meanLineSequenceErrorRate:
            records.reduce((sum, item) => sum + item.metrics.lineSequenceErrorRate, 0) /
            records.length,
          worstPageByWer: worstWer?.fixtureId,
          worstNormalizedWer: worstWer?.metrics.normalized.wordErrorRate,
          worstPageByCer: worstCer?.fixtureId,
          worstNormalizedCer: worstCer?.metrics.normalized.characterErrorRate
        },
        null,
        2
      );
    status.textContent =
      'Completed. Export JSONL; compare only records with matching scan and transcription hashes.';
    downloadButton.disabled = false;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    await paddle?.dispose();
    await tesseract?.terminate();
    runButton.disabled = false;
  }
});

downloadButton.addEventListener('click', () => {
  const jsonl = records.map((record) => JSON.stringify(record)).join('\n') + '\n';
  const url = URL.createObjectURL(new Blob([jsonl], { type: 'application/x-ndjson' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${engineSelect.value}-benchmark.jsonl`;
  link.click();
  URL.revokeObjectURL(url);
});

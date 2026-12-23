import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createWorker, PSM } from 'tesseract.js';
import { measureOcrAccuracy } from '../src/lib/pdf/ocr-accuracy';

const BHL_IMAGE_URL =
  'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0019_full.webp';

interface OcrExperiment {
  name: string;
  pageSegMode: number;
  thresholdingMethod: 0 | 1 | 2;
  windowSize?: number;
  kFactor?: number;
  dpi?: number;
}

const EXPERIMENTS: OcrExperiment[] = [
  { name: 'auto-otsu-baseline', pageSegMode: PSM.AUTO, thresholdingMethod: 0 },
  { name: 'single-column-otsu', pageSegMode: PSM.SINGLE_COLUMN, thresholdingMethod: 0 },
  { name: 'single-block-otsu', pageSegMode: PSM.SINGLE_BLOCK, thresholdingMethod: 0 },
  { name: 'sparse-text-otsu', pageSegMode: PSM.SPARSE_TEXT, thresholdingMethod: 0 },
  { name: 'auto-adaptive-otsu', pageSegMode: PSM.AUTO, thresholdingMethod: 1 },
  { name: 'single-column-adaptive-otsu', pageSegMode: PSM.SINGLE_COLUMN, thresholdingMethod: 1 },
  { name: 'auto-sauvola', pageSegMode: PSM.AUTO, thresholdingMethod: 2 },
  { name: 'single-column-sauvola', pageSegMode: PSM.SINGLE_COLUMN, thresholdingMethod: 2 },
  {
    name: 'single-column-sauvola-dpi-300',
    pageSegMode: PSM.SINGLE_COLUMN,
    thresholdingMethod: 2,
    dpi: 300
  }
];

test('benchmarks Tesseract segmentation and thresholding against pinned BHL ground truth @deep', async ({
  page
}) => {
  test.setTimeout(480_000);

  const imageResponse = await fetch(BHL_IMAGE_URL);
  expect(imageResponse.ok, 'Pinned BHL scan should be downloadable').toBeTruthy();
  const imageBytes = Buffer.from(await imageResponse.arrayBuffer());
  const imageSha256 = createHash('sha256').update(imageBytes).digest('hex');

  const expectedText = await readFile(
    new URL('./fixtures/bhl-1907-page-19.txt', import.meta.url),
    'utf8'
  );
  const expectedTextSha256 = createHash('sha256').update(expectedText).digest('hex');

  const imagePage = await page.context().newPage();
  await imagePage.setViewportSize({ width: 2293, height: 3062 });
  await imagePage.setContent(
    '<!doctype html><html><head><style>html,body{margin:0;padding:0;width:2293px;height:3062px;overflow:hidden}img{display:block;width:2293px;height:3062px}</style></head><body><img src="data:image/webp;base64,' +
      imageBytes.toString('base64') +
      '" alt="Pinned BHL page 19 scan"></body></html>'
  );
  await imagePage.waitForFunction(() => {
    const image = document.querySelector('img');
    return (
      image instanceof HTMLImageElement &&
      image.complete &&
      image.naturalWidth === 2293 &&
      image.naturalHeight === 3062
    );
  });
  const pngBytes = await imagePage.screenshot({ fullPage: true, type: 'png' });
  await imagePage.close();

  const projectRoot = process.cwd();
  const worker = await createWorker('eng', 1, {
    workerPath: resolve(projectRoot, 'node_modules/tesseract.js/src/worker-script/node/index.js'),
    corePath: resolve(projectRoot, 'node_modules/tesseract.js-core'),
    langPath: resolve(projectRoot, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int'),
    gzip: true,
    cacheMethod: 'none'
  });

  const results: Array<Record<string, unknown>> = [];
  try {
    for (const experiment of EXPERIMENTS) {
      await worker.setParameters({
        tessedit_pageseg_mode: String(experiment.pageSegMode),
        preserve_interword_spaces: '1',
        thresholding_method: String(experiment.thresholdingMethod),
        thresholding_window_size: String(experiment.windowSize ?? 0.33),
        thresholding_kfactor: String(experiment.kFactor ?? 0.34),
        ...(experiment.dpi ? { user_defined_dpi: String(experiment.dpi) } : {})
      });

      const recognition = await worker.recognize(pngBytes, {}, { blocks: true });
      const accuracy = measureOcrAccuracy(expectedText, recognition.data.text);
      const result = {
        name: experiment.name,
        pageSegMode: experiment.pageSegMode,
        thresholdingMethod: experiment.thresholdingMethod,
        dpi: experiment.dpi ?? null,
        confidence: recognition.data.confidence,
        recognizedWords: accuracy.normalized.recognizedWords,
        normalizedWer: accuracy.normalized.wordErrorRate,
        normalizedCer: accuracy.normalized.characterErrorRate,
        diplomaticWer: accuracy.diplomatic.wordErrorRate,
        diplomaticCer: accuracy.diplomatic.characterErrorRate,
        outputCharacters: recognition.data.text.length
      };
      results.push(result);
      console.log('[bhl-ocr-parameter-experiment] ' + JSON.stringify(result));
    }
  } finally {
    await worker.terminate();
  }

  const baseline = results.find((result) => result.name === 'auto-otsu-baseline');
  expect(baseline).toBeTruthy();
  expect(results).toHaveLength(EXPERIMENTS.length);
  for (const result of results) {
    expect(Number.isFinite(result.normalizedWer)).toBe(true);
    expect(Number.isFinite(result.normalizedCer)).toBe(true);
    expect(Number(result.outputCharacters)).toBeGreaterThan(300);
  }

  console.log(
    '[bhl-ocr-parameter-experiment-summary] ' +
      JSON.stringify({
        imageSha256,
        expectedTextSha256,
        imageDimensions: { width: 2293, height: 3062 },
        tesseractJsVersion: '7.0.0',
        languageModel: '@tesseract.js-data/eng@1.0.0 (4.0.0_best_int)',
        baseline: baseline,
        candidates: results
          .filter((result) => result.name !== 'auto-otsu-baseline')
          .sort((first, second) => Number(first.normalizedWer) - Number(second.normalizedWer))
      })
  );
});

interface GroundTruthScan {
  name: string;
  imageUrl: string;
  groundTruthPath: string;
  width: number;
  height: number;
}

const MULTI_PAGE_SCANS: GroundTruthScan[] = [
  {
    name: 'birds-of-great-britain-1907-page-23',
    imageUrl:
      'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0023_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-23.txt',
    width: 2293,
    height: 3062
  },
  {
    name: 'birds-of-great-britain-1907-page-25',
    imageUrl:
      'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0025_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-25.txt',
    width: 2293,
    height: 3062
  },
  {
    name: 'birds-of-great-britain-1907-page-26',
    imageUrl:
      'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0026_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-26.txt',
    width: 2293,
    height: 3062
  },
  {
    name: 'birds-of-great-britain-1907-page-41',
    imageUrl:
      'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0041_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-41.txt',
    width: 2293,
    height: 3062
  },
  {
    name: 'birds-of-great-britain-1907-page-51',
    imageUrl:
      'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0051_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-51.txt',
    width: 2293,
    height: 3062
  },
  {
    name: 'conchologia-iconica-1849-page-60',
    imageUrl:
      'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/conchologiaiconi05reev/conchologiaiconi05reev_0060_full.webp',
    groundTruthPath: './fixtures/conchologia-1849-page-60.txt',
    width: 2453,
    height: 3167
  }
];

const MULTI_PAGE_EXPERIMENTS = [
  { name: 'auto-otsu', pageSegMode: PSM.AUTO, thresholdingMethod: 0 },
  { name: 'single-column-otsu', pageSegMode: PSM.SINGLE_COLUMN, thresholdingMethod: 0 },
  { name: 'auto-sauvola', pageSegMode: PSM.AUTO, thresholdingMethod: 2 },
  { name: 'single-column-sauvola', pageSegMode: PSM.SINGLE_COLUMN, thresholdingMethod: 2 }
] as const;

test('compares Otsu and Sauvola across six expert-transcribed historical scan pages @deep', async ({
  page
}) => {
  test.setTimeout(480_000);

  const projectRoot = process.cwd();
  const worker = await createWorker('eng', 1, {
    workerPath: resolve(projectRoot, 'node_modules/tesseract.js/src/worker-script/node/index.js'),
    corePath: resolve(projectRoot, 'node_modules/tesseract.js-core'),
    langPath: resolve(projectRoot, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int'),
    gzip: true,
    cacheMethod: 'none'
  });

  const results: Array<{
    scan: string;
    experiment: string;
    normalizedWer: number;
    normalizedCer: number;
    diplomaticWer: number;
    diplomaticCer: number;
    confidence: number;
    expectedWords: number;
    recognizedWords: number;
  }> = [];

  try {
    for (const scan of MULTI_PAGE_SCANS) {
      const response = await fetch(scan.imageUrl);
      expect(response.ok, scan.name + ' scan should be downloadable').toBeTruthy();
      expect(response.headers.get('content-type')).toContain('image/webp');
      const imageBytes = Buffer.from(await response.arrayBuffer());
      const imageSha256 = createHash('sha256').update(imageBytes).digest('hex');
      const expectedText = await readFile(new URL(scan.groundTruthPath, import.meta.url), 'utf8');
      const expectedTextSha256 = createHash('sha256').update(expectedText).digest('hex');

      const imagePage = await page.context().newPage();
      await imagePage.setViewportSize({ width: scan.width, height: scan.height });
      await imagePage.setContent(
        '<!doctype html><html><head><style>html,body{margin:0;padding:0;width:' +
          scan.width +
          'px;height:' +
          scan.height +
          'px;overflow:hidden}img{display:block;width:' +
          scan.width +
          'px;height:' +
          scan.height +
          'px}</style></head><body><img src="data:image/webp;base64,' +
          imageBytes.toString('base64') +
          '" alt="' +
          scan.name +
          '"></body></html>'
      );
      await imagePage.waitForFunction(
        ({ width, height }) => {
          const image = document.querySelector('img');
          return (
            image instanceof HTMLImageElement &&
            image.complete &&
            image.naturalWidth === width &&
            image.naturalHeight === height
          );
        },
        { width: scan.width, height: scan.height }
      );
      const pngBytes = await imagePage.screenshot({ fullPage: true, type: 'png' });
      await imagePage.close();

      for (const experiment of MULTI_PAGE_EXPERIMENTS) {
        await worker.setParameters({
          tessedit_pageseg_mode: String(experiment.pageSegMode),
          preserve_interword_spaces: '1',
          thresholding_method: String(experiment.thresholdingMethod),
          thresholding_window_size: '0.33',
          thresholding_kfactor: '0.34'
        });

        const recognition = await worker.recognize(pngBytes);
        const accuracy = measureOcrAccuracy(expectedText, recognition.data.text);
        const result = {
          scan: scan.name,
          experiment: experiment.name,
          normalizedWer: accuracy.normalized.wordErrorRate,
          normalizedCer: accuracy.normalized.characterErrorRate,
          diplomaticWer: accuracy.diplomatic.wordErrorRate,
          diplomaticCer: accuracy.diplomatic.characterErrorRate,
          confidence: recognition.data.confidence,
          expectedWords: accuracy.normalized.expectedWords,
          recognizedWords: accuracy.normalized.recognizedWords
        };
        results.push(result);
        console.log(
          '[bhl-multipage-ocr-experiment] ' +
            JSON.stringify({
              ...result,
              imageSha256,
              expectedTextSha256,
              imageDimensions: { width: scan.width, height: scan.height }
            })
        );
      }
    }
  } finally {
    await worker.terminate();
  }

  expect(results).toHaveLength(MULTI_PAGE_SCANS.length * MULTI_PAGE_EXPERIMENTS.length);
  for (const result of results) {
    expect(Number.isFinite(result.normalizedWer)).toBe(true);
    expect(Number.isFinite(result.normalizedCer)).toBe(true);
    expect(result.expectedWords).toBeGreaterThan(10);
    expect(result.recognizedWords).toBeGreaterThan(5);
  }

  const summary = MULTI_PAGE_EXPERIMENTS.map((experiment) => {
    const matching = results.filter((result) => result.experiment === experiment.name);
    const average = (select: (result: (typeof results)[number]) => number) =>
      matching.reduce((total, result) => total + select(result), 0) / matching.length;
    return {
      name: experiment.name,
      pages: matching.length,
      meanNormalizedWer: average((result) => result.normalizedWer),
      meanNormalizedCer: average((result) => result.normalizedCer),
      worstNormalizedWer: Math.max(...matching.map((result) => result.normalizedWer)),
      worstNormalizedCer: Math.max(...matching.map((result) => result.normalizedCer))
    };
  });
  console.log('[bhl-multipage-ocr-summary] ' + JSON.stringify(summary));
});

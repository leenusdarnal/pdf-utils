import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { measureOcrAccuracy } from '../src/lib/pdf/ocr-accuracy';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

const DATASET_REVISION = 'b7bda5fac0471d6d2237360abc799c6d13559465';
const DATASET_BASE =
  'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/' + DATASET_REVISION;

interface RealScanFixture {
  name: string;
  imagePath: string;
  groundTruthPath: string;
  width: number;
  height: number;
  imageSha256: string;
  groundTruthSha256: string;
}

const REAL_SCANS: RealScanFixture[] = [
  {
    name: 'Birds of Great Britain and Ireland (1907), page 19',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0019_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-19.txt',
    width: 2293,
    height: 3062,
    imageSha256: '1aa155ae6f3e224c8d81df2a14f27b8ff195dce48eca8dbc6ec3d3ca92e4ad6e',
    groundTruthSha256: 'c63c591a1970f8ac7303fd44feb2572ed61efbbbe576103a178d62639b8a30ad'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 23',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0023_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-23.txt',
    width: 2293,
    height: 3062,
    imageSha256: 'bf386903f3b59397c2c0cc481026c87c56e59e4c4adcbfd9cdb01105d5084933',
    groundTruthSha256: '5bba392fe5c87ede1698ab2fc5e37e52b5c00ed15b8c6303a1e2e8d178642bb8'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 25',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0025_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-25.txt',
    width: 2293,
    height: 3062,
    imageSha256: '33ca5c531051075379dbaa1cb473a4413d9461a75b64d5cc867188ab0ff35656',
    groundTruthSha256: 'd5f778dc011c3eed3275eed025085e98dae29ff6247f7a237f2c2142ff08df83'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 26',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0026_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-26.txt',
    width: 2293,
    height: 3062,
    imageSha256: '8a2a7e7c29d32a09d6424a3e0341263046702d68e816bf729b057e6036aafbf7',
    groundTruthSha256: 'c4d77608fd1f7515478a4c4b8d76409834e5ab23fd388347b7f21cd71bb84874'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 36',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0036_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/bhl-1907-page-36.txt',
    width: 2293,
    height: 3062,
    imageSha256: '252af94faa7d893b883ce14e6201ba1d1ada5a313205a3d03a65d8b40c780e9e',
    groundTruthSha256: 'aa453edf07ec6fd44a24d2ba2c983f5c0dbb1a12472eeb52323bb8d61403bb41'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 41',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0041_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-41.txt',
    width: 2293,
    height: 3062,
    imageSha256: '4e1b7f863312cffe7cfe2a2b19a633ce19bc50a4fd56f16b2f619c4deff00e44',
    groundTruthSha256: '6a3009fe771a7a012de8adae948463d534b4397b39035ef1ec9061c87bd5454b'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 51',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0051_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-51.txt',
    width: 2293,
    height: 3062,
    imageSha256: '66788339f782867cdb8ade53ba4eca51b51f8fbd01752a2b8c7f909f840dd5c7',
    groundTruthSha256: 'c1157b6eeaccd3ec64ee131f3066e810d465038ef72194c4684be6423f25a106'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 76',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0076_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/bhl-1907-page-76.txt',
    width: 2293,
    height: 3062,
    imageSha256: 'b1728b1f0cc674b02d5f7c28e63be222b482de30d2c92e87180a6c51b66baeb2',
    groundTruthSha256: '9d1d37d0048fef0e9c99a14a3e051d006491d32005b1b991887a633e6ff8cc4d'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 261',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0261_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/bhl-1907-page-261.txt',
    width: 2293,
    height: 3062,
    imageSha256: '64d4ee408d53c30b54e534d805454151853eee25b81c168aba93ed64bbd652cb',
    groundTruthSha256: '8d33411e9d5c0a4e7530920e1844b82fb9994104cb4970c150fb6ff53dc79bb1'
  },
  {
    name: 'Birds of Great Britain and Ireland (1907), page 301',
    imagePath: 'images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0301_full.webp',
    groundTruthPath: './fixtures/bhl-1907-page-301.txt',
    width: 2293,
    height: 3062,
    imageSha256: 'b43b9e53c27d1201162aa3d82a4b6fb12f65ce0af6de6cacbda374b41355efcc',
    groundTruthSha256: '340d18264a2470d559fcc0c43eaf4c5cd5211a992d6da8dd349887de70083dbc'
  },
  {
    name: 'Conchologia iconica (1849), page 20',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0020_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/conchologia-1849-page-20.txt',
    width: 2526,
    height: 3172,
    imageSha256: '1bbd5f4b63bd7ba4e375db6b4a9435e6149067e3b4d96c190c374f0e7f990c83',
    groundTruthSha256: 'dd860eab28e45e2fcdde4eeca4b20c0b4a6faa5cea9fa0e72a53da5e6b4a4fc2'
  },
  {
    name: 'Conchologia iconica (1849), page 60',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0060_full.webp',
    groundTruthPath: './fixtures/conchologia-1849-page-60.txt',
    width: 2453,
    height: 3167,
    imageSha256: '8778610ec729c70a574f358237dcc709ad14f4840ada1414c0bcb2f8a52a2cab',
    groundTruthSha256: '4ac6fa86afb3271cf2a9df33307c89057e29d9901f5c8f859f825b853f445593'
  },
  {
    name: 'Conchologia iconica (1849), page 80',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0080_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/conchologia-1849-page-80.txt',
    width: 2453,
    height: 3167,
    imageSha256: '6f3179815e6cf94dd4f860c043c5c44c2b30fd6483b0a8382ee717e7391242ba',
    groundTruthSha256: '5574ace81f044a3901b1975af4c637216cf2a6363edf381379314da6d7cdbaf5'
  },
  {
    name: 'Conchologia iconica (1849), page 160',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0160_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/conchologia-1849-page-160.txt',
    width: 2368,
    height: 3167,
    imageSha256: '17c672d88e77f05887b94e873919f2f2808d31a181ea8d2dc12f583e5daad0d4',
    groundTruthSha256: '768da908bc215547fc3bdf50502351ce6101b7c330df8b47aa75691e11e10e91'
  },
  {
    name: 'Conchologia iconica (1849), page 260',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0260_full.webp',
    groundTruthPath: './fixtures/conchologia-1849-page-260.txt',
    width: 2368,
    height: 3167,
    imageSha256: 'fc1579462667857efa793a4a6fae28e99b5c081b006cde5d11c243ce732439fd',
    groundTruthSha256: 'd1474d817de7df164c44b1f6f7f7829aaa4cc8b3d18ae316a93fa677e91d976e'
  },
  {
    name: 'Conchologia iconica (1849), page 460',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0460_full.webp',
    groundTruthPath: './fixtures/finebooks-gt/conchologia-1849-page-460.txt',
    width: 2368,
    height: 3167,
    imageSha256: 'be1e9e7de0c9649ed21eadeb684be6d2ffb8ad947933a2a939292a3df70957e9',
    groundTruthSha256: '969cc909a3c86b522c265d7682d3f7673e4de9c0de2e312de7cdd540a510cf44'
  }
];

interface PreparedScan {
  name: string;
  expectedText: string;
}

async function createRepresentativeScanPdf(
  page: Page
): Promise<{ bytes: Buffer; scans: PreparedScan[] }> {
  const document = await PDFDocument.create();
  const preparedScans: PreparedScan[] = [];

  for (const fixture of REAL_SCANS) {
    const imageUrl = DATASET_BASE + '/' + fixture.imagePath;
    const response = await fetch(imageUrl);
    expect(response.ok, fixture.name + ' image should be available').toBeTruthy();
    expect(response.headers.get('content-type')).toContain('image/webp');

    const imageBytes = Buffer.from(await response.arrayBuffer());
    const imageSha256 = createHash('sha256').update(imageBytes).digest('hex');
    expect(imageSha256, fixture.name + ' source image SHA-256').toBe(fixture.imageSha256);

    const expectedText = await readFile(new URL(fixture.groundTruthPath, import.meta.url), 'utf8');
    const groundTruthSha256 = createHash('sha256').update(expectedText).digest('hex');
    expect(groundTruthSha256, fixture.name + ' transcription SHA-256').toBe(
      fixture.groundTruthSha256
    );

    const imagePage = await page.context().newPage();
    await imagePage.setViewportSize({ width: fixture.width, height: fixture.height });
    await imagePage.setContent(
      '<!doctype html><html><head><style>html,body{margin:0;padding:0;width:' +
        fixture.width +
        'px;height:' +
        fixture.height +
        'px;overflow:hidden}img{display:block;width:' +
        fixture.width +
        'px;height:' +
        fixture.height +
        'px}</style></head><body><img src="data:image/webp;base64,' +
        imageBytes.toString('base64') +
        '" alt="' +
        fixture.name +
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
      { width: fixture.width, height: fixture.height }
    );
    const pngBytes = await imagePage.screenshot({ fullPage: true, type: 'png' });
    await imagePage.close();

    const image = await document.embedPng(pngBytes);
    const pageWidth = fixture.width / 2;
    const pageHeight = fixture.height / 2;
    const pdfPage = document.addPage([pageWidth, pageHeight]);
    pdfPage.drawImage(image, { x: 0, y: 0, width: pageWidth, height: pageHeight });
    preparedScans.push({ name: fixture.name, expectedText });
  }

  return { bytes: Buffer.from(await document.save()), scans: preparedScans };
}

function getPageTexts(value: string): string[] {
  return value
    .split('\f')
    .map((text) => text.trim())
    .filter(Boolean);
}

function average(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

test('runs production English OCR on sixteen pinned real scans and measures accuracy, order and performance @deep', async ({
  page
}) => {
  // Sixteen full-resolution pages exercise sequential processing without remote OCR or extra engines.
  test.setTimeout(360_000);

  const source = await createRepresentativeScanPdf(page);
  const sourceDocument = await PDFDocument.load(source.bytes);
  expect(sourceDocument.getPageCount()).toBe(REAL_SCANS.length);

  const network = monitorExternalRequests(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');

  try {
    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
    await expect(page.getByRole('heading', { name: 'Searchable OCR' })).toBeVisible({
      timeout: 60_000
    });
    await expect(page.getByText('Choose a scanned PDF')).toBeVisible({ timeout: 30_000 });
    const ocrFileInput = page.locator('#ocr-file-input');
    await expect(ocrFileInput).toBeAttached({ timeout: 30_000 });
    await ocrFileInput.setInputFiles({
      name: 'representative-english-16-real-scans.pdf',
      mimeType: 'application/pdf',
      buffer: source.bytes
    });

    await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
    const beforeMetrics = await cdp.send('Performance.getMetrics');
    const beforeHeapBytes =
      beforeMetrics.metrics.find((metric: { name: string }) => metric.name === 'JSHeapUsedSize')
        ?.value ?? null;
    const operationStartedAt = await page.evaluate(() => performance.now());

    let sampling = true;
    const runnerRssSamples = [process.memoryUsage().rss];
    const chromiumHeapSamples: number[] = [];
    const memorySampler = (async () => {
      while (sampling) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (sampling) {
          runnerRssSamples.push(process.memoryUsage().rss);
          const metrics = await cdp.send('Performance.getMetrics');
          const heapBytes = metrics.metrics.find(
            (metric: { name: string }) => metric.name === 'JSHeapUsedSize'
          )?.value;
          if (typeof heapBytes === 'number') chromiumHeapSamples.push(heapBytes);
        }
      }
    })();

    await page.getByRole('button', { name: 'Make searchable' }).click();
    try {
      await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible(
        {
          timeout: 300_000
        }
      );
    } finally {
      sampling = false;
      await memorySampler;
    }

    const elapsedMs = await page.evaluate((start) => performance.now() - start, operationStartedAt);
    const afterMetrics = await cdp.send('Performance.getMetrics');
    const afterHeapBytes =
      afterMetrics.metrics.find((metric: { name: string }) => metric.name === 'JSHeapUsedSize')
        ?.value ?? null;

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PDF' }).click()
    ]);
    expect(download.suggestedFilename()).toBe(
      'representative-english-16-real-scans-searchable.pdf'
    );
    const outputPath = await download.path();
    expect(outputPath).toBeTruthy();

    const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
    expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
    expect(pdfInfo.stdout).toMatch(/Pages:\s+16/);

    const rawExtraction = spawnSync('pdftotext', ['-raw', outputPath!, '-'], {
      encoding: 'utf8'
    });
    expect(rawExtraction.status, rawExtraction.stderr).toBe(0);
    const popplerPages = getPageTexts(rawExtraction.stdout);
    expect(popplerPages).toHaveLength(source.scans.length);

    const outputBytes = new Uint8Array(await readFile(outputPath!));
    const loadingTask = pdfjs.getDocument({ data: outputBytes });
    const parsedPdf = await loadingTask.promise;
    const pdfJsPages: string[] = [];
    try {
      expect(parsedPdf.numPages).toBe(source.scans.length);
      for (let pageNumber = 1; pageNumber <= parsedPdf.numPages; pageNumber += 1) {
        const pdfPage = await parsedPdf.getPage(pageNumber);
        const textContent = await pdfPage.getTextContent();
        pdfJsPages.push(
          textContent.items
            .flatMap((item) => ('str' in item && item.str ? [item.str] : []))
            .join('\n')
        );
        pdfPage.cleanup();
      }
    } finally {
      await loadingTask.destroy();
    }

    const pageMetrics = source.scans.map((scan, index) => {
      const poppler = measureOcrAccuracy(scan.expectedText, popplerPages[index]);
      const pdfJs = measureOcrAccuracy(scan.expectedText, pdfJsPages[index]);
      return {
        page: index + 1,
        scan: scan.name,
        poppler: {
          normalizedWer: poppler.normalized.wordErrorRate,
          normalizedCer: poppler.normalized.characterErrorRate,
          lineSequenceError: poppler.lineSequenceErrorRate,
          wordOrderError: poppler.wordOrderErrorRate,
          wordOrderComparedWords: poppler.wordOrderComparedWords,
          recognizedWords: poppler.normalized.recognizedWords
        },
        pdfJs: {
          normalizedWer: pdfJs.normalized.wordErrorRate,
          normalizedCer: pdfJs.normalized.characterErrorRate,
          lineSequenceError: pdfJs.lineSequenceErrorRate,
          wordOrderError: pdfJs.wordOrderErrorRate,
          wordOrderComparedWords: pdfJs.wordOrderComparedWords,
          recognizedWords: pdfJs.normalized.recognizedWords
        }
      };
    });

    const popplerWers = pageMetrics.map((result) => result.poppler.normalizedWer);
    const popplerCers = pageMetrics.map((result) => result.poppler.normalizedCer);
    const pdfJsWers = pageMetrics.map((result) => result.pdfJs.normalizedWer);
    const pdfJsCers = pageMetrics.map((result) => result.pdfJs.normalizedCer);
    const worstPopplerWer = pageMetrics.reduce((worst, current) =>
      current.poppler.normalizedWer > worst.poppler.normalizedWer ? current : worst
    );
    const worstPopplerCer = pageMetrics.reduce((worst, current) =>
      current.poppler.normalizedCer > worst.poppler.normalizedCer ? current : worst
    );
    const worstPdfJsWer = pageMetrics.reduce((worst, current) =>
      current.pdfJs.normalizedWer > worst.pdfJs.normalizedWer ? current : worst
    );
    const worstPdfJsCer = pageMetrics.reduce((worst, current) =>
      current.pdfJs.normalizedCer > worst.pdfJs.normalizedCer ? current : worst
    );
    const popplerWordOrderErrors = pageMetrics
      .map((result) => result.poppler.wordOrderError)
      .filter((value): value is number => value !== null);
    const pdfJsWordOrderErrors = pageMetrics
      .map((result) => result.pdfJs.wordOrderError)
      .filter((value): value is number => value !== null);
    const runnerRssPeakBytes = Math.max(...runnerRssSamples);
    const chromiumHeapPeakBytes = chromiumHeapSamples.length
      ? Math.max(...chromiumHeapSamples)
      : null;
    const benchmark = {
      corpus: {
        pages: source.scans.length,
        source: 'FineBooks BHL IMPACT Ground Truth',
        revision: DATASET_REVISION,
        transcriptionLicense: 'CC-BY-3.0',
        books: ['Birds of Great Britain and Ireland (1907)', 'Conchologia iconica (1849)']
      },
      engine: 'Tesseract.js 7 / eng 4.0.0_best_int / PSM.AUTO',
      elapsedMs: Math.round(elapsedMs),
      millisecondsPerPage: Math.round(elapsedMs / source.scans.length),
      throughputPagesPerMinute: Number((source.scans.length / (elapsedMs / 60_000)).toFixed(2)),
      runnerRssPeakMiB: Number((runnerRssPeakBytes / 1024 / 1024).toFixed(1)),
      runnerRssGrowthMiB: Number(
        ((runnerRssPeakBytes - runnerRssSamples[0]) / 1024 / 1024).toFixed(1)
      ),
      chromiumMainThreadHeapPeakMiB:
        chromiumHeapPeakBytes === null
          ? null
          : Number((chromiumHeapPeakBytes / 1024 / 1024).toFixed(1)),
      chromiumMainThreadHeapBeforeMiB:
        beforeHeapBytes === null ? null : Number((beforeHeapBytes / 1024 / 1024).toFixed(1)),
      chromiumMainThreadHeapAfterMiB:
        afterHeapBytes === null ? null : Number((afterHeapBytes / 1024 / 1024).toFixed(1)),
      pageMetrics,
      summary: {
        popplerMeanWer: average(popplerWers),
        popplerMeanCer: average(popplerCers),
        popplerWorstWer: worstPopplerWer.poppler.normalizedWer,
        popplerWorstWerPage: worstPopplerWer.scan,
        popplerWorstCer: worstPopplerCer.poppler.normalizedCer,
        popplerWorstCerPage: worstPopplerCer.scan,
        pdfJsMeanWer: average(pdfJsWers),
        pdfJsMeanCer: average(pdfJsCers),
        pdfJsWorstWer: worstPdfJsWer.pdfJs.normalizedWer,
        pdfJsWorstWerPage: worstPdfJsWer.scan,
        pdfJsWorstCer: worstPdfJsCer.pdfJs.normalizedCer,
        pdfJsWorstCerPage: worstPdfJsCer.scan,
        popplerWorstLineSequenceError: Math.max(
          ...pageMetrics.map((result) => result.poppler.lineSequenceError)
        ),
        pdfJsWorstLineSequenceError: Math.max(
          ...pageMetrics.map((result) => result.pdfJs.lineSequenceError)
        ),
        popplerWorstWordOrderError: Math.max(...popplerWordOrderErrors),
        pdfJsWorstWordOrderError: Math.max(...pdfJsWordOrderErrors)
      }
    };
    console.log('[english-ocr-real-scan-acceptance] ' + JSON.stringify(benchmark));

    // Both PDF readers are scored independently; neither extraction path can hide a failure.
    // These are deliberately looser than a production promise: the corpus is
    // sixteen historical pages from two works, not a broad modern-document acceptance sample.
    expect(average(popplerWers)).toBeLessThanOrEqual(0.15);
    expect(average(popplerCers)).toBeLessThanOrEqual(0.08);
    expect(worstPopplerWer.poppler.normalizedWer).toBeLessThanOrEqual(0.25);
    expect(worstPopplerCer.poppler.normalizedCer).toBeLessThanOrEqual(0.15);
    expect(average(pdfJsWers)).toBeLessThanOrEqual(0.15);
    expect(average(pdfJsCers)).toBeLessThanOrEqual(0.08);
    expect(worstPdfJsWer.pdfJs.normalizedWer).toBeLessThanOrEqual(0.25);
    expect(worstPdfJsCer.pdfJs.normalizedCer).toBeLessThanOrEqual(0.15);
    expect(elapsedMs).toBeLessThanOrEqual(240_000);
    if (chromiumHeapPeakBytes !== null) {
      expect(chromiumHeapPeakBytes).toBeLessThanOrEqual(768 * 1024 * 1024);
    }
    expect(network.externalRequests()).toEqual([]);
  } finally {
    await cdp.detach().catch(() => undefined);
    network.stop();
  }
});

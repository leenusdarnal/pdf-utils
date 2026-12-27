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
    name: 'Conchologia iconica (1849), page 60',
    imagePath: 'images/conchologiaiconi05reev/conchologiaiconi05reev_0060_full.webp',
    groundTruthPath: './fixtures/conchologia-1849-page-60.txt',
    width: 2453,
    height: 3167,
    imageSha256: '8778610ec729c70a574f358237dcc709ad14f4840ada1414c0bcb2f8a52a2cab',
    groundTruthSha256: '4ac6fa86afb3271cf2a9df33307c89057e29d9901f5c8f859f825b853f445593'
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

test(
  'runs production English OCR on six pinned real scans and measures accuracy, order and performance @deep',
  async ({ page }) => {
    test.setTimeout(600_000);
  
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
      await page.locator('#ocr-file-input').setInputFiles({
        name: 'representative-english-real-scans.pdf',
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
        await expect(
          page.getByRole('heading', { name: 'Your searchable PDF is ready' })
        ).toBeVisible({
          timeout: 540_000
        });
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
      expect(download.suggestedFilename()).toBe('representative-english-real-scans-searchable.pdf');
      const outputPath = await download.path();
      expect(outputPath).toBeTruthy();
  
      const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
      expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
      expect(pdfInfo.stdout).toMatch(/Pages:\s+6/);
  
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
            recognizedWords: poppler.normalized.recognizedWords
          },
          pdfJs: {
            normalizedWer: pdfJs.normalized.wordErrorRate,
            normalizedCer: pdfJs.normalized.characterErrorRate,
            lineSequenceError: pdfJs.lineSequenceErrorRate,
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
          pdfJsWorstLineSequenceError: Math.max(
            ...pageMetrics.map((result) => result.pdfJs.lineSequenceError)
          )
        }
      };
      console.log('[english-ocr-real-scan-acceptance] ' + JSON.stringify(benchmark));
  
      // These are deliberately looser than a production promise: the corpus is
      // six historical pages, not a broad modern-document acceptance sample.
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
      await cdp.detach();
      network.stop();
    }
  }
);

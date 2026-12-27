import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { measureOcrAccuracy } from '../src/lib/pdf/ocr-accuracy';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

interface SyntheticOcrPage {
  lines: string[];
  layout: 'single' | 'table' | 'small' | 'degraded';
}

async function createSyntheticLayoutScanPdf(
  browserPage: Page
): Promise<{ buffer: Buffer; expectedText: string; expectedPages: string[] }> {
  const pages: SyntheticOcrPage[] = [
    {
      layout: 'single',
      lines: [
        'INVOICE',
        'INVOICE NUMBER 1042',
        'DATE 27 DECEMBER 2026',
        'BILL TO CUSTOMER ACCOUNT',
        'ITEMS ORDERED',
        'NOTEBOOK TWO 120',
        'PENCIL FOUR 40',
        'TOTAL 160'
      ]
    },
    {
      layout: 'table',
      lines: [
        'DELIVERY RECEIPT',
        'DESCRIPTION QTY AMOUNT',
        'NOTEBOOK 2 120',
        'PENCIL 4 40',
        'FOLDER 3 90',
        'TOTAL 250'
      ]
    },
    {
      layout: 'small',
      lines: [
        'STATEMENT SUMMARY',
        'ACCOUNT REFERENCE 2048',
        'OPENING BALANCE 500',
        'CREDIT 125',
        'DEBIT 75',
        'CLOSING BALANCE 550',
        'PLEASE KEEP THIS STATEMENT FOR YOUR RECORDS'
      ]
    },
    {
      layout: 'degraded',
      lines: [
        'RECEIPT',
        'DATE 12 06 2026',
        'ITEM DESCRIPTION QTY TOTAL',
        'NOTEBOOK 2 120',
        'PENCIL 4 40',
        'FOLDER 3 90',
        'TOTAL 250',
        'THANK YOU'
      ]
    }
  ];

  const encodedPages = await browserPage.evaluate((sourcePages) => {
    return sourcePages.map((sourcePage) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 1600;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is unavailable in this browser.');

      const degraded = sourcePage.layout === 'degraded';
      context.fillStyle = degraded ? '#f2f0e8' : '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = degraded ? '#4a4a4a' : '#111111';
      context.textBaseline = 'alphabetic';

      if (degraded) {
        // Controlled scan degradation: slight skew, low contrast and a small
        // blur while keeping exact ground truth and deterministic pixels.
        context.save();
        context.translate(canvas.width / 2, canvas.height / 2);
        context.rotate(0.004);
        context.translate(-canvas.width / 2, -canvas.height / 2);
        context.filter = 'blur(0.25px)';
        context.font = 'bold 48px Arial';
        sourcePage.lines.forEach((line, index) => {
          context.font = index === 0 ? 'bold 54px Arial' : '44px Arial';
          context.fillText(line, 90, 220 + index * 145);
        });
        context.restore();
      } else if (sourcePage.layout === 'table') {
        context.font = 'bold 56px Arial';
        context.fillText(sourcePage.lines[0], 90, 210);
        const columns = [
          { x: 90, value: 'DESCRIPTION' },
          { x: 790, value: 'QTY' },
          { x: 965, value: 'AMOUNT' }
        ];
        context.font = 'bold 42px Arial';
        for (const column of columns) context.fillText(column.value, column.x, 360);
        const rows = [
          ['NOTEBOOK', '2', '120'],
          ['PENCIL', '4', '40'],
          ['FOLDER', '3', '90'],
          ['TOTAL', '', '250']
        ];
        context.font = '44px Arial';
        rows.forEach((row, index) => {
          const y = 500 + index * 150;
          context.fillText(row[0], columns[0].x, y);
          if (row[1]) context.fillText(row[1], columns[1].x, y);
          context.fillText(row[2], columns[2].x, y);
        });
      } else {
        const isSmall = sourcePage.layout === 'small';
        context.font = isSmall ? '36px Arial' : 'bold 58px Arial';
        let y = isSmall ? 260 : 240;
        const lineHeight = isSmall ? 155 : 165;
        sourcePage.lines.forEach((line, index) => {
          if (isSmall && index > 0) context.font = '36px Arial';
          if (!isSmall && index > 0) context.font = '48px Arial';
          context.fillText(line, 90, y);
          y += lineHeight;
        });
      }

      return canvas.toDataURL('image/png').split(',')[1];
    });
  }, pages);

  const document = await PDFDocument.create();
  for (const encoded of encodedPages) {
    const image = await document.embedPng(Buffer.from(encoded, 'base64'));
    const pdfPage = document.addPage([600, 800]);
    pdfPage.drawImage(image, { x: 0, y: 0, width: 600, height: 800 });
  }

  return {
    buffer: Buffer.from(await document.save()),
    expectedText: pages.map((sourcePage) => sourcePage.lines.join('\n')).join('\n'),
    expectedPages: pages.map((sourcePage) => sourcePage.lines.join('\n'))
  };
}

async function createScannedPdf(page: Page): Promise<Buffer> {
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable in this browser.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#111111';
    context.font = 'bold 180px Arial';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('PDF 42', canvas.width / 2, canvas.height / 2);

    return canvas.toDataURL('image/png').split(',')[1];
  });

  const document = await PDFDocument.create();
  const image = await document.embedPng(Buffer.from(pngBase64, 'base64'));
  const pdfPage = document.addPage([612, 792]);
  pdfPage.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });

  return Buffer.from(await document.save());
}

test('opens the local searchable OCR workspace and explains its limits', async ({ page }) => {
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();

  await expect(page.getByRole('heading', { name: 'Searchable OCR' })).toBeVisible();
  await expect(page.getByText('English OCR only in this first version')).toBeVisible();
  await expect(page.getByText('Limit: 150 MB and 100 pages.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeDisabled();
});

test('runs the self-hosted English OCR engine and downloads a searchable PDF copy', async ({
  page
}) => {
  test.setTimeout(120_000);
  const network = monitorExternalRequests(page);

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();

  await page.locator('#ocr-file-input').setInputFiles({
    name: 'scanned-ocr-regression.pdf',
    mimeType: 'application/pdf',
    buffer: await createScannedPdf(page)
  });

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make searchable' }).click();

  await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible({
    timeout: 100_000
  });

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of scanned-ocr-regression-searchable.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', {
      name: 'View PDF — preview scanned-ocr-regression-searchable.pdf'
    })
  ).toBeVisible();

  await expect(page.getByText(/words added\./)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('scanned-ocr-regression-searchable.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+1/);

  const extractedText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extractedText.status, extractedText.stderr).toBe(0);
  const expectedText = 'PDF 42';
  const accuracy = measureOcrAccuracy(expectedText, extractedText.stdout);
  console.log('[synthetic-ocr-accuracy] ' + JSON.stringify(accuracy));
  expect(accuracy.normalized.wordAccuracy).toBeGreaterThanOrEqual(0.8);
  expect(accuracy.normalized.characterAccuracy).toBeGreaterThanOrEqual(0.9);
  const extractedWords = extractedText.stdout.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  expect(extractedWords).toContain('PDF');
  expect(extractedWords).toContain('42');
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('recognizes multi-page synthetic English layouts and verifies searchable output', async ({
  page
}) => {
  test.setTimeout(120_000);
  const network = monitorExternalRequests(page);
  const source = await createSyntheticLayoutScanPdf(page);
  const sourceDocument = await PDFDocument.load(source.buffer);
  expect(sourceDocument.getPageCount()).toBe(3);

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
  await page.locator('#ocr-file-input').setInputFiles({
    name: 'synthetic-english-layouts.pdf',
    mimeType: 'application/pdf',
    buffer: source.buffer
  });

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible({
    timeout: 100_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('synthetic-english-layouts-searchable.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+3/);

  const extracted = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extracted.status, extracted.stderr).toBe(0);
  const accuracy = measureOcrAccuracy(source.expectedText, extracted.stdout);
  const pageTexts = extracted.stdout
    .split('\f')
    .map((text) => text.trim())
    .filter(Boolean);
  expect(pageTexts).toHaveLength(4);
  const pageAccuracies = pageTexts.map((text, index) =>
    measureOcrAccuracy(source.expectedPages[index], text)
  );
  const singleColumnLineSequenceError = Math.max(
    pageAccuracies[0].lineSequenceErrorRate,
    pageAccuracies[2].lineSequenceErrorRate
  );
  const degradedPageAccuracy = pageAccuracies[3];

  console.log(
    '[synthetic-layout-ocr-accuracy] ' +
      JSON.stringify({
        pages: 4,
        expectedWords: accuracy.normalized.expectedWords,
        recognizedWords: accuracy.normalized.recognizedWords,
        normalizedWer: accuracy.normalized.wordErrorRate,
        normalizedCer: accuracy.normalized.characterErrorRate,
        singleColumnLineSequenceError,
        degradedPage: {
          normalizedWer: degradedPageAccuracy.normalized.wordErrorRate,
          normalizedCer: degradedPageAccuracy.normalized.characterErrorRate,
          lineSequenceError: degradedPageAccuracy.lineSequenceErrorRate
        },
        pageMetrics: pageAccuracies.map((pageAccuracy) => ({
          normalizedWer: pageAccuracy.normalized.wordErrorRate,
          normalizedCer: pageAccuracy.normalized.characterErrorRate
        }))
      })
  );

  expect(accuracy.normalized.expectedWords).toBeGreaterThanOrEqual(30);
  expect(accuracy.normalized.wordErrorRate).toBeLessThanOrEqual(0.1);
  expect(accuracy.normalized.characterErrorRate).toBeLessThanOrEqual(0.05);
  expect(singleColumnLineSequenceError).toBeLessThanOrEqual(0.2);
  expect(degradedPageAccuracy.normalized.wordErrorRate).toBeLessThanOrEqual(0.25);
  expect(degradedPageAccuracy.normalized.characterErrorRate).toBeLessThanOrEqual(0.15);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('creates a searchable copy from the external CC0 multi-page scan', async ({ page }) => {
  test.setTimeout(180_000);

  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const sourceBytes = Buffer.from(encoded.trim(), 'base64');
  const sourceDocument = await PDFDocument.load(sourceBytes);
  expect(sourceDocument.getPageCount()).toBe(3);

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
  await page.locator('#ocr-file-input').setInputFiles({
    name: 'external-cc0-scanned.pdf',
    mimeType: 'application/pdf',
    buffer: sourceBytes
  });

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible({
    timeout: 150_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('external-cc0-scanned-searchable.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+3/);

  const extractedText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extractedText.status, extractedText.stderr).toBe(0);
  expect(extractedText.stdout.trim().length).toBeGreaterThan(20);
});

test('benchmarks English OCR against a real public-domain BHL scan with expert ground truth', async ({
  page
}) => {
  test.setTimeout(240_000);

  const imageUrl =
    'https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0019_full.webp';
  const imageResponse = await fetch(imageUrl);
  expect(imageResponse.ok, 'The pinned BHL scan should be downloadable').toBeTruthy();
  expect(imageResponse.headers.get('content-type')).toContain('image/webp');
  const imageBytes = Buffer.from(await imageResponse.arrayBuffer());
  const imageSha256 = createHash('sha256').update(imageBytes).digest('hex');
  console.log(
    '[bhl-ocr-fixture] ' +
      JSON.stringify({
        imageSha256,
        imageBytes: imageBytes.length,
        source: imageUrl
      })
  );

  const imagePage = await page.context().newPage();
  await imagePage.setViewportSize({ width: 2293, height: 3062 });
  await imagePage.setContent(
    '<!doctype html><html><head><style>html,body{margin:0;padding:0;width:2293px;height:3062px;overflow:hidden}img{display:block;width:2293px;height:3062px}</style></head><body><img src="' +
      imageUrl +
      '" alt="BHL page 19 scan"></body></html>'
  );
  await imagePage.waitForFunction(() => {
    const image = document.querySelector('img');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth === 2293;
  });
  const dimensions = await imagePage.locator('img').evaluate((image) => ({
    width: (image as HTMLImageElement).naturalWidth,
    height: (image as HTMLImageElement).naturalHeight
  }));
  expect(dimensions).toEqual({ width: 2293, height: 3062 });
  const pngBytes = await imagePage.screenshot({ fullPage: true, type: 'png' });
  await imagePage.close();

  const document = await PDFDocument.create();
  const scan = await document.embedPng(pngBytes);
  // At the existing 2x PDF.js render scale, half-pixel PDF point dimensions
  // reproduce the scan's native 2293×3062 pixels without downsampling or
  // stretching it into a standard letter-sized page.
  const pageWidth = dimensions.width / 2;
  const pageHeight = dimensions.height / 2;
  const pdfPage = document.addPage([pageWidth, pageHeight]);
  pdfPage.drawImage(scan, { x: 0, y: 0, width: pageWidth, height: pageHeight });
  const sourceBytes = Buffer.from(await document.save());

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
  await page.locator('#ocr-file-input').setInputFiles({
    name: 'bhl-1907-page-19.pdf',
    mimeType: 'application/pdf',
    buffer: sourceBytes
  });

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible({
    timeout: 210_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('bhl-1907-page-19-searchable.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+1/);

  const outputDocument = await PDFDocument.load(await readFile(outputPath!));
  const outputPage = outputDocument.getPage(0);
  expect(outputPage.getWidth()).toBeCloseTo(dimensions.width / 2, 5);
  expect(outputPage.getHeight()).toBeCloseTo(dimensions.height / 2, 5);

  const expectedText = await readFile(
    new URL('./fixtures/bhl-1907-page-19.txt', import.meta.url),
    'utf8'
  );

  // Compare Poppler and PDF.js extraction modes independently. The OCR words are rendered invisibly.
  // Raw Poppler and PDF.js preserve their content-stream order; default/layout extraction can
  // reorder the separately positioned word objects by geometry and severely damage reading order.
  const extractionModes = [
    { name: 'poppler-default', args: [outputPath!, '-'] },
    { name: 'poppler-raw', args: ['-raw', outputPath!, '-'] },
    { name: 'poppler-layout', args: ['-layout', outputPath!, '-'] }
  ] as const;
  const extractionResults = extractionModes.map((mode) => {
    const result = spawnSync('pdftotext', mode.args, { encoding: 'utf8' });
    expect(result.status, mode.name + ': ' + result.stderr).toBe(0);
    const metrics = measureOcrAccuracy(expectedText, result.stdout);
    console.log(
      '[bhl-pdf-extraction-diagnostic] ' +
        JSON.stringify({ mode: mode.name, accuracy: metrics, characters: result.stdout.length })
    );
    return { name: mode.name, text: result.stdout, accuracy: metrics };
  });

  const pdfBytes = new Uint8Array(await readFile(outputPath!));
  const loadingTask = pdfjs.getDocument({ data: pdfBytes });
  const parsedPdf = await loadingTask.promise;
  let pdfJsText = '';
  try {
    for (let pageNumber = 1; pageNumber <= parsedPdf.numPages; pageNumber += 1) {
      const pdfPage = await parsedPdf.getPage(pageNumber);
      const pageText = await pdfPage.getTextContent();
      pdfJsText +=
        pageText.items.flatMap((item) => ('str' in item && item.str ? [item.str] : [])).join(' ') +
        '\n';
      pdfPage.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }
  const pdfJsAccuracy = measureOcrAccuracy(expectedText, pdfJsText);
  console.log(
    '[bhl-pdf-extraction-diagnostic] ' +
      JSON.stringify({
        mode: 'pdfjs-text-content',
        accuracy: pdfJsAccuracy,
        characters: pdfJsText.length
      })
  );

  const extractedText = extractionResults.find((result) => result.name === 'poppler-default')!.text;
  const accuracy = measureOcrAccuracy(expectedText, extractedText);
  const packageMetadata = JSON.parse(
    await readFile(new URL('../node_modules/tesseract.js/package.json', import.meta.url), 'utf8')
  ) as { version: string };
  const expectedTextSha256 = createHash('sha256').update(expectedText).digest('hex');
  const actualTextSha256 = createHash('sha256').update(extractedText).digest('hex');
  const benchmark = {
    imageSha256,
    expectedTextSha256,
    actualTextSha256,
    imageDimensions: dimensions,
    imageBytes: imageBytes.length,
    source: imageUrl,
    ocrEngine: 'tesseract.js',
    ocrEngineVersion: packageMetadata.version,
    language: 'eng',
    languageModel: '@tesseract.js-data/eng@1.0.0 (4.0.0_best_int)',
    accuracy
  };
  console.log('[bhl-real-scan-ocr-benchmark] ' + JSON.stringify(benchmark));

  // This pinned-page gate checks searchable-PDF reading order, not general OCR quality.
  // The separate multi-page benchmark remains the engine-quality guardrail.
  expect(accuracy.normalized.expectedWords).toBeGreaterThan(150);
  expect(accuracy.normalized.recognizedWords).toBeGreaterThan(150);
  expect(accuracy.normalized.wordErrorRate).toBeLessThanOrEqual(0.1);
  expect(accuracy.normalized.characterErrorRate).toBeLessThanOrEqual(0.05);
  expect(accuracy.diplomatic.wordErrorRate).toBeLessThanOrEqual(0.12);
  expect(accuracy.diplomatic.characterErrorRate).toBeLessThanOrEqual(0.06);
  expect(Number.isFinite(accuracy.normalized.wordErrorRate)).toBe(true);
  expect(Number.isFinite(accuracy.normalized.characterErrorRate)).toBe(true);
  expect(extractedText.trim().length).toBeGreaterThan(300);
});

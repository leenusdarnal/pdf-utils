import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const fixtureUrl = new URL(
  '../.cache/real-world-fixtures/arxiv-rational-cherednik-torus-knots.pdf',
  import.meta.url
);
const fixturePath = fileURLToPath(fixtureUrl);

test('opens and independently inspects the pinned CC-BY-4.0 real-world PDF', async () => {
  const bytes = new Uint8Array(await readFile(fixturePath));
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(28);

  const task = pdfjs.getDocument({ data: bytes.slice() });
  const parsed = await task.promise;
  try {
    expect(parsed.numPages).toBe(28);
    const firstPage = await parsed.getPage(1);
    const text = await firstPage.getTextContent();
    expect(text.items.some((item) => 'str' in item && item.str.trim().length > 0)).toBe(true);
  } finally {
    await task.destroy();
  }

  const info = spawnSync('pdfinfo', [fixturePath], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);

  const extracted = spawnSync('pdftotext', [fixturePath, '-'], { encoding: 'utf8' });
  expect(extracted.status, extracted.stderr).toBe(0);
  expect(extracted.stdout).toMatch(/Rational Cherednik/i);

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-first-page');
  const rendered = spawnSync(
    'pdftoppm',
    ['-f', '1', '-l', '1', '-singlefile', '-png', fixturePath, renderPrefix],
    { encoding: 'utf8' }
  );
  expect(rendered.status, rendered.stderr).toBe(0);
  const png = await readFile(`${renderPrefix}.png`);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});

test('confirms embedded fonts in the authentic real-world fixture with Poppler and MuPDF', () => {
  const poppler = spawnSync('pdffonts', [fixturePath], { encoding: 'utf8' });
  expect(poppler.status, poppler.stderr).toBe(0);
  expect(poppler.stdout).toMatch(/name\s+type\s+encoding\s+emb\s+sub\s+uni/i);
  const fontRows = poppler.stdout
    .split('\n')
    .filter((line) => /\b(?:yes|no)\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/.test(line));
  expect(fontRows.length).toBeGreaterThan(0);
  expect(
    fontRows.some((line) => /\s+yes\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/.test(line))
  ).toBe(true);

  const mupdf = spawnSync('mutool', ['show', fixturePath, 'pages/*/Resources/Font/*/BaseFont'], {
    encoding: 'utf8'
  });
  expect(mupdf.status, mupdf.stderr).toBe(0);
  expect(mupdf.stdout.trim().length).toBeGreaterThan(0);
});

test('profiles lazy rendering and memory for the pinned real-world PDF @deep', async ({
  page,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'Renderer memory profiling uses Chromium CDP metrics.');
  await page.setViewportSize({ width: 1365, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#file-input')).toHaveCount(1);

  const memorySession = await page.context().newCDPSession(page);
  try {
    await memorySession.send('Performance.enable');
    const readMemory = async () => {
      const { metrics } = await memorySession.send('Performance.getMetrics');
      const values = new Map(metrics.map((metric) => [metric.name, metric.value]));
      const heap = values.get('JSHeapUsedSize');
      const nodes = values.get('Nodes');
      const documents = values.get('Documents');
      const listeners = values.get('JSEventListeners');
      if (
        heap === undefined ||
        nodes === undefined ||
        documents === undefined ||
        listeners === undefined
      ) {
        throw new Error('Chromium did not return the expected renderer memory metrics.');
      }
      return {
        jsHeapUsedBytes: Math.round(heap),
        domNodes: Math.round(nodes),
        documents: Math.round(documents),
        jsEventListeners: Math.round(listeners)
      };
    };

    const importStartedAt = Date.now();
    await page.locator('#file-input').setInputFiles(fixturePath);
    await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[role="status"]').last()).toContainText('Page 1 of 28', {
      timeout: 30_000
    });
    await expect(page.locator('[data-pdf-continuous-page="1"] .textLayer')).toContainText(
      'Rational Cherednik',
      { timeout: 30_000 }
    );
    const viewport = page.getByRole('region', { name: 'Document page area' });
    const pages = page.locator('[data-pdf-continuous-page]');
    await expect(pages).toHaveCount(28);
    const firstCanvas = page.locator('[data-pdf-continuous-page="1"] canvas');
    await expect
      .poll(
        () =>
          firstCanvas.evaluate((canvas) => {
            const width = (canvas as HTMLCanvasElement).style.width;
            return width.length > 0 && width !== '0px';
          }),
        { timeout: 30_000 }
      )
      .toBe(true);

    const samples = [
      { checkpoint: 'initial', elapsedMs: Date.now() - importStartedAt, ...(await readMemory()) }
    ];
    const sweepTimes: number[] = [];
    for (const targetPage of [28, 1, 14, 28]) {
      const startedAt = Date.now();
      const target = page.locator('[data-pdf-continuous-page="' + targetPage + '"]');
      await target.scrollIntoViewIfNeeded();
      const canvas = target.locator('canvas');
      await expect
        .poll(
          () =>
            canvas.evaluate((element) => {
              const width = (element as HTMLCanvasElement).style.width;
              return width.length > 0 && width !== '0px';
            }),
          { timeout: 30_000 }
        )
        .toBe(true);

      const activeCanvases = await viewport.locator('canvas').evaluateAll(
        (canvases) =>
          canvases.filter((element) => {
            const width = (element as HTMLCanvasElement).style.width;
            return width.length > 0 && width !== '0px';
          }).length
      );
      expect(activeCanvases).toBeLessThanOrEqual(6);
      sweepTimes.push(Date.now() - startedAt);
      samples.push({
        checkpoint: 'page-' + targetPage,
        elapsedMs: Date.now() - importStartedAt,
        ...(await readMemory())
      });
    }

    await expect
      .poll(() =>
        firstCanvas.evaluate((canvas) => (canvas as HTMLCanvasElement).style.width === '0px')
      )
      .toBe(true);
    expect(Math.max(...samples.map((sample) => sample.jsHeapUsedBytes))).toBeLessThan(
      512 * 1024 * 1024
    );
    expect(Math.max(...samples.map((sample) => sample.domNodes))).toBeLessThan(50_000);
    console.info(
      '[pdf-real-world-memory-profile] ' +
        JSON.stringify({
          source: 'Xinchun Ma, arXiv:2402.18770v1, CC BY 4.0',
          pageCount: 28,
          fixtureBytes: (await readFile(fixturePath)).byteLength,
          sweepTimesMs: sweepTimes,
          sweepMedianMs: [...sweepTimes].sort((a, b) => a - b)[Math.floor(sweepTimes.length / 2)],
          memorySamples: samples
        })
    );
  } finally {
    await memorySession.detach().catch(() => undefined);
  }
});
test('splits the licensed real-world PDF and verifies each export with Poppler', async ({
  page
}) => {
  test.setTimeout(180_000);
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open split tool — Open tool' }).click();
  await page.locator('#split-file-input').setInputFiles(fixturePath);

  await expect(page.getByLabel('Page range for output 1')).toHaveValue('1-28');
  await page.getByLabel('Page range for output 1').fill('1-2');
  await page.getByRole('button', { name: /Add output/ }).click();
  await page.getByLabel('Page range for output 2').fill('27-28');
  await page.getByRole('button', { name: 'Create output PDFs' }).click();

  const normalize = (value: string) => value.replace(/\\s+/g, ' ').trim();
  const expectedPageText = new Map<number, string>();
  for (const pageNumber of [1, 2, 27, 28]) {
    const sourcePage = spawnSync(
      'pdftotext',
      ['-f', String(pageNumber), '-l', String(pageNumber), fixturePath, '-'],
      { encoding: 'utf8' }
    );
    expect(sourcePage.status, sourcePage.stderr).toBe(0);
    expectedPageText.set(pageNumber, normalize(sourcePage.stdout));
  }

  const outputs = [
    { selector: '[data-split-output="1"]', expectedPages: [1, 2] },
    { selector: '[data-split-output="2"]', expectedPages: [27, 28] }
  ] as const;

  for (const [index, output] of outputs.entries()) {
    const card = page.locator(output.selector);
    await expect(card).toBeVisible();
    await expect(card).toContainText(`Part ${index + 1}`);

    const previewButton = card.getByRole('button', { name: /^View PDF — preview / });
    await expect(previewButton).toBeVisible();
    await previewButton.click();
    const previewDialog = page.getByRole('dialog', { name: /^PDF preview: / });
    await expect(previewDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(previewDialog).toHaveCount(0);

    await expect(card.locator('img[alt^="Exact first-page thumbnail of "]')).toBeVisible({
      timeout: 30_000
    });
    const displayedFilename = await card.locator('div[title]').getAttribute('title');
    expect(displayedFilename).toBeTruthy();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      card.getByRole('button', { name: /Download part/ }).click()
    ]);
    expect(download.suggestedFilename()).toBe(displayedFilename);
    const path = await download.path();
    expect(path, 'Split output should be available for independent inspection').toBeTruthy();

    const info = spawnSync('pdfinfo', [path!], { encoding: 'utf8' });
    expect(info.status, info.stderr).toBe(0);
    expect(info.stdout).toMatch(/Pages:\s+2/);
    expect(info.stdout).toMatch(/Page size:\s+\d+(?:\.\d+)? x \d+(?:\.\d+)? pts/);

    for (const [outputPageIndex, sourcePageNumber] of output.expectedPages.entries()) {
      const extracted = spawnSync(
        'pdftotext',
        ['-f', String(outputPageIndex + 1), '-l', String(outputPageIndex + 1), path!, '-'],
        { encoding: 'utf8' }
      );
      expect(extracted.status, extracted.stderr).toBe(0);
      expect(normalize(extracted.stdout)).toBe(expectedPageText.get(sourcePageNumber));
    }

    const renderPrefix = join(tmpdir(), `pdf-utils-real-world-split-${index + 1}`);
    const rendered = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', path!, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(rendered.status, rendered.stderr).toBe(0);
    const png = await readFile(`${renderPrefix}.png`);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
});

test('reorders pages from the licensed real-world PDF and verifies the export with Poppler', async ({
  page
}) => {
  const sourceFirst = spawnSync('pdftotext', ['-f', '1', '-l', '1', fixturePath, '-'], {
    encoding: 'utf8'
  });
  const sourceSecond = spawnSync('pdftotext', ['-f', '2', '-l', '2', fixturePath, '-'], {
    encoding: 'utf8'
  });
  expect(sourceFirst.status, sourceFirst.stderr).toBe(0);
  expect(sourceSecond.status, sourceSecond.stderr).toBe(0);
  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
  expect(normalize(sourceFirst.stdout).length).toBeGreaterThan(0);
  expect(normalize(sourceSecond.stdout).length).toBeGreaterThan(0);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('input[type="file"]').nth(1).setInputFiles(fixturePath);
  await expect(page.getByRole('heading', { name: 'Organize pages' })).toBeVisible({
    timeout: 30_000
  });
  await expect(page.getByRole('group', { name: 'Page 28' })).toBeVisible({
    timeout: 30_000
  });

  await page.getByRole('button', { name: 'Move page 1 down' }).click();
  await page.getByRole('button', { name: 'Create organized PDF', exact: true }).click();
  const outputPreview = page.getByRole('region', { name: 'Organized PDF output' });
  await expect(outputPreview).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    outputPreview.getByRole('button', { name: 'Download PDF', exact: true }).click()
  ]);
  const outputPath = await download.path();
  expect(outputPath, 'Organized real-world PDF should be available for Poppler').toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);

  const outputFirst = spawnSync('pdftotext', ['-f', '1', '-l', '1', outputPath!, '-'], {
    encoding: 'utf8'
  });
  const outputSecond = spawnSync('pdftotext', ['-f', '2', '-l', '2', outputPath!, '-'], {
    encoding: 'utf8'
  });
  expect(outputFirst.status, outputFirst.stderr).toBe(0);
  expect(outputSecond.status, outputSecond.stderr).toBe(0);
  expect(normalize(outputFirst.stdout)).toBe(normalize(sourceSecond.stdout));
  expect(normalize(outputSecond.stdout)).toBe(normalize(sourceFirst.stdout));

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-organized-first-page');
  const rendered = spawnSync(
    'pdftoppm',
    ['-f', '1', '-l', '1', '-singlefile', '-png', outputPath!, renderPrefix],
    { encoding: 'utf8' }
  );
  expect(rendered.status, rendered.stderr).toBe(0);
  const png = await readFile(`${renderPrefix}.png`);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});

test('merges the licensed real-world PDF twice and verifies page order with Poppler', async ({
  page
}) => {
  test.setTimeout(180_000);
  const sourceBytes = await readFile(fixturePath);
  const sourceFirstPage = spawnSync('pdftotext', ['-f', '1', '-l', '1', fixturePath, '-'], {
    encoding: 'utf8'
  });
  expect(sourceFirstPage.status, sourceFirstPage.stderr).toBe(0);
  expect(sourceFirstPage.stdout.trim().length).toBeGreaterThan(0);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open merge tool' }).click();
  await expect(page.getByRole('heading', { name: 'Merge PDFs' })).toBeVisible();
  await page.locator('#merge-file-input').setInputFiles([
    {
      name: 'real-world-source-a.pdf',
      mimeType: 'application/pdf',
      buffer: sourceBytes
    },
    {
      name: 'real-world-source-b.pdf',
      mimeType: 'application/pdf',
      buffer: sourceBytes
    }
  ]);
  await expect(page.locator('[data-merge-source]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Merge PDFs', exact: true }).click();

  const outputPreview = page.getByRole('region', { name: 'Merged PDF output' });
  await expect(outputPreview).toBeVisible({ timeout: 60_000 });
  await expect(outputPreview.getByRole('heading', { name: 'Merged PDF preview' })).toBeVisible();
  await expect(
    outputPreview.getByRole('button', { name: 'View PDF — preview merged-document.pdf' })
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    outputPreview.getByRole('button', { name: 'Download PDF', exact: true }).click()
  ]);
  expect(download.suggestedFilename()).toBe('merged-document.pdf');
  const outputPath = await download.path();
  expect(outputPath, 'Merged authentic PDF must be available for external inspection').toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+56/);

  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
  for (const pageNumber of [1, 29]) {
    const extracted = spawnSync(
      'pdftotext',
      ['-f', String(pageNumber), '-l', String(pageNumber), outputPath!, '-'],
      { encoding: 'utf8' }
    );
    expect(extracted.status, extracted.stderr).toBe(0);
    expect(normalize(extracted.stdout)).toBe(normalize(sourceFirstPage.stdout));
  }

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-merge');
  for (const pageNumber of [1, 29]) {
    const rendered = spawnSync(
      'pdftoppm',
      [
        '-f',
        String(pageNumber),
        '-l',
        String(pageNumber),
        '-singlefile',
        '-png',
        outputPath!,
        renderPrefix + '-' + pageNumber
      ],
      { encoding: 'utf8' }
    );
    expect(rendered.status, rendered.stderr).toBe(0);
    const png = await readFile(renderPrefix + '-' + pageNumber + '.png');
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.length).toBeGreaterThan(1_000);
  }
});

test('exports annotations on the authentic real-world PDF and preserves untouched pages', async ({
  page
}) => {
  test.setTimeout(180_000);
  const sourceBytes = await readFile(fixturePath);
  const originalBytes = Buffer.from(sourceBytes);
  const source = await PDFDocument.load(sourceBytes);

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('#file-input').setInputFiles(fixturePath);
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Switch to page tools' }).click();
  await expect(page.locator('[data-page-surface]')).toBeVisible();
  const firstPageText = page.getByRole('group', { name: 'Selectable text for page 1' });
  await expect(firstPageText).toContainText('Rational Cherednik', { timeout: 30_000 });

  await firstPageText.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await firstPageText.dispatchEvent('mouseup');
  const highlightButton = page.getByRole('button', { name: 'Highlight selection' });
  await expect(highlightButton).toBeEnabled();
  await highlightButton.click();
  await expect(page.locator('[data-annotation-type="highlight"]').first()).toBeVisible();

  const pageSurface = page.locator('[data-page-surface]').first();
  await expect(pageSurface).toBeVisible();
  await page.getByRole('button', { name: 'Place note' }).click();
  await pageSurface.click({ position: { x: 180, y: 220 } });
  const noteInput = page.getByRole('textbox', { name: 'Note text' });
  await expect(noteInput).toBeVisible();
  await noteInput.fill('Real-world interoperability QA note');
  await page.getByRole('button', { name: 'Save note' }).click();

  const exportButton = page.getByRole('button', { name: 'Export annotations into a new PDF' });
  await expect(exportButton).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  await expect(page.getByRole('status').last()).toContainText('The original is unchanged.');
  const outputPath = await download.path();
  expect(
    outputPath,
    'Annotated authentic PDF must be available for external inspection'
  ).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(outputPath!));
  const output = await PDFDocument.load(outputBytes);

  expect(output.getPageCount()).toBe(28);
  expect(output.getPage(0).getMediaBox()).toMatchObject(source.getPage(0).getMediaBox());
  expect(output.getPage(1).getMediaBox()).toMatchObject(source.getPage(1).getMediaBox());
  expect(output.getPage(1).getCropBox()).toMatchObject(source.getPage(1).getCropBox());
  expect(output.getPage(1).getRotation().angle).toBe(source.getPage(1).getRotation().angle);

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);
  const sourcePageTwo = spawnSync('pdftotext', ['-f', '2', '-l', '2', fixturePath, '-'], {
    encoding: 'utf8'
  });
  const outputPageTwo = spawnSync('pdftotext', ['-f', '2', '-l', '2', outputPath!, '-'], {
    encoding: 'utf8'
  });
  expect(sourcePageTwo.status, sourcePageTwo.stderr).toBe(0);
  expect(outputPageTwo.status, outputPageTwo.stderr).toBe(0);
  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
  expect(normalize(outputPageTwo.stdout)).toBe(normalize(sourcePageTwo.stdout));

  const firstPageTextOutput = spawnSync('pdftotext', ['-f', '1', '-l', '1', outputPath!, '-'], {
    encoding: 'utf8'
  });
  expect(firstPageTextOutput.status, firstPageTextOutput.stderr).toBe(0);
  expect(firstPageTextOutput.stdout).toMatch(/Rational Cherednik/i);
  expect(firstPageTextOutput.stdout).toContain('Real-world interoperability QA note');

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-annotated-first-page');
  const rendered = spawnSync(
    'pdftoppm',
    ['-f', '1', '-l', '1', '-singlefile', '-png', outputPath!, renderPrefix],
    { encoding: 'utf8' }
  );
  expect(rendered.status, rendered.stderr).toBe(0);
  const png = await readFile(renderPrefix + '.png');
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(png.length).toBeGreaterThan(1_000);
  expect(sourceBytes).toEqual(originalBytes);
  expect(await readFile(fixturePath)).toEqual(originalBytes);
});

test('compares the authentic licensed 28-page PDF against an identical baseline', async ({
  page
}) => {
  test.setTimeout(180_000);
  const bytes = await readFile(fixturePath);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
  await expect(page.getByRole('heading', { name: 'Compare PDFs' })).toBeVisible();

  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'licensed-baseline.pdf',
    mimeType: 'application/pdf',
    buffer: bytes
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'licensed-updated.pdf',
    mimeType: 'application/pdf',
    buffer: bytes
  });
  const compareButton = page.getByRole('button', { name: 'Compare PDFs' });
  await expect(compareButton).toBeEnabled();
  await compareButton.click();

  await expect(page.getByRole('status')).toContainText(
    '0 changed, 28 unchanged, 0 added, and 0 removed pages',
    { timeout: 120_000 }
  );
  const results = page.locator('[aria-label="PDF comparison results"]');
  await expect(results.getByText('28 baseline pages · 28 updated pages')).toBeVisible();
  await expect(results.locator('article')).toHaveCount(28);
  await expect(results.getByText('No detected change')).toHaveCount(28);
});

test('detects a visual-only change in the external CC0 image-only scan', async ({ page }) => {
  test.setTimeout(180_000);
  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const originalBytes = Buffer.from(encoded.trim(), 'base64');
  const sourceDocument = await PDFDocument.load(originalBytes);
  expect(sourceDocument.getPageCount()).toBe(3);

  const sourceText = spawnSync('pdftotext', ['-', '-'], {
    input: originalBytes,
    encoding: 'utf8'
  });
  expect(sourceText.status, sourceText.stderr).toBe(0);
  expect(sourceText.stdout.trim()).toBe('');

  sourceDocument.getPage(0).drawRectangle({
    x: 48,
    y: 48,
    width: 150,
    height: 90,
    color: { type: 'RGB', red: 0.85, green: 0.08, blue: 0.08 }
  });
  const changedBytes = Buffer.from(await sourceDocument.save());

  const changedText = spawnSync('pdftotext', ['-', '-'], {
    input: changedBytes,
    encoding: 'utf8'
  });
  expect(changedText.status, changedText.stderr).toBe(0);
  expect(changedText.stdout.trim()).toBe('');

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
  await expect(page.getByRole('heading', { name: 'Compare PDFs' })).toBeVisible();

  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'cc0-scan-original.pdf',
    mimeType: 'application/pdf',
    buffer: originalBytes
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'cc0-scan-with-visual-change.pdf',
    mimeType: 'application/pdf',
    buffer: changedBytes
  });
  const compareButton = page.getByRole('button', { name: 'Compare PDFs' });
  await expect(compareButton).toBeEnabled();
  await compareButton.click();

  await expect(page.getByRole('status')).toContainText(
    '1 changed, 2 unchanged, 0 added, and 0 removed pages',
    { timeout: 120_000 }
  );
  const results = page.locator('[aria-label="PDF comparison results"]');
  await expect(results.locator('article')).toHaveCount(3);
  await expect(results.getByText('Changed', { exact: true })).toHaveCount(1);
  await expect(results.getByText('No detected change')).toHaveCount(2);
  const changedPage = results.locator('article').first();
  await expect(changedPage).toContainText('Text unchanged');
  await expect(changedPage).toContainText(/\d+(?:\.\d+)?% pixels differ/);
});

test('detects a controlled visual change in the authentic licensed 28-page PDF', async ({
  page
}) => {
  test.setTimeout(180_000);
  const originalBytes = await readFile(fixturePath);
  const changedDocument = await PDFDocument.load(originalBytes);
  const font = await changedDocument.embedFont(StandardFonts.HelveticaBold);
  changedDocument.getPage(0).drawText('CONTROLLED COMPARISON CHANGE', {
    x: 48,
    y: 48,
    size: 24,
    font,
    color: { type: 'RGB', red: 0.8, green: 0.05, blue: 0.05 }
  });
  const changedBytes = Buffer.from(await changedDocument.save());

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
  await expect(page.getByRole('heading', { name: 'Compare PDFs' })).toBeVisible();

  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'licensed-original.pdf',
    mimeType: 'application/pdf',
    buffer: originalBytes
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'licensed-with-controlled-change.pdf',
    mimeType: 'application/pdf',
    buffer: changedBytes
  });
  const compareButton = page.getByRole('button', { name: 'Compare PDFs' });
  await expect(compareButton).toBeEnabled();
  await compareButton.click();

  await expect(page.getByRole('status')).toContainText(
    '1 changed, 27 unchanged, 0 added, and 0 removed pages',
    { timeout: 120_000 }
  );
  const results = page.locator('[aria-label="PDF comparison results"]');
  await expect(results.getByText('28 baseline pages · 28 updated pages')).toBeVisible();
  await expect(results.locator('article')).toHaveCount(28);
  await expect(results.getByText('Changed', { exact: true })).toHaveCount(1);
  await expect(results.getByText('No detected change')).toHaveCount(27);
  await results.getByText('Show text excerpts').click();
  await expect(results.getByText('CONTROLLED COMPARISON CHANGE')).toBeVisible();

  expect(await readFile(fixturePath)).toEqual(originalBytes);
});

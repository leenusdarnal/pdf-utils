import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';

async function decodeExternalPdf(name: string, directory: string): Promise<string> {
  const encoded = await readFile(
    new URL(`./fixtures/external-cc0/${name}.b64`, import.meta.url),
    'utf8'
  );
  const path = join(directory, `${name}.pdf`);
  await writeFile(path, Buffer.from(encoded.trim(), 'base64'));
  return path;
}

test('opens and independently validates external CC0 multi-page, form and scanned PDFs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-external-cc0-'));

  try {
    const [multiPagePath, formPath, scannedPath] = await Promise.all([
      decodeExternalPdf('sample-10-pages.pdf', directory),
      decodeExternalPdf('sample-form.pdf', directory),
      decodeExternalPdf('sample-scanned.pdf', directory)
    ]);

    const multiPageInfo = spawnSync('pdfinfo', [multiPagePath], { encoding: 'utf8' });
    expect(multiPageInfo.status, multiPageInfo.stderr).toBe(0);
    expect(multiPageInfo.stdout).toMatch(/Pages:\s+10/);

    const multiPageText = spawnSync('pdftotext', [multiPagePath, '-'], { encoding: 'utf8' });
    expect(multiPageText.status, multiPageText.stderr).toBe(0);
    expect(multiPageText.stdout).toMatch(/Page 1/i);
    expect(multiPageText.stdout).toMatch(/Page 10/i);

    const formBytes = await readFile(formPath);
    const formDocument = await PDFDocument.load(formBytes);
    expect(formDocument.getPageCount()).toBe(1);
    expect(formDocument.getForm().getFields().length).toBeGreaterThanOrEqual(4);

    const scannedInfo = spawnSync('pdfinfo', [scannedPath], { encoding: 'utf8' });
    expect(scannedInfo.status, scannedInfo.stderr).toBe(0);
    expect(scannedInfo.stdout).toMatch(/Pages:\s+3/);

    const scannedText = spawnSync('pdftotext', [scannedPath, '-'], { encoding: 'utf8' });
    expect(scannedText.status, scannedText.stderr).toBe(0);
    expect(scannedText.stdout.trim()).toBe('');

    const renderPrefix = join(directory, 'scanned-first-page');
    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', scannedPath, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const renderedPng = await readFile(`${renderPrefix}.png`);
    expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(renderedPng.length).toBeGreaterThan(1_000);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('profiles lazy rendering and memory for the external image-only CC0 scan @deep', async ({
  page,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'Renderer memory profiling uses Chromium CDP metrics.');
  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-image-memory-'));
  let memorySession: Awaited<ReturnType<ReturnType<typeof page.context>['newCDPSession']>> | null =
    null;

  try {
    const scannedPath = await decodeExternalPdf('sample-scanned.pdf', directory);
    const images = spawnSync('pdfimages', ['-list', scannedPath], { encoding: 'utf8' });
    expect(images.status, images.stderr).toBe(0);
    expect(images.stdout).toMatch(/page\s+num\s+type/i);

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('#file-input')).toHaveCount(1);
    memorySession = await page.context().newCDPSession(page);
    await memorySession.send('Performance.enable');
    const readMemory = async () => {
      const { metrics } = await memorySession!.send('Performance.getMetrics');
      const values = new Map(metrics.map((metric) => [metric.name, metric.value]));
      const heap = values.get('JSHeapUsedSize');
      const nodes = values.get('Nodes');
      const listeners = values.get('JSEventListeners');
      if (heap === undefined || nodes === undefined || listeners === undefined) {
        throw new Error('Chromium did not return the expected renderer memory metrics.');
      }
      return {
        jsHeapUsedBytes: Math.round(heap),
        domNodes: Math.round(nodes),
        jsEventListeners: Math.round(listeners)
      };
    };

    const importStartedAt = Date.now();
    await page.locator('#file-input').setInputFiles(scannedPath);
    await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[role="status"]').last()).toContainText('Page 1 of 3');
    const viewport = page.getByRole('region', { name: 'Document page area' });
    const pageOne = page.locator('[data-pdf-continuous-page="1"]');
    const firstCanvas = pageOne.locator('canvas');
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
    for (const targetPage of [3, 1, 2, 3]) {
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
          canvases.filter((canvas) => {
            const width = (canvas as HTMLCanvasElement).style.width;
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

    const maximumHeap = Math.max(...samples.map((sample) => sample.jsHeapUsedBytes));
    const maximumNodes = Math.max(...samples.map((sample) => sample.domNodes));
    expect(maximumHeap).toBeLessThan(512 * 1024 * 1024);
    expect(maximumNodes).toBeLessThan(50_000);
    console.info(
      '[pdf-image-memory-profile] ' +
        JSON.stringify({
          source: 'external CC0 synthetic image-only scan',
          pageCount: 3,
          fixtureBytes: (await readFile(scannedPath)).byteLength,
          sweepTimesMs: sweepTimes,
          sweepMedianMs: [...sweepTimes].sort((a, b) => a - b)[Math.floor(sweepTimes.length / 2)],
          memorySamples: samples
        })
    );
  } finally {
    if (memorySession) await memorySession.detach().catch(() => undefined);
    await rm(directory, { recursive: true, force: true });
  }
});

test('compares an external image-only CC0 scan visually without requiring a text layer', async ({
  page
}) => {
  test.setTimeout(120_000);
  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-scan-compare-'));

  try {
    const scannedPath = await decodeExternalPdf('sample-scanned.pdf', directory);
    const scannedBytes = await readFile(scannedPath);
    const extracted = spawnSync('pdftotext', [scannedPath, '-'], { encoding: 'utf8' });
    expect(extracted.status, extracted.stderr).toBe(0);
    expect(extracted.stdout.trim()).toBe('');

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
    await expect(page.getByRole('heading', { name: 'Compare PDFs' })).toBeVisible();

    await page.locator('#compare-baseline-input').setInputFiles({
      name: 'image-only-baseline.pdf',
      mimeType: 'application/pdf',
      buffer: scannedBytes
    });
    await page.locator('#compare-updated-input').setInputFiles({
      name: 'image-only-updated.pdf',
      mimeType: 'application/pdf',
      buffer: scannedBytes
    });
    const compareButton = page.getByRole('button', { name: 'Compare PDFs' });
    await expect(compareButton).toBeEnabled();
    await compareButton.click();

    await expect(page.getByRole('status')).toContainText(
      '0 changed, 3 unchanged, 0 added, and 0 removed pages',
      { timeout: 90_000 }
    );
    const results = page.locator('[aria-label="PDF comparison results"]');
    await expect(results.getByText('3 baseline pages · 3 updated pages')).toBeVisible();
    await expect(results.locator('article')).toHaveCount(3);
    await expect(results.getByText('No detected change')).toHaveCount(3);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

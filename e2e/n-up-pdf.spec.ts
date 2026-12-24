import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';
import {
  calculateNUpCells,
  createNUpPdf,
  resolveNUpGrid,
  resolveNUpSheetSize
} from '../src/lib/pdf/n-up-pdf';

function createPdfBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
}

async function createFivePagePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= 5; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText('Source page ' + pageNumber, { x: 48, y: 720, size: 18, font });
  }
  return Buffer.from(await document.save());
}

async function readTextPositions(
  document: pdfjs.PDFDocumentProxy,
  pageNumber: number
): Promise<Map<string, number>> {
  const page = await document.getPage(pageNumber);
  const content = await page.getTextContent();
  const positions = new Map<string, number>();
  for (const item of content.items) {
    if ('str' in item) positions.set(item.str, item.transform[4]);
  }
  return positions;
}

test('creates a vector N-up PDF with a final partially filled sheet', async ({ page }) => {
  const network = monitorExternalRequests(page);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open N-up layout tool' }).click();

  await page.locator('#nup-file-input').setInputFiles({
    name: 'nup-regression.pdf',
    mimeType: 'application/pdf',
    buffer: await createFivePagePdf()
  });
  await expect(page.getByLabel('Pages to arrange')).toHaveValue('1-5');
  await page.getByLabel('Pages per sheet').selectOption('2-up');
  await page.getByLabel('Sheet orientation').selectOption('landscape');
  await page.getByLabel('Pages to arrange').fill('1-5');
  await expect(page.getByText('2 columns × 1 rows · landscape')).toBeVisible();

  const workspace = page.locator('section[aria-label="N-up PDF layout workspace"]');
  await expect(workspace).toBeVisible();
  const exportButton = workspace.getByRole('button', { name: 'Create N-up PDF' });
  const status = workspace.getByRole('status');
  await exportButton.click();
  await expect(status).toHaveText('5 source pages arranged across 3 sheets.', { timeout: 15000 });
  expect(await workspace.count(), 'N-up workspace should remain mounted after export').toBe(1);
  expect(pageErrors, 'No browser runtime errors should occur').toEqual([]);
  await expect(page.getByRole('heading', { name: 'Your N-up PDF is ready' })).toBeVisible();

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of nup-regression-n-up.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', { name: 'View PDF — preview nup-regression-n-up.pdf' })
  ).toBeVisible();

  await expect(workspace.getByText(/^3 sheets ·/)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('nup-regression-n-up.pdf');
  const path = await download.path();
  expect(path).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(path!));

  const pdfInfo = spawnSync('pdfinfo', [path!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+3/);
  const externalPageSize = pdfInfo.stdout.match(/Page size:\s+([\d.]+)\s+x\s+([\d.]+) pts/);
  expect(externalPageSize).not.toBeNull();
  expect(Number(externalPageSize?.[1])).toBeGreaterThan(Number(externalPageSize?.[2]));

  const rendererVersion = spawnSync('pdftoppm', ['-v'], { encoding: 'utf8' });
  expect(rendererVersion.status).toBe(0);
  expect(rendererVersion.stdout + rendererVersion.stderr).toMatch(/pdftoppm version/i);

  const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-'));
  const renderPrefix = join(renderDirectory, 'nup-first-page');
  try {
    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', path!, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const renderedPng = await readFile(`${renderPrefix}.png`);
    expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(renderedPng.length).toBeGreaterThan(1_000);
    console.log(
      `[external-pdf-renderer] ${(rendererVersion.stdout + rendererVersion.stderr).trim()}`
    );
  } finally {
    await rm(renderDirectory, { recursive: true, force: true });
  }

  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(3);
  expect(output.getPage(0).getWidth()).toBeGreaterThan(output.getPage(0).getHeight());

  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const reopened = await loadingTask.promise;
  try {
    expect(reopened.numPages).toBe(3);
    const firstPage = await reopened.getPage(1);
    const viewport = firstPage.getViewport({ scale: 1 });
    expect(viewport.width).toBeGreaterThan(viewport.height);
    const text = (await firstPage.getTextContent()).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    expect(text).toContain('Source page 1');
    expect(text).toContain('Source page 2');
    const operators = await firstPage.getOperatorList();
    expect(operators.fnArray.length).toBeGreaterThan(0);

    const firstSheetPositions = await readTextPositions(reopened, 1);
    const secondSheetPositions = await readTextPositions(reopened, 2);
    const finalSheetPositions = await readTextPositions(reopened, 3);
    for (const label of ['Source page 1', 'Source page 2']) {
      expect(firstSheetPositions.has(label), label + ' should appear on the first sheet').toBe(
        true
      );
    }
    expect(firstSheetPositions.get('Source page 1')!).toBeLessThan(
      firstSheetPositions.get('Source page 2')!
    );
    expect(secondSheetPositions.has('Source page 3')).toBe(true);
    expect(secondSheetPositions.has('Source page 4')).toBe(true);
    expect(secondSheetPositions.get('Source page 3')!).toBeLessThan(
      secondSheetPositions.get('Source page 4')!
    );
    expect(finalSheetPositions.has('Source page 5')).toBe(true);
    expect(finalSheetPositions.has('Source page 4')).toBe(false);
  } finally {
    await loadingTask.destroy();
  }
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});


test('verifies mixed-size, cropped and rotated pages in a custom 2-by-3 N-up grid', async ({
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'The Node-based Poppler/PDF.js check runs once.');
  const sourceDocument = await PDFDocument.create();
  const font = await sourceDocument.embedFont(StandardFonts.Helvetica);
  const pageSpecs = [
    { width: 612, height: 792, rotation: 0 },
    { width: 792, height: 612, rotation: 0 },
    { width: 420, height: 300, rotation: 90 },
    { width: 300, height: 420, rotation: 270 },
    { width: 500, height: 700, rotation: 180, crop: [30, 40, 440, 620] as const },
    { width: 600, height: 400, rotation: 90 }
  ];
  pageSpecs.forEach((spec, index) => {
    const page = sourceDocument.addPage([spec.width, spec.height]);
    page.drawText(`CUSTOM GRID PAGE ${index + 1}`, {
      x: spec.width / 2 - 90,
      y: spec.height / 2,
      size: 16,
      font
    });
    if (spec.crop) page.setCropBox(...spec.crop);
    if (spec.rotation) page.setRotation(degrees(spec.rotation));
  });

  const source = createPdfBlob(await sourceDocument.save());
  const originalBytes = new Uint8Array(await source.arrayBuffer());
  const grid = resolveNUpGrid('custom', 'landscape', 2, 3);
  const sheetSize = resolveNUpSheetSize('a3', 'landscape');
  const cells = calculateNUpCells(sheetSize.width, sheetSize.height, grid, 8, 3);
  const result = await createNUpPdf(source, {
    layout: 'custom',
    rows: 2,
    columns: 3,
    pageSize: 'a3',
    orientation: 'landscape',
    marginMm: 8,
    gutterMm: 3,
    pageNumbers: [1, 2, 3, 4, 5, 6],
    reverseOrder: false
  });

  expect(result.outputPages).toBe(1);
  expect(result.pagesPerSheet).toBe(6);
  expect(new Uint8Array(await source.arrayBuffer())).toEqual(originalBytes);

  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-custom-nup-'));
  const pdfPath = join(directory, 'mixed-custom-grid.pdf');
  try {
    await writeFile(pdfPath, result.bytes);
    const info = spawnSync('pdfinfo', ['-f', '1', '-l', '1', '-box', pdfPath], {
      encoding: 'utf8'
    });
    expect(info.status, info.stderr).toBe(0);
    expect(info.stdout).toMatch(/Pages:\s+1/);
    expect(info.stdout).toMatch(/Page\s+1 size:\s+1190\.55 x 841\.89 pts/);

    const extracted = spawnSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
    expect(extracted.status, extracted.stderr).toBe(0);
    for (let pageNumber = 1; pageNumber <= 6; pageNumber += 1) {
      expect(extracted.stdout).toContain(`CUSTOM GRID PAGE ${pageNumber}`);
    }

    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', '-r', '72', pdfPath, join(directory, 'sheet')],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const png = await readFile(join(directory, 'sheet.png'));
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.length).toBeGreaterThan(10_000);

    const loadingTask = pdfjs.getDocument({ data: result.bytes.slice() });
    const reopened = await loadingTask.promise;
    try {
      expect(reopened.numPages).toBe(1);
      const outputPage = await reopened.getPage(1);
      const viewport = outputPage.getViewport({ scale: 1 });
      expect(viewport.width).toBeCloseTo(sheetSize.width, 0);
      expect(viewport.height).toBeCloseTo(sheetSize.height, 0);
      const textContent = await outputPage.getTextContent();
      const items = textContent.items.flatMap((item) => {
        if (!('str' in item) || !('transform' in item) || !item.str.startsWith('CUSTOM GRID PAGE'))
          return [];
        return [
          { str: item.str, transform: item.transform, width: item.width, height: item.height }
        ];
      });
      expect(items).toHaveLength(6);
      for (let index = 0; index < 6; index += 1) {
        const item = items.find((candidate) => candidate.str === `CUSTOM GRID PAGE ${index + 1}`);
        expect(item, `Page ${index + 1} must be present in its assigned cell`).toBeDefined();
        const centerX = item!.transform[4] + item!.width / 2;
        const centerY = item!.transform[5] + item!.height / 2;
        const cell = cells[index];
        expect(centerX).toBeGreaterThan(cell.x);
        expect(centerX).toBeLessThan(cell.x + cell.width);
        expect(centerY).toBeGreaterThan(cell.y);
        expect(centerY).toBeLessThan(cell.y + cell.height);
      }
    } finally {
      await loadingTask.destroy();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

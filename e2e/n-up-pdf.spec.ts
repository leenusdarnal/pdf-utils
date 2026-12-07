import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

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
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/', { waitUntil: 'networkidle' });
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
});

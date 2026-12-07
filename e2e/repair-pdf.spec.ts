import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

async function createRepairFixture(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('ORIGINAL PDF PAGE ONE', { x: 48, y: 720, size: 18, font });

  const secondPage = document.addPage([420, 300]);
  secondPage.setCropBox(20, 30, 360, 240);
  secondPage.setRotation(degrees(90));
  secondPage.drawText('ROTATED CROPPED REPAIR PAGE TWO', { x: 40, y: 240, size: 16, font });

  return Buffer.from(await document.save());
}

test('rebuilds and verifies a PDF without changing page content', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();

  await expect(page.getByRole('heading', { name: 'Repair PDF' })).toBeVisible();
  const source = await createRepairFixture();
  const originalSource = Buffer.from(source);
  const original = await PDFDocument.load(source);
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'repair-regression.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 30000
  });

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of repair-regression-repaired.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', { name: 'View PDF — preview repair-regression-repaired.pdf' })
  ).toBeVisible();

  await expect(page.getByText('2', { exact: true })).toBeVisible();
  await expect(page.getByText('0.000%')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download repaired PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('repair-regression-repaired.pdf');
  const path = await download.path();
  expect(path).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(path!));

  const pdfInfo = spawnSync('pdfinfo', [path!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+2/);
  const externalPageSize = pdfInfo.stdout.match(/Page size:\s+([\d.]+)\s+x\s+([\d.]+) pts/);
  expect(externalPageSize).not.toBeNull();
  expect(Number(externalPageSize?.[1])).toBeCloseTo(612, 0);
  expect(Number(externalPageSize?.[2])).toBeCloseTo(792, 0);

  const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-'));
  const renderPrefix = join(renderDirectory, 'repaired-first-page');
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
  } finally {
    await rm(renderDirectory, { recursive: true, force: true });
  }

  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getWidth()).toBe(612);
  expect(output.getPage(1).getMediaBox()).toMatchObject(original.getPage(1).getMediaBox());
  expect(output.getPage(1).getCropBox()).toMatchObject(original.getPage(1).getCropBox());
  expect(output.getPage(1).getRotation().angle).toBe(90);
  expect(source).toEqual(originalSource);

  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const repaired = await loadingTask.promise;
  try {
    const firstText = (await repaired.getPage(1).then((pdfPage) => pdfPage.getTextContent())).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    const secondText = (await repaired.getPage(2).then((pdfPage) => pdfPage.getTextContent())).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    expect(firstText).toContain('ORIGINAL PDF PAGE ONE');
    expect(secondText).toContain('ROTATED CROPPED REPAIR PAGE TWO');
  } finally {
    await loadingTask.destroy();
  }
});

test('refuses to rewrite a digitally signed PDF', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();

  const unsigned = await createRepairFixture();
  const signedMarker = Buffer.from('\n% /ByteRange [0 120 500 80]\n', 'ascii');
  const signed = Buffer.concat([unsigned, signedMarker]);
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'signed-document.pdf',
    mimeType: 'application/pdf',
    buffer: signed
  });
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  await expect(page.getByRole('alert')).toContainText('signature byte-range marker');
  await expect(
    page.getByText('No repaired file was created. Your original PDF remains unchanged.')
  ).toBeVisible();
});

test('cancels a structural repair worker without creating an output', async ({ page }) => {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= 100; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText('Cancellable repair fixture page ' + pageNumber, {
      x: 48,
      y: 720,
      size: 14,
      font
    });
  }
  const source = Buffer.from(await document.save());

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'cancellable-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  const cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancelButton).toBeVisible();
  await cancelButton.click();

  await expect(page.locator('[role="status"]').last()).toContainText(
    'Repair cancelled. Your original PDF remains unchanged.',
    { timeout: 15_000 }
  );
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
});

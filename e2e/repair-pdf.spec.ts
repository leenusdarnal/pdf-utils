import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createBrokenXrefPointerPdf } from './fixtures/pdf-regression-fixtures';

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

test('repairs the external CC0 image-only scan and preserves its page images', async ({ page }) => {
  test.setTimeout(180_000);

  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const source = Buffer.from(encoded.trim(), 'base64');
  const originalSource = Buffer.from(source);
  const sourceDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-phase-10-scan-source-'));
  const sourcePath = join(sourceDirectory, 'source.pdf');
  await writeFile(sourcePath, source);

  try {
    const sourceInfo = spawnSync('pdfinfo', [sourcePath], { encoding: 'utf8' });
    expect(sourceInfo.status, sourceInfo.stderr).toBe(0);
    expect(sourceInfo.stdout).toMatch(/Pages:\s+3/);
    const sourceText = spawnSync('pdftotext', [sourcePath, '-'], { encoding: 'utf8' });
    expect(sourceText.status, sourceText.stderr).toBe(0);
    expect(sourceText.stdout.trim()).toBe('');

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'external-cc0-scanned.pdf',
      mimeType: 'application/pdf',
      buffer: source
    });
    await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
    await page.getByRole('button', { name: 'Repair & verify' }).click();
    await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
      timeout: 150_000
    });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download repaired PDF' }).click()
    ]);
    expect(download.suggestedFilename()).toBe('external-cc0-scanned-repaired.pdf');
    const outputPath = await download.path();
    expect(outputPath).toBeTruthy();

    const outputInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
    expect(outputInfo.status, outputInfo.stderr).toBe(0);
    expect(outputInfo.stdout).toMatch(/Pages:\s+3/);
    const outputText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
    expect(outputText.status, outputText.stderr).toBe(0);
    expect(outputText.stdout.trim()).toBe('');

    const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-phase-10-scan-repair-'));
    try {
      for (const pageNumber of [1, 2, 3]) {
        const prefix = join(renderDirectory, `repaired-page-${pageNumber}`);
        const render = spawnSync(
          'pdftoppm',
          [
            '-f',
            String(pageNumber),
            '-l',
            String(pageNumber),
            '-singlefile',
            '-png',
            outputPath!,
            prefix
          ],
          { encoding: 'utf8' }
        );
        expect(render.status, render.stderr).toBe(0);
        const png = await readFile(`${prefix}.png`);
        expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect(png.length).toBeGreaterThan(5_000);
      }
    } finally {
      await rm(renderDirectory, { recursive: true, force: true });
    }

    expect(source).toEqual(originalSource);
  } finally {
    await rm(sourceDirectory, { recursive: true, force: true });
  }
});


test('repairs a recoverable damaged cross-reference pointer and preserves page content', async ({
  page
}) => {
  test.setTimeout(90_000);

  const source = await createBrokenXrefPointerPdf();
  const originalSource = Buffer.from(source);
  const sourceText = spawnSync('pdftotext', ['-', '-'], {
    input: source,
    encoding: 'utf8'
  });
  // Poppler may recover this malformed startxref itself; the repair workflow
  // must still produce a fresh, independently readable output.
  expect(sourceText.status, sourceText.stderr).toBe(0);
  expect(sourceText.stdout).toContain('BROKEN XREF RECOVERY FIXTURE');

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'broken-xref-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 60_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download repaired PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('broken-xref-repair-repaired.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\\s+1/);
  const text = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(text.status, text.stderr).toBe(0);
  expect(text.stdout).toContain('BROKEN XREF RECOVERY FIXTURE');

  const outputBytes = new Uint8Array(await readFile(outputPath!));
  const reopened = await PDFDocument.load(outputBytes);
  expect(reopened.getPageCount()).toBe(1);
  expect(source).toEqual(originalSource);
});

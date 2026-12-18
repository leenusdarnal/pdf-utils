import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';

async function createSourcePdf(pageCount = 1, rotation = 0): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < pageCount; index += 1) {
    const page = document.addPage([612, 792]);
    if (rotation) page.setRotation(degrees(rotation));
    page.drawText('Original PDF text remains present on page ' + (index + 1), {
      x: 48,
      y: 720,
      size: 18,
      font
    });
  }
  return Buffer.from(await document.save());
}

async function createRedPng(page: import('@playwright/test').Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    context.fillStyle = '#e51f3d';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

async function openOverlayTool(page: import('@playwright/test').Page, source: Buffer) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open text and image overlay tool' }).click();
  await expect(page.getByRole('heading', { name: 'Add Text & Images' })).toBeVisible();
  await expect(page.getByText('No PDF selected', { exact: true })).toBeVisible();
  await page.locator('#content-overlay-file-input').setInputFiles({
    name: 'content-overlay-source.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('heading', { name: 'Live page preview' })).toBeVisible({
    timeout: 20_000
  });
  await expect(
    page.getByText('content-overlay-source.pdf', { exact: true }).first().locator('..')
  ).toContainText(/KB|MB/);
  await expect(page.locator('[data-testid="pdf-page-thumbnail"] img')).toBeVisible();
  await expect(page.locator('canvas[aria-label="PDF page preview"]')).toBeVisible();
}

async function exportAndReadDownload(page: import('@playwright/test').Page): Promise<Buffer> {
  await page.getByRole('button', { name: 'Export PDF copy' }).click();
  await expect(page.getByText('New PDF copy ready')).toBeVisible({ timeout: 20_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('content-overlay-source-with-overlays.pdf');
  const path = await download.path();
  if (!path) throw new Error('The downloaded PDF is not available to the test.');
  return readFile(path);
}

async function openExportInViewer(page: import('@playwright/test').Page, bytes: Buffer) {
  await page.getByRole('button', { name: '← Back to tools' }).click();
  await page.locator('#file-input').setInputFiles({
    name: 'content-overlay-export.pdf',
    mimeType: 'application/pdf',
    buffer: bytes
  });
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-pdf-continuous-page="1"]')).toBeVisible();
}

test('creates, previews and exports multiple text overlays on separate pages', async ({ page }) => {
  const sourceBytes = await createSourcePdf(2);
  const originalSnapshot = Buffer.from(sourceBytes);
  await openOverlayTool(page, sourceBytes);

  await page.getByLabel('Text to insert or edit').fill('FIRST PAGE OVERLAY');
  await page.getByLabel('Font size (pt)').fill('28');
  await page.getByLabel('X from left (%)').fill('12');
  await page.getByLabel('Y from bottom (%)').fill('18');
  await page.getByRole('button', { name: 'Add text overlay' }).click();
  await expect(page.getByText('FIRST PAGE OVERLAY')).toBeVisible();

  await page.getByLabel('Preview page').selectOption('2');
  await page.getByLabel('Text to insert or edit').fill('SECOND PAGE OVERLAY');
  await page.getByLabel('X from left (%)').fill('20');
  await page.getByLabel('Y from bottom (%)').fill('22');
  await page.getByRole('button', { name: 'Add text overlay' }).click();
  await expect(page.getByText('SECOND PAGE OVERLAY')).toBeVisible();

  const exportedBytes = await exportAndReadDownload(page);
  expect(sourceBytes).toEqual(originalSnapshot);
  const exportedDocument = await PDFDocument.load(exportedBytes);
  expect(exportedDocument.getPageCount()).toBe(2);

  const independentDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-text-overlay-'));
  const independentPath = join(independentDirectory, 'text-overlays.pdf');
  const renderPrefix = join(independentDirectory, 'text-overlay-page');
  try {
    await writeFile(independentPath, exportedBytes);
    const info = spawnSync('pdfinfo', [independentPath], { encoding: 'utf8' });
    expect(info.status, info.stderr).toBe(0);
    expect(info.stdout).toMatch(/Pages:\s+2/);

    const text = spawnSync('pdftotext', [independentPath, '-'], { encoding: 'utf8' });
    expect(text.status, text.stderr).toBe(0);
    expect(text.stdout).toContain('Original PDF text remains present on page 1');
    expect(text.stdout).toContain('Original PDF text remains present on page 2');
    expect(text.stdout).toContain('FIRST PAGE OVERLAY');
    expect(text.stdout).toContain('SECOND PAGE OVERLAY');

    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '2', '-png', independentPath, renderPrefix],
      {
        encoding: 'utf8'
      }
    );
    expect(render.status, render.stderr).toBe(0);
    for (const pageNumber of [1, 2]) {
      const renderedPng = await readFile(renderPrefix + '-' + pageNumber + '.png');
      expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(renderedPng.length).toBeGreaterThan(1_000);
    }
  } finally {
    await rm(independentDirectory, { recursive: true, force: true });
  }

  await openExportInViewer(page, exportedBytes);
  const firstPage = page.locator('[data-pdf-continuous-page="1"] .textLayer');
  await expect(firstPage).toContainText('Original PDF text remains present on page 1', {
    timeout: 20_000
  });
  await expect(firstPage).toContainText('FIRST PAGE OVERLAY', { timeout: 20_000 });

  const secondPage = page.locator('[data-pdf-continuous-page="2"] .textLayer');
  await secondPage.scrollIntoViewIfNeeded();
  await expect(secondPage).toContainText('Original PDF text remains present on page 2', {
    timeout: 20_000
  });
  await expect(secondPage).toContainText('SECOND PAGE OVERLAY', { timeout: 20_000 });
});

test('previews and exports a PNG image on a new PDF copy', async ({ page }) => {
  const sourceBytes = await createSourcePdf();
  const originalSnapshot = Buffer.from(sourceBytes);
  await openOverlayTool(page, sourceBytes);

  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const imageBytes = await createRedPng(page);
  await page.locator('input[type="file"][accept*="image/png"]').setInputFiles({
    name: 'red-square.png',
    mimeType: 'image/png',
    buffer: imageBytes
  });
  await expect(page.getByRole('button', { name: /Image overlay 1/ })).toBeVisible();
  await page.getByLabel('Selected image width (% of page)').fill('20');
  await page.getByLabel('X from left (%)').fill('10');
  await page.getByLabel('Y from bottom (%)').fill('10');

  const exportedBytes = await exportAndReadDownload(page);
  expect(sourceBytes).toEqual(originalSnapshot);
  const exportedDocument = await PDFDocument.load(exportedBytes);
  expect(exportedDocument.getPageCount()).toBe(1);

  const independentDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-image-overlay-'));
  const independentPath = join(independentDirectory, 'image-overlay.pdf');
  const renderPrefix = join(independentDirectory, 'image-overlay-page');
  try {
    await writeFile(independentPath, exportedBytes);
    const info = spawnSync('pdfinfo', [independentPath], { encoding: 'utf8' });
    expect(info.status, info.stderr).toBe(0);
    expect(info.stdout).toMatch(/Pages:\s+1/);

    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', independentPath, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const renderedPng = await readFile(renderPrefix + '.png');
    expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(renderedPng.length).toBeGreaterThan(1_000);
  } finally {
    await rm(independentDirectory, { recursive: true, force: true });
  }

  await openExportInViewer(page, exportedBytes);
  const canvas = page.locator('[data-pdf-continuous-page="1"] canvas');
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(
      async () =>
        canvas.evaluate((element) => {
          const target = element as HTMLCanvasElement;
          const context = target.getContext('2d');
          if (!context) return false;
          const x = Math.min(target.width - 1, Math.max(0, Math.round(target.width * 0.2)));
          const y = Math.min(target.height - 1, Math.max(0, Math.round(target.height * 0.82)));
          const pixel = context.getImageData(x, y, 1, 1).data;
          return pixel[0] > 180 && pixel[1] < 90 && pixel[2] < 130;
        }),
      { timeout: 20_000 }
    )
    .toBe(true);
});

test('moves overlays with the pointer and arrow keys and resizes images proportionally', async ({
  page
}) => {
  await openOverlayTool(page, await createSourcePdf());
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const imageBytes = await createRedPng(page);
  await page.locator('input[type="file"][accept*="image/png"]').setInputFiles({
    name: 'resizable-square.png',
    mimeType: 'image/png',
    buffer: imageBytes
  });

  const overlay = page.getByRole('button', { name: /Image overlay 1/ });
  await expect(overlay).toBeVisible();
  await overlay.scrollIntoViewIfNeeded();
  const initialX = Number(await page.getByLabel('X from left (%)').inputValue());
  const initialBox = await overlay.boundingBox();
  if (!initialBox) throw new Error('The image overlay is not positioned in the preview.');

  await page.mouse.move(initialBox.x + initialBox.width / 2, initialBox.y + initialBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    initialBox.x + initialBox.width / 2 + 30,
    initialBox.y + initialBox.height / 2 + 10
  );
  await page.mouse.up();
  const movedX = Number(await page.getByLabel('X from left (%)').inputValue());
  expect(movedX).toBeGreaterThan(initialX);

  const resizeHandle = overlay.locator('[data-overlay-resize="true"]');
  const handleBox = await resizeHandle.boundingBox();
  if (!handleBox) throw new Error('The image resize handle is not visible.');
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + handleBox.width / 2 + 35, handleBox.y + handleBox.height / 2);
  await page.mouse.up();
  const resizedWidth = Number(
    await page.getByLabel('Selected image width (% of page)').inputValue()
  );
  expect(resizedWidth).toBeGreaterThan(25);

  const beforeKeyboardMove = Number(await page.getByLabel('X from left (%)').inputValue());
  await overlay.focus();
  await page.keyboard.press('ArrowRight');
  const afterKeyboardMove = Number(await page.getByLabel('X from left (%)').inputValue());
  expect(afterKeyboardMove).toBeGreaterThan(beforeKeyboardMove);
});

test('adds rotated-page text, a drawn signature and a stamp to one PDF copy', async ({ page }) => {
  await openOverlayTool(page, await createSourcePdf(1, 90));

  await page.getByLabel('Text to insert or edit').fill('ROTATED PAGE TEXT');
  await page.getByRole('button', { name: 'Add text overlay' }).click();
  await expect(page.getByText('ROTATED PAGE TEXT')).toBeVisible();

  await page.getByRole('button', { name: 'Signature', exact: true }).click();
  const signaturePad = page.getByLabel('Signature drawing area');
  await expect(signaturePad).toBeVisible();
  const padBox = await signaturePad.boundingBox();
  if (!padBox) throw new Error('The signature drawing area is not visible.');

  await page.mouse.move(padBox.x + 35, padBox.y + padBox.height * 0.65);
  await page.mouse.down();
  await page.mouse.move(padBox.x + padBox.width * 0.35, padBox.y + padBox.height * 0.3, {
    steps: 5
  });
  await page.mouse.move(padBox.x + padBox.width * 0.62, padBox.y + padBox.height * 0.7, {
    steps: 5
  });
  await page.mouse.move(padBox.x + padBox.width * 0.88, padBox.y + padBox.height * 0.25, {
    steps: 5
  });
  await page.mouse.up();

  await page.getByRole('button', { name: 'Add signature' }).click();
  await expect(page.getByRole('button', { name: /Signature.*Page 1/ })).toBeVisible();

  await page.getByRole('button', { name: 'Stamp', exact: true }).click();
  await page.getByLabel('Stamp preset').selectOption('APPROVED');
  await page.getByRole('button', { name: 'Add stamp' }).click();
  await expect(page.getByRole('button', { name: /APPROVED stamp.*Page 1/ })).toBeVisible();

  await page.getByRole('button', { name: 'Export PDF copy' }).click();
  await expect(page.getByText('New PDF copy ready')).toBeVisible({ timeout: 20_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('content-overlay-source-with-overlays.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();
  const exportedBytes = await readFile(outputPath!);

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+1/);
  expect(pdfInfo.stdout).toMatch(/Page rot:\s+90/);

  const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-'));
  const renderPrefix = join(renderDirectory, 'overlay-first-page');
  try {
    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', outputPath!, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const renderedPng = await readFile(`${renderPrefix}.png`);
    expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(renderedPng.length).toBeGreaterThan(1_000);
  } finally {
    await rm(renderDirectory, { recursive: true, force: true });
  }

  const exportedDocument = await PDFDocument.load(exportedBytes);
  expect(exportedDocument.getPageCount()).toBe(1);
  expect(exportedDocument.getPage(0).getRotation().angle).toBe(90);

  await openExportInViewer(page, exportedBytes);
  const textLayer = page.locator('[data-pdf-continuous-page="1"] .textLayer');
  await expect(textLayer).toContainText('ROTATED PAGE TEXT', { timeout: 20_000 });
});

test('homepage renders the extracted tool gallery with core actions', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  const gallery = page.locator('#tools');
  await expect(gallery.getByRole('heading', { name: 'View & read' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Merge PDFs' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Add text & images' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Searchable OCR' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Advanced PDF workspace' })).toBeVisible();
  await expect(gallery.getByRole('button', { name: 'Open merge tool — Open tool' })).toBeVisible();
});

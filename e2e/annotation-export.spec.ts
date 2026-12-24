import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

async function createAnnotationExportPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);

  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('ANNOTATION EXPORT SOURCE PAGE ONE', {
    x: 48,
    y: 720,
    size: 18,
    font
  });

  const rotatedPage = document.addPage([500, 700]);
  rotatedPage.setCropBox(20, 30, 420, 620);
  rotatedPage.setRotation(degrees(90));
  rotatedPage.drawText('ROTATED CROP BOX SOURCE PAGE TWO', {
    x: 50,
    y: 580,
    size: 16,
    font
  });

  return Buffer.from(await document.save());
}

async function extractPageText(bytes: Uint8Array): Promise<string[]> {
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  const document = await loadingTask.promise;

  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const items = (await page.getTextContent()).items.flatMap((item) =>
        'str' in item ? [item.str] : []
      );
      pages.push(items.join(' '));
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

async function readDownload(download: { path: () => Promise<string | null> }): Promise<Uint8Array> {
  const path = await download.path();
  expect(path).toBeTruthy();
  return new Uint8Array(await readFile(path!));
}

async function verifyAnnotationExportWithPoppler(bytes: Uint8Array): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-annotation-poppler-'));
  const pdfPath = join(directory, 'annotated.pdf');

  try {
    await writeFile(pdfPath, bytes);
    const info = spawnSync('pdfinfo', ['-f', '1', '-l', '2', '-box', pdfPath], {
      encoding: 'utf8'
    });
    expect(info.status, info.stderr).toBe(0);
    expect(info.stdout).toMatch(/Pages:\s+2/);
    expect(info.stdout).toMatch(/Page\s+2 rot:\s+90/);

    const extracted = spawnSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
    expect(extracted.status, extracted.stderr).toBe(0);
    const normalizedText = extracted.stdout.replace(/\s+/g, ' ');
    expect(normalizedText).toContain('ANNOTATION EXPORT SOURCE PAGE ONE');
    expect(normalizedText).toContain('QA annotation export note');

    for (const pageNumber of [1, 2]) {
      const prefix = join(directory, `page-${pageNumber}`);
      const rendered = spawnSync(
        'pdftoppm',
        [
          '-f',
          String(pageNumber),
          '-l',
          String(pageNumber),
          '-singlefile',
          '-png',
          pdfPath,
          prefix
        ],
        { encoding: 'utf8' }
      );
      expect(rendered.status, rendered.stderr).toBe(0);
      const png = await readFile(`${prefix}.png`);
      expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(png.length).toBeGreaterThan(1_000);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('exports UI annotations into a new PDF and preserves selectable content and page geometry', async ({
  page
}) => {
  const network = monitorExternalRequests(page);
  const sourceBytes = await createAnnotationExportPdf();
  const originalBytes = Buffer.from(sourceBytes);

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await page.locator('#file-input').setInputFiles({
    name: 'annotation-roundtrip.pdf',
    mimeType: 'application/pdf',
    buffer: sourceBytes
  });

  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Switch to page tools' }).click();
  await expect(page.locator('[data-page-surface]')).toBeVisible();

  const exportButton = page.getByRole('button', { name: 'Export annotations into a new PDF' });
  await expect(exportButton).toBeDisabled();

  const textLayer = page.getByRole('group', { name: 'Selectable text for page 1' });
  await expect(textLayer).toContainText('ANNOTATION EXPORT SOURCE PAGE ONE');
  await textLayer.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await textLayer.dispatchEvent('mouseup');

  const highlightButton = page.getByRole('button', { name: 'Highlight selection' });
  await expect(highlightButton).toBeEnabled();
  await highlightButton.click();
  await expect(page.locator('[data-annotation-type="highlight"]').first()).toBeVisible();

  await page.getByRole('button', { name: 'Place note' }).click();
  await page.locator('[data-page-surface]').click({ position: { x: 180, y: 220 } });
  const noteInput = page.getByRole('textbox', { name: 'Note text' });
  await expect(noteInput).toBeVisible();
  await noteInput.fill('QA annotation export note');

  await expect(exportButton).toBeDisabled();
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(exportButton).toBeEnabled();
  await expect(exportButton).toContainText('(2)');

  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  expect(download.suggestedFilename()).toBe('annotation-roundtrip-annotated.pdf');
  await expect(page.getByRole('status').last()).toContainText('The original is unchanged.');

  const outputBytes = await readDownload(download);
  await verifyAnnotationExportWithPoppler(outputBytes);
  const output = await PDFDocument.load(outputBytes);
  const original = await PDFDocument.load(originalBytes);

  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getMediaBox()).toMatchObject(original.getPage(0).getMediaBox());
  expect(output.getPage(1).getMediaBox()).toMatchObject(original.getPage(1).getMediaBox());
  expect(output.getPage(1).getCropBox()).toMatchObject(original.getPage(1).getCropBox());
  expect(output.getPage(1).getRotation().angle).toBe(90);

  const extractedText = await extractPageText(outputBytes);
  expect(extractedText[0]).toContain('ANNOTATION EXPORT SOURCE PAGE ONE');
  expect(extractedText[0]).toContain('QA annotation export note');
  expect(extractedText[1]).toContain('ROTATED CROP BOX SOURCE PAGE TWO');

  // Export must not mutate the source bytes supplied to the local file picker.
  expect(sourceBytes).toEqual(originalBytes);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('exports a Devanagari text note as local vector outlines', async ({ page }) => {
  const sourceBytes = await createAnnotationExportPdf();
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('#file-input').setInputFiles({
    name: 'devanagari-annotation.pdf',
    mimeType: 'application/pdf',
    buffer: sourceBytes
  });

  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Switch to page tools' }).click();
  await expect(page.locator('[data-page-surface]')).toBeVisible();
  await page.getByRole('button', { name: 'Place note' }).click();
  await page.locator('[data-page-surface]').click({ position: { x: 180, y: 220 } });
  const noteInput = page.getByRole('textbox', { name: 'Note text' });
  await expect(noteInput).toBeVisible();
  await noteInput.fill('यह समीक्षा टिप्पणी है');
  await page.getByRole('button', { name: 'Save note' }).click();

  const exportButton = page.getByRole('button', { name: 'Export annotations into a new PDF' });
  await expect(exportButton).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  const outputBytes = await readDownload(download);
  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const document = await loadingTask.promise;

  try {
    expect(document.numPages).toBe(2);
    const pageOne = await document.getPage(1);
    const rotatedPage = await document.getPage(2);
    expect(rotatedPage.rotate).toBe(90);
    const operators = await pageOne.getOperatorList();
    expect(operators.fnArray).toContain(pdfjs.OPS.constructPath);
    const textItems = (await pageOne.getTextContent()).items.filter((item) => 'str' in item);
    expect(textItems.map((item) => item.str)).toContain('N');
    expect(textItems.map((item) => item.str).join(' ')).not.toContain('यह समीक्षा टिप्पणी है');
  } finally {
    await loadingTask.destroy();
  }
});

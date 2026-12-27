import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { monitorExternalRequests } from './helpers/network-guard';
import { appUrl } from './helpers/app-url';

async function createComparisonPdfs(): Promise<{ baseline: Buffer; updated: Buffer }> {
  const createDocument = async (version: 'baseline' | 'updated') => {
    const document = await PDFDocument.create();
    const embeddedFont = await document.embedFont(StandardFonts.Helvetica);
    const sharedPage = document.addPage([612, 792]);
    sharedPage.drawText('SHARED CONTENT', { x: 54, y: 720, size: 18, font: embeddedFont });

    const changedPage = document.addPage([612, 792]);
    changedPage.drawText(version === 'baseline' ? 'OLD CONTRACT TEXT' : 'UPDATED CONTRACT TEXT', {
      x: 54,
      y: 720,
      size: 18,
      font: embeddedFont
    });

    if (version === 'updated') {
      const addedPage = document.addPage([612, 792]);
      addedPage.drawText('NEW APPENDIX PAGE', { x: 54, y: 720, size: 18, font: embeddedFont });
    }
    return Buffer.from(await document.save());
  };

  const [baseline, updated] = await Promise.all([
    createDocument('baseline'),
    createDocument('updated')
  ]);
  return { baseline, updated };
}

test('compares local PDF text, rendered appearance, and added pages', async ({ page }) => {
  const network = monitorExternalRequests(page);
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();

  await expect(page.getByRole('heading', { name: 'Compare PDFs' })).toBeVisible();
  const compareButton = page.getByRole('button', { name: 'Compare PDFs' });
  await expect(compareButton).toBeDisabled();

  const documents = await createComparisonPdfs();
  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'baseline.pdf',
    mimeType: 'application/pdf',
    buffer: documents.baseline
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'updated.pdf',
    mimeType: 'application/pdf',
    buffer: documents.updated
  });
  await expect(compareButton).toBeEnabled();
  await compareButton.click();

  await expect(page.getByRole('status')).toContainText('Comparison complete.', { timeout: 20000 });
  const results = page.locator('[aria-label="PDF comparison results"]');
  await expect(results.getByRole('heading', { name: 'Page-by-page results' })).toBeVisible();
  await expect(results.getByText('Changed pages', { exact: true })).toBeVisible();
  await expect(results.getByText('No detected change')).toBeVisible();
  await expect(results.getByText('Changed', { exact: true })).toBeVisible();
  await expect(results.getByText('Added in updated PDF')).toBeVisible();
  await results.getByText('Show text excerpts').click();
  await expect(results.getByText('OLD CONTRACT TEXT')).toBeVisible();
  await expect(results.getByText('UPDATED CONTRACT TEXT')).toBeVisible();
  await expect(results.getByText('2 baseline pages · 3 updated pages')).toBeVisible();
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

async function createLongComparisonPdf(label: string, pageCount: number): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText(label + ' comparison page ' + pageNumber, {
      x: 48,
      y: 720,
      size: 16,
      font
    });
  }
  return Buffer.from(await document.save());
}

test('cancels an in-progress PDF comparison and releases its worker', async ({ page }) => {
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();

  const [baseline, updated] = await Promise.all([
    createLongComparisonPdf('BASELINE', 120),
    createLongComparisonPdf('UPDATED', 120)
  ]);
  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'baseline-long.pdf',
    mimeType: 'application/pdf',
    buffer: baseline
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'updated-long.pdf',
    mimeType: 'application/pdf',
    buffer: updated
  });

  const compareButton = page.getByRole('button', { name: 'Compare PDFs' });
  await expect(compareButton).toBeEnabled();
  await compareButton.click();
  const cancelButton = page.getByRole('button', { name: 'Cancel' });
  await expect(cancelButton).toBeVisible();
  await cancelButton.click();

  await expect(page.locator('[role="status"]').last()).toContainText(
    'Comparison cancelled. No output was created.',
    { timeout: 15_000 }
  );
  await expect(page.getByRole('button', { name: 'Compare PDFs' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
});

async function createTextlessComparisonPdfs(): Promise<{ baseline: Buffer; updated: Buffer }> {
  const createDocument = async (addVisualChange: boolean) => {
    const document = await PDFDocument.create();
    document.addPage([612, 792]);
    const secondPage = document.addPage([612, 792]);
    if (addVisualChange) {
      // A small vector mark changes appearance without adding selectable text.
      secondPage.drawRectangle({
        x: 300,
        y: 400,
        width: 30,
        height: 30
      });
    }
    return Buffer.from(await document.save());
  };

  const [baseline, updated] = await Promise.all([createDocument(false), createDocument(true)]);
  return { baseline, updated };
}

test('detects a localized visual-only change on a later textless page', async ({ page }) => {
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();

  const documents = await createTextlessComparisonPdfs();
  const originalBaseline = Buffer.from(documents.baseline);
  const originalUpdated = Buffer.from(documents.updated);
  for (const bytes of [documents.baseline, documents.updated]) {
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
    const document = await task.promise;
    try {
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const text = await document.getPage(pageNumber).then((pdfPage) => pdfPage.getTextContent());
        expect(
          text.items.filter((item) => 'str' in item && item.str.trim().length > 0)
        ).toHaveLength(0);
      }
    } finally {
      await task.destroy();
    }
  }
  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'textless-baseline.pdf',
    mimeType: 'application/pdf',
    buffer: documents.baseline
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'textless-updated.pdf',
    mimeType: 'application/pdf',
    buffer: documents.updated
  });
  await page.getByRole('button', { name: 'Compare PDFs' }).click();

  await expect(page.getByRole('status')).toContainText(
    'Comparison complete. 1 changed, 1 unchanged, 0 added, and 0 removed pages.',
    { timeout: 20_000 }
  );
  const results = page.locator('[aria-label="PDF comparison results"]');
  await expect(results.getByText('Changed pages', { exact: true })).toBeVisible();
  await expect(results.getByText('Changed', { exact: true })).toHaveCount(1);
  await expect(results.getByText('No detected change', { exact: true })).toHaveCount(1);
  const changedPage = results.locator('article').nth(1);
  await expect(changedPage.getByRole('heading', { name: 'Page 2' })).toBeVisible();
  await expect(changedPage.getByText('Text unchanged')).toBeVisible();
  await expect(changedPage.getByText(/\d+\.\d{2}% pixels differ/)).toBeVisible();
  expect(documents.baseline).toEqual(originalBaseline);
  expect(documents.updated).toEqual(originalUpdated);
});

test('compares an authentic 28-page PDF and isolates a controlled single-page revision', async ({
  page
}) => {
  test.setTimeout(180_000);
  const network = monitorExternalRequests(page);
  const source = await readFile(
    join(process.cwd(), '.cache', 'real-world-fixtures', 'arxiv-rational-cherednik-torus-knots.pdf')
  );
  const baseline = Buffer.from(source);
  const updatedDocument = await PDFDocument.load(source);
  expect(updatedDocument.getPageCount()).toBe(28);
  const revisionFont = await updatedDocument.embedFont(StandardFonts.Helvetica);
  updatedDocument.getPage(13).drawText('CONTROLLED COMPARISON REVISION — PAGE 14', {
    x: 48,
    y: 42,
    size: 11,
    font: revisionFont
  });
  const updated = Buffer.from(await updatedDocument.save());

  const sourceLoadingTask = pdfjs.getDocument({ data: new Uint8Array(baseline) });
  const updatedLoadingTask = pdfjs.getDocument({ data: new Uint8Array(updated) });
  const sourceDocument = await sourceLoadingTask.promise;
  const updatedBytesDocument = await updatedLoadingTask.promise;
  try {
    expect(sourceDocument.numPages).toBe(28);
    expect(updatedBytesDocument.numPages).toBe(28);
    const originalPageText = await sourceDocument
      .getPage(14)
      .then((pdfPage) => pdfPage.getTextContent());
    const revisedPageText = await updatedBytesDocument
      .getPage(14)
      .then((pdfPage) => pdfPage.getTextContent());
    expect(
      originalPageText.items.map((item) => ('str' in item ? item.str : '')).join(' ')
    ).not.toContain('CONTROLLED COMPARISON REVISION');
    expect(
      revisedPageText.items.map((item) => ('str' in item ? item.str : '')).join(' ')
    ).toContain('CONTROLLED COMPARISON REVISION');
  } finally {
    await Promise.all([sourceLoadingTask.destroy(), updatedLoadingTask.destroy()]);
  }

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
  await expect(page.getByRole('heading', { name: 'Compare PDFs' })).toBeVisible();
  await page.locator('#compare-baseline-input').setInputFiles({
    name: 'authentic-28-page-baseline.pdf',
    mimeType: 'application/pdf',
    buffer: baseline
  });
  await page.locator('#compare-updated-input').setInputFiles({
    name: 'authentic-28-page-revision.pdf',
    mimeType: 'application/pdf',
    buffer: updated
  });
  await page.getByRole('button', { name: 'Compare PDFs' }).click();

  await expect(page.getByRole('status')).toContainText(
    'Comparison complete. 1 changed, 27 unchanged, 0 added, and 0 removed pages.',
    { timeout: 150_000 }
  );
  const results = page.locator('[aria-label="PDF comparison results"]');
  await expect(results.getByRole('heading', { name: 'Page-by-page results' })).toBeVisible();
  await expect(results.getByText('Changed', { exact: true })).toHaveCount(1);
  await expect(results.getByText('No detected change', { exact: true })).toHaveCount(27);
  await results.getByText('Show text excerpts').click();
  const changedPage = results.locator('article').nth(13);
  await expect(changedPage.getByRole('heading', { name: 'Page 14' })).toBeVisible();
  await expect(changedPage.getByText('CONTROLLED COMPARISON REVISION')).toBeVisible();
  expect(source).toEqual(baseline);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

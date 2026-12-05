import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

async function createTwoPagePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  document.addPage([420, 300]);
  return Buffer.from(await document.save());
}

test('adds watermark and page numbers to selected pages and downloads a new PDF', async ({
  page
}) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open watermark and page numbers tool' }).click();

  await page.locator('#watermark-file-input').setInputFiles({
    name: 'watermark-regression.pdf',
    mimeType: 'application/pdf',
    buffer: await createTwoPagePdf()
  });
  await expect(page.getByLabel('Pages to update')).toHaveValue('1-2');
  await page.getByLabel('Pages to update').fill('2');
  await page.getByLabel('Watermark text').fill('CONFIDENTIAL');
  await expect(page.getByText('Live preview')).toBeVisible();
  await page.getByRole('button', { name: 'Apply overlays' }).click();
  await expect(page.getByRole('heading', { name: 'Your updated PDF is ready' })).toBeVisible();

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of watermark-regression-watermarked.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', {
      name: 'View PDF — preview watermark-regression-watermarked.pdf'
    })
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('watermark-regression-watermarked.pdf');
  const path = await download.path();
  expect(path).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(path!));
  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getWidth()).toBe(612);
  expect(output.getPage(1).getWidth()).toBe(420);

  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const reopened = await loadingTask.promise;
  try {
    expect(reopened.numPages).toBe(2);
    const firstPage = await reopened.getPage(1);
    const secondPage = await reopened.getPage(2);
    expect(firstPage.getViewport({ scale: 1 }).width).toBe(612);
    expect(secondPage.getViewport({ scale: 1 }).width).toBe(420);
    const secondPageText = (await secondPage.getTextContent()).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    expect(secondPageText).toContain('CONFIDENTIAL');
    expect((await secondPage.getOperatorList()).fnArray.length).toBeGreaterThan(0);
  } finally {
    await loadingTask.destroy();
  }
});

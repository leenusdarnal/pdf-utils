import { expect, test } from '@playwright/test';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';
import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

async function createFourPagePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= 4; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText('Split preview source page ' + pageNumber, {
      x: 48,
      y: 720,
      size: 18,
      font
    });
  }
  return Buffer.from(await document.save());
}

test('previews each split output with its exact first-page thumbnail before download', async ({
  page
}) => {
  const network = monitorExternalRequests(page);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open split tool — Open tool' }).click();

  await page.locator('#split-file-input').setInputFiles({
    name: 'split-preview-source.pdf',
    mimeType: 'application/pdf',
    buffer: await createFourPagePdf()
  });

  await expect(page.getByLabel('Page range for output 1')).toHaveValue('1-4');
  await expect(
    page.getByText('split-preview-source.pdf', { exact: true }).locator('..')
  ).toContainText(/KB|MB/);
  await page.getByLabel('Page range for output 1').fill('1-2');
  await page.getByRole('button', { name: /Add output/ }).click();
  await page.getByLabel('Page range for output 2').fill('3-4');
  await page.getByRole('button', { name: 'Create output PDFs' }).click();

  const firstOutput = page.locator('[data-split-output="1"]');
  const secondOutput = page.locator('[data-split-output="2"]');
  await expect(firstOutput).toBeVisible();
  await expect(secondOutput).toBeVisible();
  await expect(firstOutput).toContainText('Part 1 · Pages 1-2');
  await expect(firstOutput).toContainText('split-preview-source-part-1.pdf');
  await expect(firstOutput).toContainText(/\d+ KB|\d+\.\d+ MB/);
  await expect(secondOutput).toContainText('Part 2 · Pages 3-4');
  await expect(secondOutput).toContainText('split-preview-source-part-2.pdf');

  for (const output of [firstOutput, secondOutput]) {
    const thumbnail = output.locator('[data-testid="pdf-page-thumbnail"] img');
    await expect(thumbnail).toBeVisible({ timeout: 15_000 });
    await expect(thumbnail).toHaveAttribute(
      'alt',
      /Exact first-page thumbnail of split-preview-source-part-/
    );
    await expect(thumbnail).toHaveAttribute('src', /^data:image\/png;base64,/);
    await expect(output.getByRole('button', { name: /View PDF/ })).toBeVisible();
    await expect(output.getByRole('button', { name: /Download part/ })).toBeVisible();
  }

  await firstOutput.getByRole('button', { name: /View PDF/ }).click();
  const previewViewer = page.locator('[aria-label="PDF viewer"]');
  await expect(previewViewer).toBeVisible();
  await expect(previewViewer.getByRole('status')).toContainText('Page 1 of 2');
  await expect(
    previewViewer.getByRole('group', { name: 'Selectable text for page 1' })
  ).toContainText('Split preview source page 1');

  await page.getByRole('button', { name: 'Close document' }).click();
  await expect(page.locator('[data-testid="pdf-preview-dialog"]')).toBeHidden();

  // Download and independently reopen each part with PDF.js, checking its exact page range.
  for (const [output, expectedFirstPage] of [
    [firstOutput, 'Split preview source page 1'],
    [secondOutput, 'Split preview source page 3']
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      output.getByRole('button', { name: /Download part/ }).click()
    ]);
    const path = await download.path();
    expect(path).toBeTruthy();
    const bytes = new Uint8Array(await readFile(path!));
    const loadingTask = pdfjs.getDocument({ data: bytes });
    const reopened = await loadingTask.promise;
    try {
      expect(reopened.numPages).toBe(2);
      const firstPage = await reopened.getPage(1);
      const text = (await firstPage.getTextContent()).items
        .filter((item) => 'str' in item)
        .map((item) => item.str)
        .join(' ');
      expect(text).toContain(expectedFirstPage);
    } finally {
      await loadingTask.destroy();
    }
  }

  expect(pageErrors, 'Previewing split output should not produce browser errors').toEqual([]);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

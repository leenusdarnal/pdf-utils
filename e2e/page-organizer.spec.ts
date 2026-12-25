import { expect, test } from '@playwright/test';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function createThreePagePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const label of ['PAGE ONE SENTINEL', 'PAGE TWO SENTINEL', 'PAGE THREE SENTINEL']) {
    const page = document.addPage([612, 792]);
    page.drawText(label, { x: 48, y: 720, size: 20, font });
  }
  return Buffer.from(await document.save());
}

test('organizes, rotates, duplicates, deletes and exports pages in the requested order', async ({
  page
}) => {
  const network = monitorExternalRequests(page);
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles({
      name: 'page-organization-source.pdf',
      mimeType: 'application/pdf',
      buffer: await createThreePagePdf()
    });

  await expect(page.getByRole('heading', { name: 'Organize pages' })).toBeVisible({
    timeout: 20_000
  });
  await expect(page.getByTestId('selected-pdf-file-name')).toHaveText(
    'page-organization-source.pdf'
  );
  await expect(page.getByTestId('pdf-page-thumbnail').locator('img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of page-organization-source.pdf',
    { timeout: 20_000 }
  );
  const viewPdfButton = page.getByRole('button', {
    name: 'View PDF — preview page-organization-source.pdf'
  });
  await expect(viewPdfButton).toBeVisible();
  await viewPdfButton.click();
  await expect(page.getByTestId('pdf-preview-dialog')).toBeVisible();
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();
  await expect(page.getByRole('region', { name: 'PDF page thumbnails' })).toBeVisible();
  await page.getByRole('button', { name: 'Close document' }).click();
  await expect(page.getByTestId('pdf-preview-dialog')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Page 3' })).toBeVisible({ timeout: 20_000 });

  await page.getByRole('button', { name: 'Move page 1 down' }).click();
  await page.getByRole('button', { name: 'Rotate page 1 90 degrees clockwise' }).click();

  await page.getByRole('checkbox', { name: 'Select page 2' }).check();
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Page 4' })).toBeVisible();

  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await page.getByRole('button', { name: 'Clear selection', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select page 4' }).check();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('3 pages in output')).toBeVisible();

  await page.getByRole('button', { name: 'Create organized PDF', exact: true }).click();

  const outputPreview = page.getByRole('region', { name: 'Organized PDF output' });
  await expect(outputPreview).toBeVisible();
  await expect(outputPreview.getByRole('heading', { name: 'Preview your output' })).toBeVisible();
  await expect(outputPreview.getByTestId('pdf-page-thumbnail').locator('img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of page-organization-source-organized.pdf'
  );
  await expect(
    outputPreview.getByRole('button', {
      name: 'View PDF — preview page-organization-source-organized.pdf'
    })
  ).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await outputPreview.getByRole('button', { name: 'Download PDF', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('page-organization-source-organized.pdf');
  const downloadPath = await download.path();
  if (!downloadPath) throw new Error('The organized PDF was not available to the test.');

  const outputBytes = new Uint8Array(await readFile(downloadPath));

  const externalInfo = spawnSync('pdfinfo', ['-f', '1', '-l', '3', '-box', downloadPath], {
    encoding: 'utf8'
  });
  expect(externalInfo.status, externalInfo.stderr).toBe(0);
  expect(externalInfo.stdout).toMatch(/Pages:\s+3/);
  expect(externalInfo.stdout).toMatch(/Page\s+1 rot:\s+90/);

  const externalText = spawnSync('pdftotext', [downloadPath, '-'], { encoding: 'utf8' });
  expect(externalText.status, externalText.stderr).toBe(0);
  expect(externalText.stdout.indexOf('PAGE TWO SENTINEL')).toBeLessThan(
    externalText.stdout.indexOf('PAGE ONE SENTINEL')
  );
  expect((externalText.stdout.match(/PAGE ONE SENTINEL/g) ?? []).length).toBe(2);
  expect(externalText.stdout).not.toContain('PAGE THREE SENTINEL');

  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(3);
  expect(output.getPage(0).getRotation().angle).toBe(90);

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const reopened = await loadingTask.promise;
  try {
    const pageTexts: string[] = [];
    for (let pageNumber = 1; pageNumber <= reopened.numPages; pageNumber += 1) {
      const outputPage = await reopened.getPage(pageNumber);
      const text = (await outputPage.getTextContent()).items
        .filter((item) => 'str' in item)
        .map((item) => item.str)
        .join(' ');
      pageTexts.push(text);
    }
    expect(pageTexts[0]).toContain('PAGE TWO SENTINEL');
    expect(pageTexts[1]).toContain('PAGE ONE SENTINEL');
    expect(pageTexts[2]).toContain('PAGE ONE SENTINEL');
    expect(pageTexts.join(' ')).not.toContain('PAGE THREE SENTINEL');
  } finally {
    await loadingTask.destroy();
  }
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

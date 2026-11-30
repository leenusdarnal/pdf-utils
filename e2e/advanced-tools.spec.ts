import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

async function makePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  document.addPage([612, 792]);
  return document.save();
}

test('advanced workspace is reachable from the homepage', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Open tools in advanced PDF workspace' }).click();
  await expect(page).toHaveURL(/\/advanced$/);
  await expect(page.getByRole('heading', { name: 'Advanced PDF workspace' })).toBeVisible();
  await expect(page.getByLabel('Choose a tool')).toHaveValue('crop');
});

test('crop exports a separate PDF copy and reports its non-redaction boundary', async ({
  page
}) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('#single-file').setInputFiles({
    name: 'fixture.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makePdf())
  });
  await expect(page.getByRole('status').last()).toContainText('fixture.pdf · 2 pages loaded');
  await expect(page.getByRole('button', { name: 'Process PDF' })).toBeEnabled();
  await expect(page.getByText(/does not erase hidden content/)).toBeVisible();

  await page.getByLabel('Top (%)').fill('5');
  await page.getByRole('button', { name: 'Process PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to download' })).toBeVisible();
  await expect(page.getByRole('status').last()).toContainText('original file has not been changed');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('fixture-updated.pdf');
});

test('batch workflow isolates a bad PDF from other selected files', async ({ page }) => {
  const bytes = Buffer.from(await makePdf());
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  const modeSelect = page.getByLabel('Choose a tool');
  await modeSelect.selectOption('batch');
  await expect(modeSelect).toHaveValue('batch');
  await expect(page.locator('#batch-files')).toBeVisible();
  await page.locator('#batch-files').setInputFiles([
    { name: 'good.pdf', mimeType: 'application/pdf', buffer: bytes },
    { name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') }
  ]);
  await expect(page.getByText(/2 file\(s\) selected/)).toBeVisible();
  await page.getByLabel('Update metadata').check();
  await page.getByRole('button', { name: 'Run batch workflow' }).click();

  await expect(page.getByRole('status').last()).toContainText('1 succeeded, 1 failed');
  await expect(page.getByText(/bad\.pdf: Choose a readable PDF/)).toBeVisible();
});

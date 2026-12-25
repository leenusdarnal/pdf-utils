import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';

async function createTwoPagePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('First image export page', { x: 72, y: 700, size: 24, font });
  const rotatedNonLetterPage = document.addPage([420, 300]);
  rotatedNonLetterPage.setRotation(degrees(90));
  rotatedNonLetterPage.drawText('Second rotated non-letter page', {
    x: 36,
    y: 240,
    size: 18,
    font
  });
  return Buffer.from(await document.save());
}

test('exports selected PDF pages as images and creates a ZIP download', async ({ page }) => {
  const network = monitorExternalRequests(page);
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF to images tool' }).click();

  await page.locator('#images-file-input').setInputFiles({
    name: 'pdf-utils-images.pdf',
    mimeType: 'application/pdf',
    buffer: await createTwoPagePdf()
  });

  await expect(page.getByRole('status')).toContainText('2 pages ready to export.');
  await expect(page.getByText('pdf-utils-images.pdf').locator('..')).toContainText(/KB|MB/);
  await expect(page.locator('[data-testid="pdf-page-thumbnail"] img')).toBeVisible();
  await page.getByLabel('Pages to export').fill('2');
  await page.getByRole('button', { name: 'Convert pages' }).click();

  await expect(page.locator('[data-image-output="2"]')).toBeVisible({ timeout: 20_000 });
  const imageOutput = page.locator('[data-image-output="2"]');
  await expect(imageOutput).toContainText('pdf-utils-images-page-2.png');
  const imageThumbnail = imageOutput.getByRole('img', {
    name: 'Exact exported thumbnail for page 2'
  });
  await expect(imageThumbnail).toBeVisible();
  await expect(imageThumbnail).toHaveAttribute('src', /^blob:/);
  const fullSizePreview = imageOutput.getByRole('link', {
    name: 'View full-size preview of pdf-utils-images-page-2.png'
  });
  await expect(fullSizePreview).toHaveAttribute('target', '_blank');
  await expect(fullSizePreview).toHaveAttribute('href', /^blob:/);
  expect(await fullSizePreview.getAttribute('href')).not.toBe(
    await imageThumbnail.getAttribute('src')
  );

  const [imageDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download page 2' }).click()
  ]);
  expect(imageDownload.suggestedFilename()).toBe('pdf-utils-images-page-2.png');
  const imagePath = await imageDownload.path();
  expect(imagePath).toBeTruthy();
  const imageBytes = await readFile(imagePath!);
  expect(imageBytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(imageBytes.length).toBeGreaterThan(1_000);
  const renderedWidth = imageBytes.readUInt32BE(16);
  const renderedHeight = imageBytes.readUInt32BE(20);
  expect(renderedWidth / renderedHeight).toBeCloseTo(300 / 420, 1);

  const [zipDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download all as ZIP' }).click()
  ]);
  expect(zipDownload.suggestedFilename()).toBe('pdf-utils-images-images.zip');
  const zipPath = await zipDownload.path();
  expect(zipPath).toBeTruthy();
  const zipBytes = await readFile(zipPath!);
  expect(zipBytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  expect(zipBytes.length).toBeGreaterThan(imageBytes.length);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('persists the selected dark theme after reload', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('pdf-utils-theme')) {
      localStorage.setItem('pdf-utils-theme', 'light');
    }
  });
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
});

test('follows the system theme until the user selects a preference', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('pdf-utils-theme'))).toBeNull();

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('pdf-utils-theme'))).toBe('dark');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

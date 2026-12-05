import { expect, test } from '@playwright/test';

const pdfUploadSurfaces = [
  {
    toolButton: 'Open PDF to images tool',
    fileInput: '#images-file-input'
  },
  {
    toolButton: 'Open split tool — Open tool',
    fileInput: '#split-file-input'
  },
  {
    toolButton: 'Open extract embedded images tool',
    fileInput: '#extract-images-pdf-input'
  },
  {
    toolButton: 'Open text and image overlay tool',
    fileInput: '#content-overlay-file-input'
  }
];

test('PDF upload surfaces handle empty and invalid files without stale previews', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  for (const surface of pdfUploadSurfaces) {
    await page.getByRole('button', { name: surface.toolButton }).click();
    await expect(page.getByText('No PDF selected', { exact: true })).toBeVisible();

    await page.locator(surface.fileInput).setInputFiles({
      name: 'not-a-pdf.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('This file is not a PDF.')
    });
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByTestId('pdf-preview-control')).toHaveCount(0);

    await page.locator(surface.fileInput).setInputFiles({
      name: 'empty.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.alloc(0)
    });
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByTestId('pdf-preview-control')).toHaveCount(0);

    await page.getByRole('button', { name: '← Back to tools' }).click();
  }
});

test('a malformed PDF keeps its filename but reports an unavailable thumbnail', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: /Open PDF text export tool/ }).click();

  await page.locator('#pdf-text-export-input').setInputFiles({
    name: 'malformed-preview.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7\\nThis is not a complete PDF document.')
  });

  const selectedFile = page.getByTestId('selected-pdf-file');
  await expect(selectedFile).toBeVisible();
  await expect(selectedFile.getByTestId('selected-pdf-file-name')).toHaveText(
    'malformed-preview.pdf'
  );
  await expect(selectedFile.getByText('No thumbnail')).toBeVisible({ timeout: 15_000 });
  await expect(selectedFile.getByRole('button', { name: /View PDF/ })).toBeVisible();
});

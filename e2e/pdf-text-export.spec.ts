import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function createTextPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const text of ['Text export preview first page', 'Text export preview second page']) {
    const page = document.addPage([612, 792]);
    page.drawText(text, { x: 48, y: 720, size: 18, font });
  }
  return Buffer.from(await document.save());
}

test('shows the selected PDF name, size, exact thumbnail and document preview before text export', async ({
  page
}) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: /Open PDF text export tool/ }).click();

  await page.locator('#pdf-text-export-input').setInputFiles({
    name: 'text-export-preview.pdf',
    mimeType: 'application/pdf',
    buffer: await createTextPdf()
  });

  const selectedFile = page.getByTestId('selected-pdf-file');
  await expect(selectedFile).toBeVisible();
  await expect(selectedFile.getByTestId('selected-pdf-file-name')).toHaveText(
    'text-export-preview.pdf'
  );
  await expect(selectedFile).toContainText(/KB|MB/);

  const thumbnail = selectedFile.locator('[data-testid="pdf-page-thumbnail"] img');
  await expect(thumbnail).toBeVisible({ timeout: 15_000 });
  await expect(thumbnail).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of text-export-preview.pdf'
  );
  await expect(thumbnail).toHaveAttribute('src', /^data:image\/png;base64,/);

  await selectedFile.getByRole('button', { name: /View PDF/ }).click();
  const viewer = page.locator('[aria-label="PDF viewer"]');
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('status')).toContainText('Page 1 of 2');
  await page.getByRole('button', { name: 'Close document' }).click();

  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(page.getByText('Text export preview first page')).toBeVisible();
  await expect(page.getByText('Text export preview second page')).toBeVisible();
});


test('rejects invalid input without showing a stale selected-file preview', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: /Open PDF text export tool/ }).click();

  await page.locator('#pdf-text-export-input').setInputFiles({
    name: 'not-a-pdf.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('This is not a PDF document.')
  });

  await expect(page.getByRole('alert')).toContainText('does not look like a valid PDF');
  await expect(page.getByTestId('selected-pdf-file')).toHaveCount(0);
});

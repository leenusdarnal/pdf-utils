import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { appUrl } from './helpers/app-url';

async function createStudioPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const page = document.addPage([612, 792]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  page.drawText('PDF Studio keeps the uploaded document available.', {
    x: 60,
    y: 720,
    size: 16,
    font
  });
  return Buffer.from(await document.save());
}

test(
  'opens PDF Studio after upload and keeps the selected PDF loaded across tools',
  async ({ page }) => {
      await page.goto(appUrl('/'));
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

    await page.locator('#file-input').setInputFiles({
      name: 'studio-sample.pdf',
      mimeType: 'application/pdf',
      buffer: await createStudioPdf()
    });

    await expect(page.getByTestId('pdf-studio')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'PDF Studio tools' })).toBeVisible();
    await expect(page.getByTestId('studio-tool-viewer')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();

    await page.getByTestId('studio-tool-split').click();
    const splitWorkspace = page.getByRole('region', { name: 'Split PDF workspace' });
    await expect(splitWorkspace).toBeVisible();
    await expect(splitWorkspace.getByText('studio-sample.pdf', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '← Back to tools' }).click();
    await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();
    await expect(page.getByTestId('pdf-studio')).toBeVisible();
  }
);

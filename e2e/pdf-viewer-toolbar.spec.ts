import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function createToolbarFixture(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const text of ['Toolbar first page', 'Toolbar second page']) {
    const page = document.addPage([612, 792]);
    page.drawText(text, { x: 72, y: 720, size: 18, font });
  }
  return document.save();
}

test('viewer toolbar keeps navigation, zoom, information, and close actions wired', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('#file-input').setInputFiles({
    name: 'toolbar-component-test.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await createToolbarFixture())
  });

  const viewer = page.locator('[aria-label="PDF viewer"]');
  await expect(viewer).toBeVisible({ timeout: 15_000 });
  const toolbar = viewer.locator(':scope > header');
  await expect(toolbar).toContainText('toolbar-component-test.pdf');
  await expect(toolbar).toContainText('2 pages');

  const pageNavigation = toolbar.getByLabel('Page navigation');
  await toolbar.getByRole('button', { name: 'Next page' }).click();
  await expect(pageNavigation).toContainText('2');
  await toolbar.getByRole('button', { name: 'Previous page' }).click();
  await expect(pageNavigation).toContainText('1');

  const zoomLabel = toolbar.locator('[aria-live="off"]');
  const initialZoom = Number((await zoomLabel.innerText()).replace('%', '').trim());
  await toolbar.getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(async () => Number((await zoomLabel.innerText()).replace('%', '').trim()))
    .toBeGreaterThan(initialZoom);

  await toolbar.getByRole('button', { name: 'Fit width' }).click();
  await expect(toolbar.getByRole('button', { name: 'Fit width' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  await toolbar.getByRole('button', { name: 'Switch to page tools' }).click();
  await expect(toolbar.getByRole('button', { name: 'Switch to continuous scroll' })).toBeVisible();
  await toolbar.getByRole('button', { name: 'Switch to continuous scroll' }).click();
  await expect(toolbar.getByRole('button', { name: 'Switch to page tools' })).toBeVisible();

  const infoButton = toolbar.getByRole('button', { name: 'Document info' });
  await infoButton.click();
  await expect(viewer.getByRole('region', { name: 'Document information' })).toBeVisible();
  await infoButton.click();

  await toolbar.getByRole('button', { name: 'Close document' }).click();
  await expect(viewer).toBeHidden();
  await expect(page.locator('#file-input')).toBeVisible();
});

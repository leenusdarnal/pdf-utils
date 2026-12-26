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

test('opens PDF Studio after upload and keeps the selected PDF loaded across tools', async ({
  page
}) => {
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
});

test('supports keyboard navigation and mobile tool access with the uploaded PDF @cross-browser', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(appUrl('/'));
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  await page.locator('#file-input').setInputFiles({
    name: 'studio-mobile-sample.pdf',
    mimeType: 'application/pdf',
    buffer: await createStudioPdf()
  });

  const studio = page.getByTestId('pdf-studio');
  const navigation = page.getByRole('navigation', { name: 'PDF Studio tools' });
  await expect(studio).toBeVisible();
  await expect(navigation).toBeVisible();

  const ocrTool = page.getByTestId('studio-tool-ocr');
  await ocrTool.focus();
  await page.keyboard.press('Enter');

  const ocrWorkspace = page.getByRole('region', { name: 'Searchable OCR workspace' });
  await expect(ocrWorkspace).toBeVisible();
  await expect(ocrWorkspace.getByText('studio-mobile-sample.pdf', { exact: true })).toBeVisible();

  const viewerTool = page.getByTestId('studio-tool-viewer');
  await viewerTool.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();
  await expect(studio).toBeVisible();
});

test('keeps the latest tool selected when an older lazy import resolves later', async ({
  page
}) => {
  await page.goto(appUrl('/'));
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  await page.locator('#file-input').setInputFiles({
    name: 'studio-race-sample.pdf',
    mimeType: 'application/pdf',
    buffer: await createStudioPdf()
  });
  await expect(page.getByTestId('pdf-studio')).toBeVisible();
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();

  let releaseImport: (() => void) | null = null;
  let signalImportStarted: (() => void) | null = null;
  const importStarted = new Promise<void>((resolve) => {
    signalImportStarted = resolve;
  });

  await page.route(/\\.js(?:\\?|$)/, async (route) => {
    if (!releaseImport) {
      await new Promise<void>((resolve) => {
        releaseImport = resolve;
        signalImportStarted?.();
      });
    }
    await route.continue();
  });

  await page.getByTestId('studio-tool-split').click();
  await importStarted;
  await page.getByTestId('studio-tool-viewer').click();
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();

  releaseImport?.();
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Split PDF workspace' })).toHaveCount(0);
  await expect(page.getByTestId('studio-tool-viewer')).toHaveAttribute('aria-pressed', 'true');
});

test('preserves the uploaded PDF across Advanced, Protect, and Unlock routes', async ({
  page
}) => {
  await page.goto(appUrl('/'));
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  await page.locator('#file-input').setInputFiles({
    name: 'studio-route-sample.pdf',
    mimeType: 'application/pdf',
    buffer: await createStudioPdf()
  });
  await expect(page.getByTestId('pdf-studio')).toBeVisible();

  const routes = [
    { tool: 'advanced', path: '/advanced', check: 'advanced' },
    { tool: 'protect', path: '/protect-pdf', check: 'selected' },
    { tool: 'unlock', path: '/unlock-pdf', check: 'selected' }
  ] as const;

  for (const route of routes) {
    await page.getByTestId('studio-tool-' + route.tool).click();
    await page.waitForURL((url) => url.pathname.endsWith(route.path));

    if (route.check === 'selected') {
      await expect(page.getByTestId('selected-pdf-file-name')).toHaveText(
        'studio-route-sample.pdf'
      );
    } else {
      await expect(page.getByText(/studio-route-sample\\.pdf/)).toBeVisible();
    }

    await page.getByRole('link', { name: '← Back to PDF Studio' }).click();
    await expect(page.getByTestId('pdf-studio')).toBeVisible();
    await expect(page.getByText('studio-route-sample.pdf', { exact: true })).toBeVisible();
  }
});

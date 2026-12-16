import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

function normalizedOcrTokens(value: string): string[] {
  return value.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
}

function editDistance(left: readonly string[], right: readonly string[]): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function measureOcrAccuracy(expectedText: string, actualText: string) {
  const expectedWords = normalizedOcrTokens(expectedText);
  const actualWords = normalizedOcrTokens(actualText);
  const expectedCharacters = expectedWords.join('');
  const actualCharacters = actualWords.join('');
  const wordErrorRate = editDistance(expectedWords, actualWords) / expectedWords.length;
  const characterErrorRate =
    editDistance([...expectedCharacters], [...actualCharacters]) / expectedCharacters.length;
  return {
    wordErrorRate,
    characterErrorRate,
    wordAccuracy: Math.max(0, 1 - wordErrorRate),
    characterAccuracy: Math.max(0, 1 - characterErrorRate),
    expectedWords: expectedWords.length,
    recognizedWords: actualWords.length
  };
}

async function createScannedPdf(page: Page): Promise<Buffer> {
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable in this browser.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#111111';
    context.font = 'bold 76px Arial';
    context.fillText('SEARCHABLE DOCUMENT', 80, 520);
    context.fillText('PAGE NUMBER 42', 80, 720);
    context.font = '42px Arial';
    context.fillText('OCR BROWSER REGRESSION FIXTURE', 80, 900);

    return canvas.toDataURL('image/png').split(',')[1];
  });

  const document = await PDFDocument.create();
  const image = await document.embedPng(Buffer.from(pngBase64, 'base64'));
  const pdfPage = document.addPage([612, 792]);
  pdfPage.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });

  return Buffer.from(await document.save());
}

test('opens the local searchable OCR workspace and explains its limits', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();

  await expect(page.getByRole('heading', { name: 'Searchable OCR' })).toBeVisible();
  await expect(page.getByText('English OCR only in this first version')).toBeVisible();
  await expect(page.getByText('Limit: 150 MB and 100 pages.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeDisabled();
});

test('runs the self-hosted English OCR engine and downloads a searchable PDF copy', async ({
  page
}) => {
  test.setTimeout(120_000);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();

  await page.locator('#ocr-file-input').setInputFiles({
    name: 'scanned-ocr-regression.pdf',
    mimeType: 'application/pdf',
    buffer: await createScannedPdf(page)
  });

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make searchable' }).click();

  await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible({
    timeout: 100_000
  });

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of scanned-ocr-regression-searchable.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', {
      name: 'View PDF — preview scanned-ocr-regression-searchable.pdf'
    })
  ).toBeVisible();

  await expect(page.getByText(/words added\./)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('scanned-ocr-regression-searchable.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+1/);

  const extractedText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extractedText.status, extractedText.stderr).toBe(0);
  const expectedText = 'SEARCHABLE DOCUMENT PAGE NUMBER 42 OCR BROWSER REGRESSION FIXTURE';
  const accuracy = measureOcrAccuracy(expectedText, extractedText.stdout);
  console.log('[synthetic-ocr-accuracy] ' + JSON.stringify(accuracy));
  expect(accuracy.wordAccuracy).toBeGreaterThanOrEqual(0.8);
  expect(accuracy.characterAccuracy).toBeGreaterThanOrEqual(0.9);
  const extractedWords = normalizedOcrTokens(extractedText.stdout);
  expect(extractedWords).toContain('SEARCHABLE');
  expect(extractedWords).toContain('DOCUMENT');
  expect(extractedWords).toContain('42');
});

test('creates a searchable copy from the external CC0 multi-page scan', async ({ page }) => {
  test.setTimeout(180_000);

  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const sourceBytes = Buffer.from(encoded.trim(), 'base64');
  const sourceDocument = await PDFDocument.load(sourceBytes);
  expect(sourceDocument.getPageCount()).toBe(3);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
  await page.locator('#ocr-file-input').setInputFiles({
    name: 'external-cc0-scanned.pdf',
    mimeType: 'application/pdf',
    buffer: sourceBytes
  });

  await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make searchable' }).click();
  await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible({
    timeout: 150_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('external-cc0-scanned-searchable.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+3/);

  const extractedText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extractedText.status, extractedText.stderr).toBe(0);
  expect(extractedText.stdout.trim().length).toBeGreaterThan(20);
});

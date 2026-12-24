import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

async function createTwoPagePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('ORIGINAL PAGE ONE', { x: 48, y: 720, size: 16, font });
  const secondPage = document.addPage([420, 300]);
  secondPage.drawText('ORIGINAL PAGE TWO', { x: 24, y: 260, size: 12, font });
  return Buffer.from(await document.save());
}

test('adds watermark and page numbers to selected pages and downloads a new PDF', async ({
  page
}) => {
  const network = monitorExternalRequests(page);
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open watermark and page numbers tool' }).click();

  await page.locator('#watermark-file-input').setInputFiles({
    name: 'watermark-regression.pdf',
    mimeType: 'application/pdf',
    buffer: await createTwoPagePdf()
  });
  await expect(page.getByLabel('Pages to update')).toHaveValue('1-2');
  await page.getByLabel('Pages to update').fill('1-2');
  await page.getByLabel('Watermark text').fill('CONFIDENTIAL');
  await page.getByRole('checkbox', { name: 'Add page numbers' }).check();
  await page
    .locator('label')
    .filter({ hasText: 'Number format' })
    .locator('select')
    .selectOption('page-of-total');
  await expect(page.getByText('Live preview')).toBeVisible();
  await page.getByRole('button', { name: 'Apply overlays' }).click();
  await expect(page.getByRole('heading', { name: 'Your updated PDF is ready' })).toBeVisible();

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of watermark-regression-watermarked.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', {
      name: 'View PDF — preview watermark-regression-watermarked.pdf'
    })
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('watermark-regression-watermarked.pdf');
  const path = await download.path();
  expect(path).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(path!));
  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getWidth()).toBe(612);
  expect(output.getPage(1).getWidth()).toBe(420);

  const info = spawnSync('pdfinfo', ['-box', path!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+2/);
  expect(info.stdout).toContain('612 x 792 pts');

  const secondPageInfo = spawnSync('pdfinfo', ['-f', '2', '-l', '2', '-box', path!], {
    encoding: 'utf8'
  });
  expect(secondPageInfo.status, secondPageInfo.stderr).toBe(0);
  expect(secondPageInfo.stdout).toContain('420 x 300 pts');

  const firstPagePopplerText = spawnSync('pdftotext', ['-f', '1', '-l', '1', path!, '-'], {
    encoding: 'utf8'
  });
  const secondPagePopplerText = spawnSync('pdftotext', ['-f', '2', '-l', '2', path!, '-'], {
    encoding: 'utf8'
  });
  expect(firstPagePopplerText.status, firstPagePopplerText.stderr).toBe(0);
  expect(secondPagePopplerText.status, secondPagePopplerText.stderr).toBe(0);
  expect(firstPagePopplerText.stdout).toContain('ORIGINAL PAGE ONE');
  expect(secondPagePopplerText.stdout).toContain('ORIGINAL PAGE TWO');
  // The watermark is rotated and rendered as transformed glyph runs. Poppler may
  // insert line/spacing separators between those runs, so compare normalized text.
  const firstPageNormalizedText = firstPagePopplerText.stdout
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const secondPageNormalizedText = secondPagePopplerText.stdout
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  expect(firstPageNormalizedText).toContain('CONFIDENTIAL');
  expect(firstPageNormalizedText).toContain('PAGE1OF2');
  expect(secondPageNormalizedText).toContain('CONFIDENTIAL');
  expect(secondPageNormalizedText).toContain('PAGE2OF2');

  const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-page-numbers-'));
  const renderPrefix = join(renderDirectory, 'watermark-numbered');
  try {
    const render = spawnSync('pdftoppm', ['-f', '1', '-l', '2', '-png', path!, renderPrefix], {
      encoding: 'utf8'
    });
    expect(render.status, render.stderr).toBe(0);
    for (const pageNumber of [1, 2]) {
      const renderedPng = await readFile(renderPrefix + '-' + pageNumber + '.png');
      expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(renderedPng.length).toBeGreaterThan(1_000);
    }
  } finally {
    await rm(renderDirectory, { recursive: true, force: true });
  }

  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const reopened = await loadingTask.promise;
  try {
    expect(reopened.numPages).toBe(2);
    const firstPage = await reopened.getPage(1);
    const secondPage = await reopened.getPage(2);
    expect(firstPage.getViewport({ scale: 1 }).width).toBe(612);
    expect(secondPage.getViewport({ scale: 1 }).width).toBe(420);
    const secondPageText = (await secondPage.getTextContent()).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    expect(secondPageText).toContain('CONFIDENTIAL');
    expect((await secondPage.getOperatorList()).fnArray.length).toBeGreaterThan(0);
  } finally {
    await loadingTask.destroy();
  }
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

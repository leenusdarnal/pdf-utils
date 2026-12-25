import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

async function createSentinelPdf(label: string): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const page = document.addPage([612, 792]);
  page.drawText(label, { x: 48, y: 720, size: 18, font });
  return Buffer.from(await document.save());
}

test('merges local PDFs in the requested order and verifies the exported document', async ({
  page
}) => {
  test.setTimeout(90_000);
  const network = monitorExternalRequests(page);

  const firstSource = await createSentinelPdf('FIRST SOURCE SENTINEL');
  const secondSource = await createSentinelPdf('SECOND SOURCE SENTINEL');
  const sourceSnapshots = [Buffer.from(firstSource), Buffer.from(secondSource)];

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open merge tool — Open tool' }).click();
  await expect(page.getByRole('heading', { name: 'Merge PDFs' })).toBeVisible();

  await page.locator('#merge-file-input').setInputFiles([
    { name: 'first.pdf', mimeType: 'application/pdf', buffer: firstSource },
    { name: 'second.pdf', mimeType: 'application/pdf', buffer: secondSource }
  ]);

  const mergeItems = page.locator('[data-merge-source]');
  await expect(mergeItems).toHaveCount(2);
  await expect(mergeItems.nth(0)).toHaveAttribute('data-merge-source', 'first.pdf');
  await expect(mergeItems.nth(1)).toHaveAttribute('data-merge-source', 'second.pdf');

  await page.getByRole('button', { name: 'Move second.pdf up' }).click();
  await expect(mergeItems.nth(0)).toHaveAttribute('data-merge-source', 'second.pdf');
  await expect(mergeItems.nth(1)).toHaveAttribute('data-merge-source', 'first.pdf');

  await page.getByRole('button', { name: 'Merge PDFs', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(
    'Merged 2 PDFs. Preview the result or download it.',
    { timeout: 60_000 }
  );

  const outputPreview = page.getByRole('region', { name: 'Merged PDF output' });
  await expect(outputPreview.getByRole('heading', { name: 'Merged PDF preview' })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    outputPreview.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('merged-document.pdf');

  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();
  const outputBytes = await readFile(outputPath!);
  const reopened = await PDFDocument.load(outputBytes);
  expect(reopened.getPageCount()).toBe(2);

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+2/);

  const extracted = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extracted.status, extracted.stderr).toBe(0);
  expect(extracted.stdout.indexOf('SECOND SOURCE SENTINEL')).toBeLessThan(
    extracted.stdout.indexOf('FIRST SOURCE SENTINEL')
  );
  expect(firstSource).toEqual(sourceSnapshots[0]);
  expect(secondSource).toEqual(sourceSnapshots[1]);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

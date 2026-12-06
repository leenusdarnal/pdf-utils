import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const fixturePath = fileURLToPath(
  new URL('../.cache/real-world-fixtures/arxiv-rational-cherednik-torus-knots.pdf', import.meta.url)
);

test('compresses the licensed real-world PDF and verifies raster output with Poppler', async ({
  page
}) => {
  test.setTimeout(180_000);

  const sourceText = spawnSync('pdftotext', [fixturePath, '-'], { encoding: 'utf8' });
  expect(sourceText.status, sourceText.stderr).toBe(0);
  expect(sourceText.stdout).toMatch(/Rational Cherednik/i);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open compress PDF tool' }).click();
  await page.locator('#compress-pdf-input').setInputFiles(fixturePath);
  await expect(
    page.getByText('arxiv-rational-cherednik-torus-knots.pdf', { exact: true })
  ).toBeVisible();
  await page.getByLabel('Compression preset').selectOption('screen');
  await page.getByRole('button', { name: 'Preview first page' }).click();
  await expect(page.locator('img[alt^="First page preview"]')).toBeVisible();
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Compression result' })).toBeVisible({
    timeout: 150_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download compressed copy' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('arxiv-rational-cherednik-torus-knots-compressed.pdf');
  const outputPath = await download.path();
  expect(
    outputPath,
    'Compressed real-world PDF must be available for external inspection'
  ).toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);
  expect(info.stdout).toMatch(/Page size:\s+612(?:\.0+)? x 792(?:\.0+)? pts/);

  // Compression is intentionally raster-based: the source text layer is not preserved.
  const extracted = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(extracted.status, extracted.stderr).toBe(0);
  expect(extracted.stdout.trim()).toBe('');

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-compressed-first-page');
  const rendered = spawnSync(
    'pdftoppm',
    ['-f', '1', '-l', '1', '-singlefile', '-png', outputPath!, renderPrefix],
    { encoding: 'utf8' }
  );
  expect(rendered.status, rendered.stderr).toBe(0);
  const png = await readFile(`${renderPrefix}.png`);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(png.length).toBeGreaterThan(1_000);
});

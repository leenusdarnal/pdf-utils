import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const fixtureUrl = new URL(
  '../.cache/real-world-fixtures/arxiv-rational-cherednik-torus-knots.pdf',
  import.meta.url
);
const fixturePath = fileURLToPath(fixtureUrl);

test('opens and independently inspects the pinned CC-BY-4.0 real-world PDF', async () => {
  const bytes = new Uint8Array(await readFile(fixturePath));
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(28);

  const task = pdfjs.getDocument({ data: bytes.slice() });
  const parsed = await task.promise;
  try {
    expect(parsed.numPages).toBe(28);
    const firstPage = await parsed.getPage(1);
    const text = await firstPage.getTextContent();
    expect(text.items.some((item) => 'str' in item && item.str.trim().length > 0)).toBe(true);
  } finally {
    await task.destroy();
  }

  const info = spawnSync('pdfinfo', [fixturePath], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);

  const extracted = spawnSync('pdftotext', [fixturePath, '-'], { encoding: 'utf8' });
  expect(extracted.status, extracted.stderr).toBe(0);
  expect(extracted.stdout).toMatch(/Rational Cherednik/i);

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-first-page');
  const rendered = spawnSync(
    'pdftoppm',
    ['-f', '1', '-l', '1', '-singlefile', '-png', fixturePath, renderPrefix],
    { encoding: 'utf8' }
  );
  expect(rendered.status, rendered.stderr).toBe(0);
  const png = await readFile(`${renderPrefix}.png`);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});

test('renders the pinned real-world PDF in the application viewer', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#file-input')).toHaveCount(1);
  await page.locator('#file-input').setInputFiles(fixturePath);

  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[role="status"]').last()).toContainText('Page 1 of 28', {
    timeout: 30_000
  });
  await expect(page.locator('[data-pdf-continuous-page="1"] .textLayer')).toContainText(
    'Rational Cherednik',
    { timeout: 30_000 }
  );
  await expect(page.locator('[data-pdf-continuous-page="1"] canvas')).toBeVisible();
});

test('splits the licensed real-world PDF and verifies each export with Poppler', async ({
  page
}) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open split tool — Open tool' }).click();
  await page.locator('#split-file-input').setInputFiles(fixturePath);

  await expect(page.getByLabel('Page range for output 1')).toHaveValue('1-28');
  await page.getByLabel('Page range for output 1').fill('1-2');
  await page.getByRole('button', { name: /Add output/ }).click();
  await page.getByLabel('Page range for output 2').fill('27-28');
  await page.getByRole('button', { name: 'Create output PDFs' }).click();

  const outputs = [
    { selector: '[data-split-output="1"]', expectedText: /Rational Cherednik/i },
    { selector: '[data-split-output="2"]', expectedText: null }
  ] as const;

  for (const [index, output] of outputs.entries()) {
    const card = page.locator(output.selector);
    await expect(card).toBeVisible();
    await expect(card).toContainText(`Part ${index + 1}`);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      card.getByRole('button', { name: /Download part/ }).click()
    ]);
    const path = await download.path();
    expect(path, 'Split output should be available for independent inspection').toBeTruthy();

    const info = spawnSync('pdfinfo', [path!], { encoding: 'utf8' });
    expect(info.status, info.stderr).toBe(0);
    expect(info.stdout).toMatch(/Pages:\\s+2/);
    expect(info.stdout).toMatch(/Page size:\\s+\\d+(?:\\.\\d+)? x \\d+(?:\\.\\d+)? pts/);

    const extracted = spawnSync('pdftotext', [path!, '-'], { encoding: 'utf8' });
    expect(extracted.status, extracted.stderr).toBe(0);
    expect(extracted.stdout.trim().length).toBeGreaterThan(0);
    if (output.expectedText) expect(extracted.stdout).toMatch(output.expectedText);

    const renderPrefix = join(tmpdir(), `pdf-utils-real-world-split-${index + 1}`);
    const rendered = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', path!, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(rendered.status, rendered.stderr).toBe(0);
    const png = await readFile(`${renderPrefix}.png`);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
});

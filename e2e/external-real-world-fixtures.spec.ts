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

test('confirms embedded fonts in the authentic real-world fixture with Poppler and MuPDF', () => {
  const poppler = spawnSync('pdffonts', [fixturePath], { encoding: 'utf8' });
  expect(poppler.status, poppler.stderr).toBe(0);
  expect(poppler.stdout).toMatch(/name\s+type\s+encoding\s+emb\s+sub\s+uni/i);
  const fontRows = poppler.stdout
    .split('\n')
    .filter((line) => /\b(?:yes|no)\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/.test(line));
  expect(fontRows.length).toBeGreaterThan(0);
  expect(
    fontRows.some((line) => /\s+yes\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/.test(line))
  ).toBe(true);

  const mupdf = spawnSync('mutool', ['show', fixturePath, 'pages/*/Resources/Font/*/BaseFont'], {
    encoding: 'utf8'
  });
  expect(mupdf.status, mupdf.stderr).toBe(0);
  expect(mupdf.stdout.trim().length).toBeGreaterThan(0);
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
    expect(info.stdout).toMatch(/Pages:\s+2/);
    expect(info.stdout).toMatch(/Page size:\s+\d+(?:\.\d+)? x \d+(?:\.\d+)? pts/);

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

test('reorders pages from the licensed real-world PDF and verifies the export with Poppler', async ({
  page
}) => {
  const sourceFirst = spawnSync('pdftotext', ['-f', '1', '-l', '1', fixturePath, '-'], {
    encoding: 'utf8'
  });
  const sourceSecond = spawnSync('pdftotext', ['-f', '2', '-l', '2', fixturePath, '-'], {
    encoding: 'utf8'
  });
  expect(sourceFirst.status, sourceFirst.stderr).toBe(0);
  expect(sourceSecond.status, sourceSecond.stderr).toBe(0);
  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
  expect(normalize(sourceFirst.stdout).length).toBeGreaterThan(0);
  expect(normalize(sourceSecond.stdout).length).toBeGreaterThan(0);

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('input[type="file"]').nth(1).setInputFiles(fixturePath);
  await expect(page.getByRole('heading', { name: 'Organize pages' })).toBeVisible({
    timeout: 30_000
  });
  await expect(page.getByRole('group', { name: 'Page 28' })).toBeVisible({
    timeout: 30_000
  });

  await page.getByRole('button', { name: 'Move page 1 down' }).click();
  await page.getByRole('button', { name: 'Create organized PDF', exact: true }).click();
  const outputPreview = page.getByRole('region', { name: 'Organized PDF output' });
  await expect(outputPreview).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    outputPreview.getByRole('button', { name: 'Download PDF', exact: true }).click()
  ]);
  const outputPath = await download.path();
  expect(outputPath, 'Organized real-world PDF should be available for Poppler').toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);

  const outputFirst = spawnSync('pdftotext', ['-f', '1', '-l', '1', outputPath!, '-'], {
    encoding: 'utf8'
  });
  const outputSecond = spawnSync('pdftotext', ['-f', '2', '-l', '2', outputPath!, '-'], {
    encoding: 'utf8'
  });
  expect(outputFirst.status, outputFirst.stderr).toBe(0);
  expect(outputSecond.status, outputSecond.stderr).toBe(0);
  expect(normalize(outputFirst.stdout)).toBe(normalize(sourceSecond.stdout));
  expect(normalize(outputSecond.stdout)).toBe(normalize(sourceFirst.stdout));

  const renderPrefix = join(tmpdir(), 'pdf-utils-real-world-organized-first-page');
  const rendered = spawnSync(
    'pdftoppm',
    ['-f', '1', '-l', '1', '-singlefile', '-png', outputPath!, renderPrefix],
    { encoding: 'utf8' }
  );
  expect(rendered.status, rendered.stderr).toBe(0);
  const png = await readFile(`${renderPrefix}.png`);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});

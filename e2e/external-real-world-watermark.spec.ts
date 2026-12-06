import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const fixturePath = fileURLToPath(
  new URL('../.cache/real-world-fixtures/arxiv-rational-cherednik-torus-knots.pdf', import.meta.url)
);

test('adds a watermark to selected pages of the licensed real-world PDF and verifies it with Poppler', async ({
  page
}) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open watermark and page numbers tool' }).click();
  await page.locator('#watermark-file-input').setInputFiles(fixturePath);

  await expect(page.getByLabel('Pages to update')).toHaveValue('1-28');
  await page.getByLabel('Pages to update').fill('1-2');
  await page.getByLabel('Watermark text').fill('PDF UTILS QA WATERMARK');
  await expect(page.getByText('Live preview')).toBeVisible();
  await page.getByRole('button', { name: 'Apply overlays' }).click();
  await expect(page.getByRole('heading', { name: 'Your updated PDF is ready' })).toBeVisible({
    timeout: 30_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('arxiv-rational-cherednik-torus-knots-watermarked.pdf');
  const outputPath = await download.path();
  expect(outputPath, 'Watermarked real-world PDF should be available for Poppler').toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+28/);
  expect(info.stdout).toMatch(/Page size:\s+612(?:\.0+)? x 792(?:\.0+)? pts/);

  const extractPage = (pageNumber: number) =>
    spawnSync('pdftotext', ['-f', String(pageNumber), '-l', String(pageNumber), outputPath!, '-'], {
      encoding: 'utf8'
    });
  const firstPage = extractPage(1);
  const secondPage = extractPage(2);
  const thirdPage = extractPage(3);
  for (const result of [firstPage, secondPage, thirdPage]) {
    expect(result.status, result.stderr).toBe(0);
  }
  expect(firstPage.stdout).toMatch(/Rational Cherednik/i);
  expect(secondPage.stdout.trim().length).toBeGreaterThan(0);
  expect(thirdPage.stdout.trim().length).toBeGreaterThan(0);

  // Watermark glyphs are exported as vector outlines, so text extraction cannot
  // identify them. Compare independent Poppler renders to prove that only the
  // selected pages changed visually and that the unselected page is untouched.
  const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-watermark-'));
  try {
    for (const pageNumber of [1, 2, 3]) {
      const sourcePrefix = join(renderDirectory, `source-page-${pageNumber}`);
      const outputPrefix = join(renderDirectory, `output-page-${pageNumber}`);
      const render = (pdfPath: string, prefix: string) =>
        spawnSync(
          'pdftoppm',
          [
            '-f',
            String(pageNumber),
            '-l',
            String(pageNumber),
            '-singlefile',
            '-png',
            pdfPath,
            prefix
          ],
          { encoding: 'utf8' }
        );
      const sourceRender = render(fixturePath, sourcePrefix);
      const outputRender = render(outputPath!, outputPrefix);
      expect(sourceRender.status, sourceRender.stderr).toBe(0);
      expect(outputRender.status, outputRender.stderr).toBe(0);

      const sourcePng = await readFile(`${sourcePrefix}.png`);
      const outputPng = await readFile(`${outputPrefix}.png`);
      for (const png of [sourcePng, outputPng]) {
        expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect(png.byteLength).toBeGreaterThan(1_000);
      }

      if (pageNumber <= 2) {
        expect(
          outputPng.equals(sourcePng),
          `Page ${pageNumber} should visibly contain the watermark`
        ).toBe(false);
      } else {
        expect(
          outputPng.equals(sourcePng),
          'Unselected page 3 should remain visually unchanged'
        ).toBe(true);
      }
    }
  } finally {
    await rm(renderDirectory, { recursive: true, force: true });
  }
});

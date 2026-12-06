import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const fixturePath = fileURLToPath(
  new URL('../.cache/real-world-fixtures/arxiv-rational-cherednik-torus-knots.pdf', import.meta.url)
);

function runPoppler(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  expect(result.status, `${command} ${args.join(' ')} failed: ${result.stderr}`).toBe(0);
  return result.stdout;
}

async function renderPage(pdfPath: string, pageNumber: number, prefix: string): Promise<Buffer> {
  runPoppler('pdftoppm', [
    '-f',
    String(pageNumber),
    '-l',
    String(pageNumber),
    '-singlefile',
    '-png',
    pdfPath,
    prefix
  ]);
  return readFile(`${prefix}.png`);
}

function pngDimensions(png: Buffer): { width: number; height: number } {
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(png.length).toBeGreaterThan(1_000);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

test('rotates one real-world page and preserves an unselected page in Poppler output', async ({
  page
}) => {
  test.setTimeout(180_000);

  const sourceInfo = runPoppler('pdfinfo', ['-f', '1', '-l', '2', '-box', fixturePath]);
  expect(sourceInfo).toMatch(/Pages:\s+28/);

  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-real-world-rotation-'));
  try {
    const sourcePageOne = await renderPage(fixturePath, 1, join(directory, 'source-page-one'));
    const sourcePageTwo = await renderPage(fixturePath, 2, join(directory, 'source-page-two'));

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.locator('input[type="file"]').nth(1).setInputFiles(fixturePath);
    await expect(page.getByRole('heading', { name: 'Organize pages' })).toBeVisible({
      timeout: 30_000
    });
    await expect(page.getByRole('group', { name: 'Page 28' })).toBeVisible({
      timeout: 30_000
    });

    await page.getByRole('button', { name: 'Rotate page 1 90 degrees clockwise' }).click();
    await page.getByRole('button', { name: 'Create organized PDF', exact: true }).click();

    const outputPreview = page.getByRole('region', { name: 'Organized PDF output' });
    await expect(outputPreview).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      outputPreview.getByRole('button', { name: 'Download PDF', exact: true }).click()
    ]);
    expect(download.suggestedFilename()).toBe('arxiv-rational-cherednik-torus-knots-organized.pdf');
    const outputPath = await download.path();
    expect(
      outputPath,
      'Rotated real-world PDF must be available for independent inspection'
    ).toBeTruthy();

    const info = runPoppler('pdfinfo', ['-f', '1', '-l', '2', '-box', outputPath!]);
    expect(info).toMatch(/Pages:\s+28/);
    expect(info).toMatch(/Page\s+1 rot:\s+90/);
    expect(info).toMatch(/Page\s+2 rot:\s+0/);

    const sourceFirstText = runPoppler('pdftotext', ['-f', '1', '-l', '1', fixturePath, '-']);
    const outputFirstText = runPoppler('pdftotext', ['-f', '1', '-l', '1', outputPath!, '-']);
    // Rotation can change Poppler's reading-order heuristic. Compare the complete token
    // multiset so missing or duplicated extracted text still fails without requiring layout order.
    const textTokens = (value: string) =>
      value.replace(/\s+/g, ' ').trim().toLowerCase().split(' ').sort();
    expect(textTokens(outputFirstText)).toEqual(textTokens(sourceFirstText));

    const outputPageOne = await renderPage(outputPath!, 1, join(directory, 'output-page-one'));
    const outputPageTwo = await renderPage(outputPath!, 2, join(directory, 'output-page-two'));
    const sourceOne = pngDimensions(sourcePageOne);
    const outputOne = pngDimensions(outputPageOne);
    expect(outputOne.width).toBe(sourceOne.height);
    expect(outputOne.height).toBe(sourceOne.width);
    expect(outputPageTwo).toEqual(sourcePageTwo);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('confirms the authentic real-world fixture uses embedded fonts', () => {
  const output = runPoppler('pdffonts', [fixturePath]);
  expect(output).toMatch(/name\s+type\s+encoding\s+emb\s+sub\s+uni/i);
  const rows = output
    .split('\n')
    .filter((line) => /\b(?:yes|no)\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/.test(line));
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.some((line) => /^.{0,120}?\byes\s+/.test(line))).toBe(true);
});

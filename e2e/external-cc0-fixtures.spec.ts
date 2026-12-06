import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';

async function decodeExternalPdf(name: string, directory: string): Promise<string> {
  const encoded = await readFile(
    new URL(`./fixtures/external-cc0/${name}.b64`, import.meta.url),
    'utf8'
  );
  const path = join(directory, `${name}.pdf`);
  await writeFile(path, Buffer.from(encoded.trim(), 'base64'));
  return path;
}

test('opens and independently validates external CC0 multi-page, form and scanned PDFs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-external-cc0-'));

  try {
    const [multiPagePath, formPath, scannedPath] = await Promise.all([
      decodeExternalPdf('sample-10-pages.pdf', directory),
      decodeExternalPdf('sample-form.pdf', directory),
      decodeExternalPdf('sample-scanned.pdf', directory)
    ]);

    const multiPageInfo = spawnSync('pdfinfo', [multiPagePath], { encoding: 'utf8' });
    expect(multiPageInfo.status, multiPageInfo.stderr).toBe(0);
    expect(multiPageInfo.stdout).toMatch(/Pages:\s+10/);

    const multiPageText = spawnSync('pdftotext', [multiPagePath, '-'], { encoding: 'utf8' });
    expect(multiPageText.status, multiPageText.stderr).toBe(0);
    expect(multiPageText.stdout).toMatch(/Page 1/i);
    expect(multiPageText.stdout).toMatch(/Page 10/i);

    const formBytes = await readFile(formPath);
    const formDocument = await PDFDocument.load(formBytes);
    expect(formDocument.getPageCount()).toBe(1);
    expect(formDocument.getForm().getFields().length).toBeGreaterThanOrEqual(4);

    const scannedInfo = spawnSync('pdfinfo', [scannedPath], { encoding: 'utf8' });
    expect(scannedInfo.status, scannedInfo.stderr).toBe(0);
    expect(scannedInfo.stdout).toMatch(/Pages:\s+3/);

    const scannedText = spawnSync('pdftotext', [scannedPath, '-'], { encoding: 'utf8' });
    expect(scannedText.status, scannedText.stderr).toBe(0);
    expect(scannedText.stdout.trim()).toBe('');

    const renderPrefix = join(directory, 'scanned-first-page');
    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', scannedPath, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const renderedPng = await readFile(`${renderPrefix}.png`);
    expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(renderedPng.length).toBeGreaterThan(1_000);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import {
  cropPdfPages,
  fillPdfForm,
  flattenPdfForms,
  resizePdfPages,
  updatePdfMetadata
} from '../src/lib/pdf/advanced-pdf';

async function createMixedGeometryPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('PHASE TEN PAGE ONE CONTENT', { x: 48, y: 720, size: 18, font });

  const nameField = document.getForm().createTextField('qa.contact');
  nameField.addToPage(firstPage, { x: 48, y: 660, width: 220, height: 28 });

  const secondPage = document.addPage([420, 300]);
  secondPage.setCropBox(20, 20, 380, 260);
  secondPage.setRotation(degrees(90));
  secondPage.drawText('PHASE TEN ROTATED PAGE TWO CONTENT', {
    x: 48,
    y: 240,
    size: 14,
    font
  });
  return document.save();
}

function run(command: string, args: string[]): string {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  expect(result.status, `${command} ${args.join(' ')} failed: ${result.stderr}`).toBe(0);
  return result.stdout;
}

async function writePdf(directory: string, name: string, bytes: Uint8Array): Promise<string> {
  const path = join(directory, name);
  await writeFile(path, bytes);
  return path;
}

test('reopens crop, resize, metadata and filled/flattened-form exports with independent PDF readers', async ({
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'Independent Poppler/MuPDF CLI verification runs once.');
  test.setTimeout(60_000);

  const popplerVersion = spawnSync('pdfinfo', ['-v'], { encoding: 'utf8' });
  expect(popplerVersion.status, popplerVersion.stderr).toBe(0);
  const mupdfVersion = spawnSync('mutool', ['-v'], { encoding: 'utf8' });
  expect(mupdfVersion.status, mupdfVersion.stderr).toBe(0);
  console.log(
    `[independent-pdf-readers] Poppler: ${(popplerVersion.stdout + popplerVersion.stderr).trim()}; MuPDF: ${(mupdfVersion.stdout + mupdfVersion.stderr).trim()}`
  );

  const source = await createMixedGeometryPdf();
  const original = source.slice();
  const cropped = await cropPdfPages(source, {
    top: 5,
    right: 5,
    bottom: 5,
    left: 5
  });
  const resized = await resizePdfPages(source, 'a4', 'match', 'contain');
  const metadata = await updatePdfMetadata(source, {
    title: 'Phase 10 independent metadata regression',
    author: 'PDF Utils QA',
    subject: 'External reader verification'
  });
  const filled = await fillPdfForm(source, { 'qa.contact': 'Ada Lovelace' });
  const flattened = await flattenPdfForms(filled);

  const filledDocument = await PDFDocument.load(filled);
  expect(filledDocument.getForm().getTextField('qa.contact').getText()).toBe('Ada Lovelace');
  const flattenedDocument = await PDFDocument.load(flattened);
  expect(flattenedDocument.getForm().getFields()).toHaveLength(0);

  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-phase-10-readers-'));
  try {
    const outputs = [
      ['cropped.pdf', cropped],
      ['resized.pdf', resized],
      ['metadata.pdf', metadata],
      ['filled-form.pdf', filled],
      ['flattened-form.pdf', flattened]
    ] as const;

    for (const [name, bytes] of outputs) {
      const path = await writePdf(directory, name, bytes);
      const info = run('pdfinfo', ['-f', '1', '-l', '2', '-box', path]);
      expect(info).toMatch(/Pages:\s+2/);
      expect(info).toMatch(/Page\s+2 rot:\s+90/);

      const text = run('pdftotext', [path, '-']);
      expect(text).toContain('PHASE TEN PAGE ONE CONTENT');
      expect(text).toContain('PHASE TEN ROTATED PAGE TWO CONTENT');

      const mupdfInfo = run('mutool', ['info', path]);
      expect(mupdfInfo.length).toBeGreaterThan(0);

      for (const pageNumber of [1, 2]) {
        const prefix = join(directory, `${name.replace('.pdf', '')}-page-${pageNumber}`);
        run('pdftoppm', [
          '-f',
          String(pageNumber),
          '-l',
          String(pageNumber),
          '-singlefile',
          '-png',
          path,
          prefix
        ]);
        const png = await readFile(`${prefix}.png`);
        expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect(png.length).toBeGreaterThan(1_000);
      }

      if (name === 'metadata.pdf') {
        expect(info).toContain('Phase 10 independent metadata regression');
        expect(info).toContain('PDF Utils QA');
      }
      if (name === 'filled-form.pdf' || name === 'flattened-form.pdf') {
        expect(text).toContain('Ada Lovelace');
      }
    }

    const cropInfo = run('pdfinfo', ['-f', '1', '-l', '1', '-box', join(directory, 'cropped.pdf')]);
    expect(cropInfo).toMatch(/CropBox:/);
    const resizeInfo = run('pdfinfo', [
      '-f',
      '1',
      '-l',
      '1',
      '-box',
      join(directory, 'resized.pdf')
    ]);
    expect(resizeInfo).toMatch(/MediaBox:/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  expect(source).toEqual(original);
});

import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { monitorExternalRequests } from './helpers/network-guard';
import { appUrl } from './helpers/app-url';
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts
} from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  createBrokenXrefEntryPdf,
  createBrokenXrefPointerPdf,
  createTruncatedPdf,
  createUnsupportedFilterPdf
} from './fixtures/pdf-regression-fixtures';

async function createRepairStructureFixture(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const pages = [
    document.addPage([612, 792]),
    document.addPage([612, 792]),
    document.addPage([612, 792])
  ];
  const font = await document.embedFont(StandardFonts.Helvetica);
  pages[0].drawText('REPAIR STRUCTURE OVERVIEW', { x: 48, y: 740, size: 16, font });
  pages[1].drawText('REPAIR STRUCTURE SECTION', { x: 48, y: 740, size: 16, font });
  pages[2].drawText('REPAIR STRUCTURE APPENDIX', { x: 48, y: 740, size: 16, font });

  const form = document.getForm();
  const name = form.createTextField('applicant.name');
  name.setText('Ada Lovelace');
  name.addToPage(pages[0], { x: 48, y: 680, width: 220, height: 26 });
  const confirmed = form.createCheckBox('applicant.confirmed');
  confirmed.check();
  confirmed.addToPage(pages[0], { x: 48, y: 640, width: 18, height: 18 });
  form.updateFieldAppearances(font);

  const context = document.context;
  const rootRef = context.register(PDFDict.withContext(context));
  const overviewRef = context.register(PDFDict.withContext(context));
  const sectionRef = context.register(PDFDict.withContext(context));
  const appendixRef = context.register(PDFDict.withContext(context));
  const root = context.lookup(rootRef, PDFDict);
  root.set(PDFName.of('Type'), PDFName.of('Outlines'));
  root.set(PDFName.of('Count'), PDFNumber.of(3));
  root.set(PDFName.of('First'), overviewRef);
  root.set(PDFName.of('Last'), appendixRef);

  const addItem = (
    ref: PDFRef,
    title: string,
    page: (typeof pages)[number],
    parent: PDFRef,
    previous?: PDFRef,
    next?: PDFRef
  ) => {
    const item = context.lookup(ref, PDFDict);
    item.set(PDFName.of('Title'), PDFHexString.fromText(title));
    item.set(PDFName.of('Parent'), parent);
    const destination = PDFArray.withContext(context);
    destination.push(page.ref);
    destination.push(PDFName.of('Fit'));
    item.set(PDFName.of('Dest'), destination);
    if (previous) item.set(PDFName.of('Prev'), previous);
    if (next) item.set(PDFName.of('Next'), next);
  };

  addItem(overviewRef, 'Overview', pages[0], rootRef, undefined, appendixRef);
  addItem(sectionRef, 'Section 1', pages[1], overviewRef);
  addItem(appendixRef, 'Appendix', pages[2], rootRef, overviewRef);
  const overview = context.lookup(overviewRef, PDFDict);
  overview.set(PDFName.of('First'), sectionRef);
  overview.set(PDFName.of('Last'), sectionRef);
  overview.set(PDFName.of('Count'), PDFNumber.of(1));
  document.catalog.set(PDFName.of('Outlines'), rootRef);
  document.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  return document.save();
}

async function assertMuPdfStructure(
  bytes: Uint8Array,
  section: 'form' | 'outline',
  expectedValues: string[]
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), `pdf-utils-repair-mupdf-${section}-`));
  const pdfPath = join(directory, 'repaired.pdf');
  try {
    await writeFile(pdfPath, bytes);
    const result = spawnSync('mutool', ['show', pdfPath, section], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    for (const expected of expectedValues) {
      expect(result.stdout).toContain(expected);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

interface PpmRaster {
  width: number;
  height: number;
  maxValue: number;
  pixels: Buffer;
}

/** Parse binary PPM (P6) headers and return only the decoded RGB pixel bytes. */
function parsePpmRaster(bytes: Buffer): PpmRaster {
  let offset = 0;
  const isWhitespace = (value: number) =>
    value === 0x09 ||
    value === 0x0a ||
    value === 0x0b ||
    value === 0x0c ||
    value === 0x0d ||
    value === 0x20;

  const skipHeaderWhitespace = () => {
    while (offset < bytes.length) {
      if (isWhitespace(bytes[offset])) {
        offset += 1;
        continue;
      }
      if (bytes[offset] === 0x23) {
        while (offset < bytes.length && bytes[offset] !== 0x0a) offset += 1;
        continue;
      }
      break;
    }
  };

  const readHeaderToken = (): string => {
    skipHeaderWhitespace();
    const start = offset;
    while (offset < bytes.length && !isWhitespace(bytes[offset]) && bytes[offset] !== 0x23) {
      offset += 1;
    }
    if (start === offset) throw new Error('Invalid PPM header: missing token.');
    return bytes.toString('ascii', start, offset);
  };

  if (readHeaderToken() !== 'P6') {
    throw new Error('Invalid PPM raster: expected binary P6 format.');
  }

  const parsePositiveInteger = (token: string, label: string): number => {
    if (!/^\d+$/u.test(token)) throw new Error('Invalid PPM header: invalid ' + label + '.');
    const value = Number(token);
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new Error('Invalid PPM header: invalid ' + label + '.');
    }
    return value;
  };

  const width = parsePositiveInteger(readHeaderToken(), 'width');
  const height = parsePositiveInteger(readHeaderToken(), 'height');
  const maxValue = parsePositiveInteger(readHeaderToken(), 'maximum colour value');
  if (maxValue > 255) {
    throw new Error('Unsupported PPM raster: expected 8-bit RGB channels.');
  }

  // The binary payload starts immediately after the single header separator.
  // CRLF is treated as one line ending; never skip arbitrary bytes here because
  // a pixel's first byte may itself look like ASCII whitespace or a comment.
  if (offset >= bytes.length || !isWhitespace(bytes[offset])) {
    throw new Error('Invalid PPM header: missing raster separator.');
  }
  if (bytes[offset] === 0x0d && bytes[offset + 1] === 0x0a) {
    offset += 2;
  } else {
    offset += 1;
  }

  const expectedPixelBytes = width * height * 3;
  if (!Number.isSafeInteger(expectedPixelBytes) || bytes.length - offset < expectedPixelBytes) {
    throw new Error('Invalid PPM raster: pixel data is truncated.');
  }

  return {
    width,
    height,
    maxValue,
    pixels: bytes.subarray(offset, offset + expectedPixelBytes)
  };
}

async function createRepairFixture(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('ORIGINAL PDF PAGE ONE', { x: 48, y: 720, size: 18, font });

  const secondPage = document.addPage([420, 300]);
  secondPage.setCropBox(20, 30, 360, 240);
  secondPage.setRotation(degrees(90));
  secondPage.drawText('ROTATED CROPPED REPAIR PAGE TWO', { x: 40, y: 240, size: 16, font });

  return Buffer.from(await document.save());
}

test('rebuilds and verifies a PDF without changing page content', async ({ page }) => {
  const network = monitorExternalRequests(page);
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();

  await expect(page.getByRole('heading', { name: 'Repair PDF' })).toBeVisible();
  const source = await createRepairFixture();
  const originalSource = Buffer.from(source);
  const original = await PDFDocument.load(source);
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'repair-regression.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 30000
  });

  const outputPreview = page.getByTestId('pdf-preview-control').last();
  await outputPreview.locator('[data-testid="pdf-page-thumbnail"]').scrollIntoViewIfNeeded();
  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of repair-regression-repaired.pdf',
    { timeout: 20_000 }
  );

  await expect(outputPreview.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/
  );
  await expect(
    outputPreview.getByRole('button', { name: 'View PDF — preview repair-regression-repaired.pdf' })
  ).toBeVisible();

  await expect(page.getByText('2', { exact: true })).toBeVisible();
  await expect(page.getByText('0.000%')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download repaired PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('repair-regression-repaired.pdf');
  const path = await download.path();
  expect(path).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(path!));

  const pdfInfo = spawnSync('pdfinfo', [path!], { encoding: 'utf8' });
  expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
  expect(pdfInfo.stdout).toMatch(/Pages:\s+2/);
  const externalPageSize = pdfInfo.stdout.match(/Page size:\s+([\d.]+)\s+x\s+([\d.]+) pts/);
  expect(externalPageSize).not.toBeNull();
  expect(Number(externalPageSize?.[1])).toBeCloseTo(612, 0);
  expect(Number(externalPageSize?.[2])).toBeCloseTo(792, 0);

  const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-poppler-'));
  const renderPrefix = join(renderDirectory, 'repaired-first-page');
  try {
    const render = spawnSync(
      'pdftoppm',
      ['-f', '1', '-l', '1', '-singlefile', '-png', path!, renderPrefix],
      { encoding: 'utf8' }
    );
    expect(render.status, render.stderr).toBe(0);
    const renderedPng = await readFile(`${renderPrefix}.png`);
    expect(renderedPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(renderedPng.length).toBeGreaterThan(1_000);
  } finally {
    await rm(renderDirectory, { recursive: true, force: true });
  }

  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getWidth()).toBe(612);
  expect(output.getPage(1).getMediaBox()).toMatchObject(original.getPage(1).getMediaBox());
  expect(output.getPage(1).getCropBox()).toMatchObject(original.getPage(1).getCropBox());
  expect(output.getPage(1).getRotation().angle).toBe(90);
  expect(source).toEqual(originalSource);
  expect(network.externalRequests()).toEqual([]);
  network.stop();

  const loadingTask = pdfjs.getDocument({ data: outputBytes.slice() });
  const repaired = await loadingTask.promise;
  try {
    const firstText = (await repaired.getPage(1).then((pdfPage) => pdfPage.getTextContent())).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    const secondText = (await repaired.getPage(2).then((pdfPage) => pdfPage.getTextContent())).items
      .flatMap((item) => ('str' in item ? [item.str] : []))
      .join(' ');
    expect(firstText).toContain('ORIGINAL PDF PAGE ONE');
    expect(secondText).toContain('ROTATED CROPPED REPAIR PAGE TWO');
  } finally {
    await loadingTask.destroy();
  }
});

test('repairs form fields and nested outlines verified by MuPDF', async ({ page }) => {
  test.setTimeout(150_000);
  const network = monitorExternalRequests(page);
  const source = Buffer.from(await createRepairStructureFixture());
  const originalSource = Buffer.from(source);

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'repair-form-outline-fixture.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 90_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download repaired PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('repair-form-outline-fixture-repaired.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(outputPath!));
  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(3);
  expect(output.getForm().getTextField('applicant.name').getText()).toBe('Ada Lovelace');
  expect(output.getForm().getCheckBox('applicant.confirmed').isChecked()).toBe(true);

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+3/);
  const text = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(text.status, text.stderr).toBe(0);
  expect(text.stdout).toContain('REPAIR STRUCTURE OVERVIEW');
  expect(text.stdout).toContain('REPAIR STRUCTURE SECTION');
  expect(text.stdout).toContain('REPAIR STRUCTURE APPENDIX');

  await assertMuPdfStructure(outputBytes, 'form', ['applicant.name', 'Ada Lovelace']);
  await assertMuPdfStructure(outputBytes, 'outline', ['Overview', 'Section 1', 'Appendix']);
  expect(source).toEqual(originalSource);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('refuses active PDF form actions without creating a repaired output', async ({ page }) => {
  const network = monitorExternalRequests(page);
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  const action = document.context.register(
    document.context.obj({
      S: PDFName.of('SubmitForm'),
      F: PDFString.of('https://example.com/submit')
    })
  );
  document.catalog.set(PDFName.of('OpenAction'), action);
  const source = Buffer.from(await document.save());
  const originalSource = Buffer.from(source);

  try {
    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'active-form-action.pdf',
      mimeType: 'application/pdf',
      buffer: source
    });
    await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
    await page.getByRole('button', { name: 'Repair & verify' }).click();

    await expect(page.getByRole('alert')).toContainText(
      'unsupported or unsafe active action (SubmitForm)',
      { timeout: 30_000 }
    );
    await expect(
      page.getByText('No repaired file was created. Your original PDF remains unchanged.')
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download repaired PDF' })).toHaveCount(0);
    expect(source).toEqual(originalSource);
    expect(network.externalRequests()).toEqual([]);
  } finally {
    network.stop();
  }
});

test('refuses malformed internal GoTo destinations in the Repair UI', async ({ page }) => {
  const network = monitorExternalRequests(page);
  const document = await PDFDocument.create();
  const sourcePage = document.addPage([612, 792]);
  const destination = PDFArray.withContext(document.context);
  destination.push(sourcePage.ref);
  destination.push(PDFString.of('Fit'));
  const action = document.context.register(
    document.context.obj({
      S: PDFName.of('GoTo'),
      D: destination
    })
  );
  document.catalog.set(PDFName.of('OpenAction'), action);
  const source = Buffer.from(await document.save());
  const originalSource = Buffer.from(source);

  try {
    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'malformed-goto-destination.pdf',
      mimeType: 'application/pdf',
      buffer: source
    });
    await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
    await page.getByRole('button', { name: 'Repair & verify' }).click();

    await expect(page.getByRole('alert')).toContainText(
      'GoTo (invalid or missing destination)',
      { timeout: 30_000 }
    );
    await expect(
      page.getByText('No repaired file was created. Your original PDF remains unchanged.')
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download repaired PDF' })).toHaveCount(0);
    expect(source).toEqual(originalSource);
    expect(network.externalRequests()).toEqual([]);
  } finally {
    network.stop();
  }
});

test('refuses to rewrite a digitally signed PDF', async ({ page }) => {
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();

  const unsigned = await createRepairFixture();
  const signedMarker = Buffer.from('\n% /ByteRange [0 120 500 80]\n', 'ascii');
  const signed = Buffer.concat([unsigned, signedMarker]);
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'signed-document.pdf',
    mimeType: 'application/pdf',
    buffer: signed
  });
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  await expect(page.getByRole('alert')).toContainText('signature byte-range marker');
  await expect(
    page.getByText('No repaired file was created. Your original PDF remains unchanged.')
  ).toBeVisible();
});

test('refuses a truncated PDF without creating an output', async ({ page }) => {
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();

  const source = createTruncatedPdf();
  const originalSource = Buffer.from(source);
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'truncated-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText('No repaired file was created. Your original PDF remains unchanged.')
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download repaired PDF' })).toHaveCount(0);
  expect(source).toEqual(originalSource);
});

test('refuses an unsupported page stream filter without creating an output', async ({ page }) => {
  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();

  const source = createUnsupportedFilterPdf();
  const originalSource = Buffer.from(source);
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'unsupported-filter-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  await expect(page.getByRole('alert')).toContainText('unsupported stream filter', {
    timeout: 30_000
  });
  await expect(
    page.getByText('No repaired file was created. Your original PDF remains unchanged.')
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download repaired PDF' })).toHaveCount(0);
  expect(source).toEqual(originalSource);
});

test('cancels a structural repair worker without creating an output', async ({ page }) => {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= 100; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText('Cancellable repair fixture page ' + pageNumber, {
      x: 48,
      y: 720,
      size: 14,
      font
    });
  }
  const source = Buffer.from(await document.save());

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'cancellable-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await page.getByRole('button', { name: 'Repair & verify' }).click();

  const cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancelButton).toBeVisible();
  await cancelButton.click();

  await expect(page.locator('[role="status"]').last()).toContainText(
    'Repair cancelled. Your original PDF remains unchanged.',
    { timeout: 15_000 }
  );
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
});

test('repairs the external CC0 image-only scan and preserves its page images', async ({ page }) => {
  test.setTimeout(180_000);

  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const source = Buffer.from(encoded.trim(), 'base64');
  const originalSource = Buffer.from(source);
  const sourceDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-phase-10-scan-source-'));
  const sourcePath = join(sourceDirectory, 'source.pdf');
  await writeFile(sourcePath, source);

  try {
    const sourceInfo = spawnSync('pdfinfo', [sourcePath], { encoding: 'utf8' });
    expect(sourceInfo.status, sourceInfo.stderr).toBe(0);
    expect(sourceInfo.stdout).toMatch(/Pages:\s+3/);
    const sourceText = spawnSync('pdftotext', [sourcePath, '-'], { encoding: 'utf8' });
    expect(sourceText.status, sourceText.stderr).toBe(0);
    expect(sourceText.stdout.trim()).toBe('');

    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'external-cc0-scanned.pdf',
      mimeType: 'application/pdf',
      buffer: source
    });
    await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
    await page.getByRole('button', { name: 'Repair & verify' }).click();
    await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
      timeout: 150_000
    });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download repaired PDF' }).click()
    ]);
    expect(download.suggestedFilename()).toBe('external-cc0-scanned-repaired.pdf');
    const outputPath = await download.path();
    expect(outputPath).toBeTruthy();

    const outputInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
    expect(outputInfo.status, outputInfo.stderr).toBe(0);
    expect(outputInfo.stdout).toMatch(/Pages:\s+3/);
    const outputText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
    expect(outputText.status, outputText.stderr).toBe(0);
    expect(outputText.stdout.trim()).toBe('');

    const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-phase-10-scan-repair-'));
    try {
      for (const pageNumber of [1, 2, 3]) {
        const sourcePrefix = join(renderDirectory, `source-page-${pageNumber}`);
        const outputPrefix = join(renderDirectory, `repaired-page-${pageNumber}`);
        for (const [pdfPath, prefix] of [
          [sourcePath, sourcePrefix],
          [outputPath!, outputPrefix]
        ]) {
          const render = spawnSync(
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
          expect(render.status, render.stderr).toBe(0);
        }

        const sourcePng = await readFile(`${sourcePrefix}.png`);
        const outputPng = await readFile(`${outputPrefix}.png`);
        expect(sourcePng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect(outputPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect(sourcePng.length).toBeGreaterThan(5_000);
        expect(outputPng.length).toBeGreaterThan(5_000);
        expect(
          sha256(outputPng),
          `Poppler raster changed on image-only scan page ${pageNumber}`
        ).toBe(sha256(sourcePng));
      }
    } finally {
      await rm(renderDirectory, { recursive: true, force: true });
    }

    expect(source).toEqual(originalSource);
  } finally {
    await rm(sourceDirectory, { recursive: true, force: true });
  }
});

test('refuses an unrecoverable externally generated CC0 damaged PDF without output', async ({
  page
}) => {
  const network = monitorExternalRequests(page);
  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-corrupted.pdf.b64', import.meta.url),
    'utf8'
  );
  const source = Buffer.from(encoded.trim(), 'base64');
  const originalSource = Buffer.from(source);
  expect(source).toHaveLength(7_062);
  expect(sha256(source)).toBe('ce46a4623725ac4497ded46604283789e193719e934656d00ff219725a21954a');

  const sourceDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-cc0-damaged-repair-'));
  const sourcePath = join(sourceDirectory, 'sample-corrupted.pdf');
  await writeFile(sourcePath, source);

  try {
    const sourceCheck = spawnSync('qpdf', ['--check', sourcePath], { encoding: 'utf8' });
    expect(sourceCheck.status, sourceCheck.stdout + sourceCheck.stderr).not.toBe(0);

    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'sample-corrupted.pdf',
      mimeType: 'application/pdf',
      buffer: source
    });
    await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
    await page.getByRole('button', { name: 'Repair & verify' }).click();

    await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText('No repaired file was created. Your original PDF remains unchanged.')
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download repaired PDF' })).toHaveCount(0);
    expect(source).toEqual(originalSource);
    expect(network.externalRequests()).toEqual([]);
  } finally {
    await rm(sourceDirectory, { recursive: true, force: true });
    network.stop();
  }
});

test('repairs a recoverable damaged cross-reference entry and preserves page content', async ({
  page
}) => {
  const network = monitorExternalRequests(page);
  test.setTimeout(90_000);

  const source = await createBrokenXrefEntryPdf();
  const originalSource = Buffer.from(source);
  const sourceText = spawnSync('pdftotext', ['-', '-'], {
    input: source,
    encoding: 'utf8'
  });
  // Poppler must recover the damaged xref entry, and the repair workflow must
  // still produce a fresh, independently readable output.
  expect(sourceText.status, sourceText.stderr).toBe(0);
  expect(sourceText.stdout).toContain('BROKEN XREF ENTRY RECOVERY FIXTURE');

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'broken-xref-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 60_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download repaired PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('broken-xref-repair-repaired.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+1/);
  const text = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(text.status, text.stderr).toBe(0);
  expect(text.stdout).toContain('BROKEN XREF ENTRY RECOVERY FIXTURE');

  const outputBytes = new Uint8Array(await readFile(outputPath!));
  const reopened = await PDFDocument.load(outputBytes);
  expect(reopened.getPageCount()).toBe(1);
  expect(source).toEqual(originalSource);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('repairs a recoverable incorrect startxref pointer', async ({ page }) => {
  const network = monitorExternalRequests(page);
  test.setTimeout(120_000);
  const source = await createBrokenXrefPointerPdf();
  const originalSource = Buffer.from(source);

  await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'broken-startxref-repair.pdf',
    mimeType: 'application/pdf',
    buffer: source
  });
  await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 60_000
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download repaired PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('broken-startxref-repair-repaired.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();

  const info = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(info.status, info.stderr).toBe(0);
  expect(info.stdout).toMatch(/Pages:\s+1/);
  const outputText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(outputText.status, outputText.stderr).toBe(0);
  expect(outputText.stdout).toContain('BROKEN XREF RECOVERY FIXTURE');

  const reopened = await PDFDocument.load(new Uint8Array(await readFile(outputPath!)));
  expect(reopened.getPageCount()).toBe(1);
  expect(source).toEqual(originalSource);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('repairs the pinned authentic 28-page CC-BY-4.0 PDF without changing its content', async ({
  page
}) => {
  test.setTimeout(300_000);

  const fixturePath = join(
    process.cwd(),
    '.cache',
    'real-world-fixtures',
    'arxiv-rational-cherednik-torus-knots.pdf'
  );
  const source = await readFile(fixturePath);
  const originalSource = Buffer.from(source);
  const sourceDocument = await PDFDocument.load(source);
  expect(sourceDocument.getPageCount()).toBe(28);

  const sourceDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-real-world-repair-'));
  const sourcePath = join(sourceDirectory, 'arxiv-rational-cherednik-torus-knots.pdf');
  await writeFile(sourcePath, source);

  try {
    const sourceInfo = spawnSync('pdfinfo', [sourcePath], { encoding: 'utf8' });
    expect(sourceInfo.status, sourceInfo.stderr).toBe(0);
    expect(sourceInfo.stdout).toMatch(/Pages:\s+28/);

    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await expect(page.getByRole('heading', { name: 'Repair PDF' })).toBeVisible();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'arxiv-rational-cherednik-torus-knots.pdf',
      mimeType: 'application/pdf',
      buffer: source
    });
    await expect(page.getByRole('button', { name: 'Repair & verify' })).toBeEnabled();
    await page.getByRole('button', { name: 'Repair & verify' }).click();

    await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
      timeout: 240_000
    });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download repaired PDF' }).click()
    ]);
    expect(download.suggestedFilename()).toBe('arxiv-rational-cherednik-torus-knots-repaired.pdf');
    const outputPath = await download.path();
    expect(outputPath).toBeTruthy();

    const outputBytes = new Uint8Array(await readFile(outputPath!));
    const outputDocument = await PDFDocument.load(outputBytes);
    expect(outputDocument.getPageCount()).toBe(28);

    const sourcePages = sourceDocument.getPages();
    const outputPages = outputDocument.getPages();
    expect(outputPages).toHaveLength(sourcePages.length);
    for (let index = 0; index < sourcePages.length; index += 1) {
      expect(outputPages[index].getMediaBox()).toMatchObject(sourcePages[index].getMediaBox());
      expect(outputPages[index].getCropBox()).toMatchObject(sourcePages[index].getCropBox());
      expect(outputPages[index].getRotation().angle).toBe(sourcePages[index].getRotation().angle);
    }

    const outputInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
    expect(outputInfo.status, outputInfo.stderr).toBe(0);
    expect(outputInfo.stdout).toMatch(/Pages:\s+28/);

    const sourceText = spawnSync('pdftotext', [sourcePath, '-'], { encoding: 'utf8' });
    const outputText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
    expect(sourceText.status, sourceText.stderr).toBe(0);
    expect(outputText.status, outputText.stderr).toBe(0);
    const normalizeExtractedText = (value: string) => value.replace(/\s+/gu, ' ').trim();
    expect(normalizeExtractedText(outputText.stdout)).toBe(
      normalizeExtractedText(sourceText.stdout)
    );
    expect(outputText.stdout).toMatch(/Rational Cherednik/i);

    const renderDirectory = await mkdtemp(join(tmpdir(), 'pdf-utils-real-world-repair-render-'));
    try {
      // Poppler independently renders the source and rebuilt PDFs. PPM is
      // uncompressed pixel data, so this compares pixels rather than PNG
      // container metadata or compression differences.
      for (const pageNumber of [1, 14, 28]) {
        const sourcePrefix = join(renderDirectory, `source-page-${pageNumber}`);
        const outputPrefix = join(renderDirectory, `repaired-page-${pageNumber}`);
        for (const [pdfPath, prefix] of [
          [sourcePath, sourcePrefix],
          [outputPath!, outputPrefix]
        ]) {
          const render = spawnSync(
            'pdftoppm',
            [
              '-f',
              String(pageNumber),
              '-l',
              String(pageNumber),
              '-singlefile',
              '-r',
              '72',
              pdfPath,
              prefix
            ],
            { encoding: 'utf8' }
          );
          expect(render.status, render.stderr).toBe(0);
        }

        const sourceRaster = parsePpmRaster(await readFile(`${sourcePrefix}.ppm`));
        const outputRaster = parsePpmRaster(await readFile(`${outputPrefix}.ppm`));
        expect(outputRaster.width).toBe(sourceRaster.width);
        expect(outputRaster.height).toBe(sourceRaster.height);
        expect(outputRaster.maxValue).toBe(sourceRaster.maxValue);
        expect(outputRaster.pixels.length).toBeGreaterThan(1_000);
        expect(
          sha256(outputRaster.pixels),
          `Independent Poppler pixel data changed on authentic PDF page ${pageNumber}`
        ).toBe(sha256(sourceRaster.pixels));
      }
    } finally {
      await rm(renderDirectory, { recursive: true, force: true });
    }

    expect(source).toEqual(originalSource);
  } finally {
    await rm(sourceDirectory, { recursive: true, force: true });
  }
});

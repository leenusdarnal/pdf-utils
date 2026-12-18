import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  StandardFonts
} from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

async function makePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  document.addPage([612, 792]);
  return document.save();
}

async function makePdfWithBookmarks(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const firstPage = document.addPage([612, 792]);
  const secondPage = document.addPage([612, 792]);
  const context = document.context;
  const rootRef = context.register(PDFDict.withContext(context));
  const firstRef = context.register(PDFDict.withContext(context));
  const secondRef = context.register(PDFDict.withContext(context));
  const root = context.lookup(rootRef, PDFDict);
  root.set(PDFName.of('Type'), PDFName.of('Outlines'));
  root.set(PDFName.of('Count'), PDFNumber.of(2));
  root.set(PDFName.of('First'), firstRef);
  root.set(PDFName.of('Last'), secondRef);

  const addItem = (
    ref: typeof firstRef,
    title: string,
    page: typeof firstPage,
    previous?: typeof firstRef,
    next?: typeof firstRef
  ) => {
    const item = context.lookup(ref, PDFDict);
    item.set(PDFName.of('Title'), PDFHexString.fromText(title));
    item.set(PDFName.of('Parent'), rootRef);
    const destination = PDFArray.withContext(context);
    destination.push(page.ref);
    destination.push(PDFName.of('Fit'));
    item.set(PDFName.of('Dest'), destination);
    if (previous) item.set(PDFName.of('Prev'), previous);
    if (next) item.set(PDFName.of('Next'), next);
  };

  addItem(firstRef, 'Overview', firstPage, undefined, secondRef);
  addItem(secondRef, 'Appendix', secondPage, firstRef);
  document.catalog.set(PDFName.of('Outlines'), rootRef);
  document.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  return document.save();
}

async function makePdfWithNestedBookmarks(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const firstPage = document.addPage([612, 792]);
  const secondPage = document.addPage([612, 792]);
  const thirdPage = document.addPage([612, 792]);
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
    ref: typeof overviewRef,
    title: string,
    page: typeof firstPage,
    parent: typeof rootRef,
    previous?: typeof overviewRef,
    next?: typeof overviewRef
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

  addItem(overviewRef, 'Overview', firstPage, rootRef, undefined, appendixRef);
  addItem(sectionRef, 'Section 1', secondPage, overviewRef);
  addItem(appendixRef, 'Appendix', thirdPage, rootRef, overviewRef);
  const overview = context.lookup(overviewRef, PDFDict);
  overview.set(PDFName.of('First'), sectionRef);
  overview.set(PDFName.of('Last'), sectionRef);
  overview.set(PDFName.of('Count'), PDFNumber.of(1));
  document.catalog.set(PDFName.of('Outlines'), rootRef);
  document.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  return document.save();
}

async function makeResizePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const first = document.addPage([612, 792]);
  first.drawText('UNCHANGED PAGE ONE', { x: 48, y: 720, size: 18, font });
  const second = document.addPage([420, 300]);
  second.setRotation(degrees(90));
  second.drawText('RESIZED ROTATED PAGE TWO', { x: 40, y: 250, size: 16, font });
  return document.save();
}

async function makeFormPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const page = document.addPage([612, 792]);
  const form = document.getForm();
  form.createTextField('applicant.name').addToPage(page, {
    x: 48,
    y: 700,
    width: 240,
    height: 28
  });
  form.createCheckBox('applicant.confirmed').addToPage(page, {
    x: 48,
    y: 650,
    width: 18,
    height: 18
  });
  const delivery = form.createDropdown('applicant.delivery');
  delivery.addOptions(['Standard', 'Express']);
  delivery.addToPage(page, { x: 48, y: 600, width: 150, height: 24 });
  const contact = form.createRadioGroup('applicant.contact');
  contact.addOptionToPage('Email', page, { x: 48, y: 550, width: 16, height: 16 });
  contact.addOptionToPage('Phone', page, { x: 88, y: 550, width: 16, height: 16 });
  return document.save();
}

async function downloadBytes(download: {
  path: () => Promise<string | null>;
}): Promise<Uint8Array> {
  const path = await download.path();
  expect(path).toBeTruthy();
  return new Uint8Array(await readFile(path!));
}

async function assertExternalFormRender(
  sourceBytes: Uint8Array,
  outputBytes: Uint8Array,
  expectedFlattenedText?: string
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'pdf-utils-form-poppler-'));
  const sourcePath = join(directory, 'source.pdf');
  const outputPath = join(directory, 'output.pdf');

  try {
    await Promise.all([writeFile(sourcePath, sourceBytes), writeFile(outputPath, outputBytes)]);

    for (const path of [sourcePath, outputPath]) {
      const info = spawnSync('pdfinfo', [path], { encoding: 'utf8' });
      expect(info.status, info.stderr).toBe(0);
      expect(info.stdout).toMatch(/Pages:\s+1/);
    }

    const render = (path: string, prefix: string) =>
      spawnSync('pdftoppm', ['-f', '1', '-l', '1', '-singlefile', '-png', path, prefix], {
        encoding: 'utf8'
      });
    const sourcePrefix = join(directory, 'source-page');
    const outputPrefix = join(directory, 'output-page');
    const sourceRender = render(sourcePath, sourcePrefix);
    const outputRender = render(outputPath, outputPrefix);
    expect(sourceRender.status, sourceRender.stderr).toBe(0);
    expect(outputRender.status, outputRender.stderr).toBe(0);

    const [sourcePng, outputPng] = await Promise.all([
      readFile(`${sourcePrefix}.png`),
      readFile(`${outputPrefix}.png`)
    ]);
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(sourcePng.subarray(0, 8)).toEqual(pngSignature);
    expect(outputPng.subarray(0, 8)).toEqual(pngSignature);
    expect(outputPng.length).toBeGreaterThan(1_000);
    expect(outputPng.equals(sourcePng)).toBe(false);

    if (expectedFlattenedText) {
      const extracted = spawnSync('pdftotext', [outputPath, '-'], { encoding: 'utf8' });
      expect(extracted.status, extracted.stderr).toBe(0);
      expect(extracted.stdout.replace(/\s+/g, ' ')).toContain(expectedFlattenedText);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function assertMuPdfStructure(
  bytes: Uint8Array,
  section: 'form' | 'outline',
  expectedValues: string[]
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), `pdf-utils-mupdf-${section}-`));
  const pdfPath = join(directory, 'output.pdf');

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

async function extractPageText(bytes: Uint8Array): Promise<string[]> {
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  const document = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const items = (await page.getTextContent()).items.flatMap((item) =>
        'str' in item ? [item.str] : []
      );
      pages.push(items.join(' '));
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

test('advanced workspace is reachable from the homepage', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Open tools in advanced PDF workspace' }).click();
  await expect(page).toHaveURL(/\/advanced$/);
  await expect(page.getByRole('heading', { name: 'Advanced PDF workspace' })).toBeVisible();
  await expect(page.getByLabel('Choose a tool')).toHaveValue('crop');
});

test('crop exports a separate PDF copy and reports its non-redaction boundary', async ({
  page
}) => {
  const sourceBytes = await makePdf();
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('#single-file').setInputFiles({
    name: 'fixture.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(sourceBytes)
  });
  await expect(page.getByRole('status').last()).toContainText('fixture.pdf · 2 pages loaded');
  await expect(page.getByRole('button', { name: 'Process PDF' })).toBeEnabled();
  await expect(page.getByText(/does not erase hidden content/)).toBeVisible();

  await page.getByLabel('Top (%)').fill('5');
  await page.getByRole('button', { name: 'Process PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to download' })).toBeVisible();
  await expect(page.getByRole('status').last()).toContainText('original file has not been changed');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('fixture-updated.pdf');
  const output = await PDFDocument.load(await downloadBytes(download));
  const source = await PDFDocument.load(sourceBytes);
  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getCropBox().height).toBeCloseTo(752.4, 1);
  expect(source.getPage(0).getCropBox().height).toBe(792);
});

test('previews crop output beside the original before export', async ({ page }) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('#single-file').setInputFiles({
    name: 'preview-regression.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makePdf())
  });
  await page.getByLabel('Top (%)').fill('5');
  await page.getByRole('button', { name: 'Preview changes' }).click();

  const preview = page.getByRole('region', { name: 'Before and after preview' });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute('data-preview-rendered', 'true');
  const before = page.locator('#preview-before');
  const after = page.locator('#preview-after');
  await expect
    .poll(() => before.evaluate((canvas: HTMLCanvasElement) => canvas.height))
    .toBeGreaterThan(0);
  await expect
    .poll(() => after.evaluate((canvas: HTMLCanvasElement) => canvas.height))
    .toBeGreaterThan(0);
  const beforeHeight = await before.evaluate((canvas: HTMLCanvasElement) => canvas.height);
  const afterHeight = await after.evaluate((canvas: HTMLCanvasElement) => canvas.height);
  expect(afterHeight).toBeLessThan(beforeHeight);
  await expect(page.getByText(/Preview only — original file remains unchanged/)).toBeVisible();
});

test('resize preserves rotated-page content and leaves unselected pages unchanged', async ({
  page
}) => {
  const sourceBytes = await makeResizePdf();
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('resize');
  await page.locator('#single-file').setInputFiles({
    name: 'resize-regression.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(sourceBytes)
  });
  await page.locator('#resize-pages').fill('2');
  await page.getByLabel('Page size').selectOption('a4');
  await page.getByLabel('Orientation').selectOption('portrait');
  await page.getByLabel('Content fitting').selectOption('contain');
  await page.getByRole('button', { name: 'Process PDF' }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('resize-regression-updated.pdf');
  const outputBytes = await downloadBytes(download);
  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(2);
  expect(output.getPage(0).getMediaBox().width).toBe(612);
  expect(output.getPage(0).getMediaBox().height).toBe(792);
  expect(output.getPage(1).getMediaBox().width).toBeCloseTo(841.89, 1);
  expect(output.getPage(1).getMediaBox().height).toBeCloseTo(595.28, 1);
  expect(output.getPage(1).getRotation().angle).toBe(90);

  const pageText = await extractPageText(outputBytes);
  expect(pageText[0]).toContain('UNCHANGED PAGE ONE');
  expect(pageText[1]).toContain('RESIZED ROTATED PAGE TWO');
});

test('fills form fields and only removes interactivity after explicit flattening', async ({
  page
}) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('forms');
  const sourceBytes = await makeFormPdf();
  await page.locator('#single-file').setInputFiles({
    name: 'form-regression.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(sourceBytes)
  });
  await expect(page.locator('[id="field-applicant.name"]')).toBeVisible();
  await page.locator('[id="field-applicant.name"]').fill('Ada Lovelace');
  await page.locator('[id="field-applicant.confirmed"]').check();
  await page.locator('[id="field-applicant.delivery"]').selectOption('Express');
  await page.locator('[id="field-applicant.contact"]').selectOption('Phone');

  await page.getByRole('button', { name: 'Process PDF' }).click();
  let [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  let outputBytes = await downloadBytes(download);
  let output = await PDFDocument.load(outputBytes);
  expect(output.getForm().getFields()).toHaveLength(4);
  expect(output.getForm().getTextField('applicant.name').getText()).toBe('Ada Lovelace');
  expect(output.getForm().getCheckBox('applicant.confirmed').isChecked()).toBe(true);
  expect(output.getForm().getDropdown('applicant.delivery').getSelected()).toEqual(['Express']);
  expect(output.getForm().getRadioGroup('applicant.contact').getSelected()).toBe('Phone');
  await assertExternalFormRender(sourceBytes, outputBytes);
  await assertMuPdfStructure(outputBytes, 'form', [
    'applicant.name',
    'Ada Lovelace',
    'applicant.delivery'
  ]);

  await page
    .locator('label')
    .filter({ hasText: 'Flatten form fields after filling' })
    .locator('input[type="checkbox"]')
    .check();
  await page.getByRole('button', { name: 'Process PDF' }).click();
  [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  outputBytes = await downloadBytes(download);
  output = await PDFDocument.load(outputBytes);
  expect(output.getForm().getFields()).toHaveLength(0);
  expect((await extractPageText(outputBytes))[0]).toContain('Ada Lovelace');
  await assertExternalFormRender(sourceBytes, outputBytes, 'Ada Lovelace');
});

test('updates metadata in a downloaded PDF copy', async ({ page }) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('metadata');
  await page.locator('#single-file').setInputFiles({
    name: 'metadata-regression.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makePdf())
  });
  await page.locator('#meta-title').fill('Verified metadata title');
  await page.locator('#meta-author').fill('PDF Utils QA');
  await page.locator('#meta-subject').fill('Export fidelity regression');
  await page.locator('#meta-keywords').fill('pdf, metadata, regression');
  await page.getByRole('button', { name: 'Process PDF' }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  const outputBytes = await downloadBytes(download);
  const output = await PDFDocument.load(outputBytes);
  const xmp = Buffer.from(outputBytes).toString('latin1');
  expect(xmp).toContain('Verified metadata title');
  expect(xmp).toContain('http://ns.adobe.com/pdf/1.3/');
  expect(output.getTitle()).toBe('Verified metadata title');
  expect(output.getAuthor()).toBe('PDF Utils QA');
  expect(output.getSubject()).toBe('Export fidelity regression');
  expect(output.getKeywords()).toBe('pdf metadata regression');
});

test('imports existing bookmarks and allows reordering before export', async ({ page }) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('bookmarks');
  await page.locator('#single-file').setInputFiles({
    name: 'existing-bookmarks.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makePdfWithBookmarks())
  });

  await expect(page.locator('#bookmark-title-0')).toHaveValue('Overview');
  await expect(page.locator('#bookmark-page-0')).toHaveValue('1');
  await expect(page.locator('#bookmark-title-1')).toHaveValue('Appendix');
  await expect(page.locator('#bookmark-page-1')).toHaveValue('2');
  await page.getByRole('button', { name: 'Move bookmark 2 up' }).click();
  await expect(page.locator('#bookmark-title-0')).toHaveValue('Appendix');
  await expect(page.locator('#bookmark-page-0')).toHaveValue('2');

  await page.getByRole('button', { name: 'Process PDF' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  const output = await PDFDocument.load(await downloadBytes(download));
  const outlines = output.catalog.lookup(PDFName.of('Outlines'), PDFDict);
  const first = outlines.lookup(PDFName.of('First'), PDFDict);
  expect(first.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Appendix');
  expect(first.lookup(PDFName.of('Dest'), PDFArray).get(0).toString()).toBe(
    output.getPage(1).ref.toString()
  );
  const second = first.lookup(PDFName.of('Next'), PDFDict);
  expect(second.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Overview');
  expect(second.lookup(PDFName.of('Dest'), PDFArray).get(0).toString()).toBe(
    output.getPage(0).ref.toString()
  );
});

test('imports and exports nested bookmark hierarchies with valid destinations', async ({
  page
}) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('bookmarks');
  await page.locator('#single-file').setInputFiles({
    name: 'nested-bookmarks.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makePdfWithNestedBookmarks())
  });

  await expect(page.locator('#bookmark-title-0')).toHaveValue('Overview');
  await expect(page.locator('#bookmark-title-1')).toHaveValue('Section 1');
  await expect(page.locator('#bookmark-title-2')).toHaveValue('Appendix');
  await expect(page.locator('#bookmark-parent-1')).toHaveValue(/imported-bookmark-0/);

  await page.getByRole('button', { name: 'Process PDF' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  const outputBytes = await downloadBytes(download);
  const output = await PDFDocument.load(outputBytes);
  await assertMuPdfStructure(outputBytes, 'outline', ['Overview', 'Section 1', 'Appendix']);
  const outlines = output.catalog.lookup(PDFName.of('Outlines'), PDFDict);
  const overview = outlines.lookup(PDFName.of('First'), PDFDict);
  expect(overview.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Overview');
  expect(overview.lookup(PDFName.of('Count'), PDFNumber).asNumber()).toBe(1);
  expect(overview.lookup(PDFName.of('Dest'), PDFArray).get(0).toString()).toBe(
    output.getPage(0).ref.toString()
  );
  const section = overview.lookup(PDFName.of('First'), PDFDict);
  expect(section.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Section 1');
  expect(section.get(PDFName.of('Parent'))?.toString()).toBe(
    outlines.get(PDFName.of('First'))?.toString()
  );
  expect(section.lookup(PDFName.of('Dest'), PDFArray).get(0).toString()).toBe(
    output.getPage(1).ref.toString()
  );
  const appendix = overview.lookup(PDFName.of('Next'), PDFDict);
  expect(appendix.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Appendix');
  expect(appendix.get(PDFName.of('Parent'))?.toString()).toBe(
    output.catalog.get(PDFName.of('Outlines'))?.toString()
  );
  expect(appendix.lookup(PDFName.of('Dest'), PDFArray).get(0).toString()).toBe(
    output.getPage(2).ref.toString()
  );
});

test('writes ordered bookmarks with valid page destinations', async ({ page }) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('bookmarks');
  await page.locator('#single-file').setInputFiles({
    name: 'bookmarks-regression.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await makePdf())
  });
  await page.getByRole('button', { name: 'Add top-level bookmark' }).click();
  await page.locator('#bookmark-title-0').fill('Overview');
  await page.getByRole('button', { name: 'Add top-level bookmark' }).click();
  await page.locator('#bookmark-title-1').fill('Appendix');
  await page.locator('#bookmark-page-1').fill('2');
  await page.getByRole('button', { name: 'Process PDF' }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  const output = await PDFDocument.load(await downloadBytes(download));
  const outlines = output.catalog.lookup(PDFName.of('Outlines'), PDFDict);
  expect(outlines.lookup(PDFName.of('Count'), PDFNumber).asNumber()).toBe(2);

  const first = outlines.lookup(PDFName.of('First'), PDFDict);
  expect(first.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Overview');
  const firstDestination = first.lookup(PDFName.of('Dest'), PDFArray);
  expect(firstDestination.get(0).toString()).toBe(output.getPage(0).ref.toString());

  const second = first.lookup(PDFName.of('Next'), PDFDict);
  expect(second.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Appendix');
  const secondDestination = second.lookup(PDFName.of('Dest'), PDFArray);
  expect(secondDestination.get(0).toString()).toBe(output.getPage(1).ref.toString());
});

test('batch workflow isolates a bad PDF and verifies the successful export', async ({ page }) => {
  const bytes = Buffer.from(await makePdf());
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  const modeSelect = page.getByLabel('Choose a tool');
  await modeSelect.selectOption('batch');
  await expect(modeSelect).toHaveValue('batch');
  await expect(page.locator('#batch-files')).toBeVisible();
  await page.locator('#batch-files').setInputFiles([
    { name: 'good.pdf', mimeType: 'application/pdf', buffer: bytes },
    { name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') }
  ]);
  await expect(page.getByText(/2 file\(s\) selected/)).toBeVisible();
  await expect(page.getByTestId('batch-selected-file-name')).toHaveText(['good.pdf', 'bad.pdf']);

  const selectedBatchFiles = page.getByRole('list', { name: 'Selected PDF files' });
  const validBatchFile = selectedBatchFiles.locator('li').nth(0);
  await expect(validBatchFile.locator('[data-testid="pdf-page-thumbnail"] img')).toBeVisible({
    timeout: 15_000
  });
  await expect(validBatchFile.locator('[data-testid="pdf-page-thumbnail"] img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of good.pdf'
  );
  await expect(validBatchFile.getByRole('button', { name: /View PDF/ })).toBeVisible();
  await page.getByLabel('Update metadata').check();
  await page.locator('#batch-meta-title').fill('Verified batch output');
  await page.getByRole('button', { name: 'Run batch workflow' }).click();

  await expect(page.getByRole('status').last()).toContainText('1 succeeded, 1 failed');
  await expect(page.getByText(/bad\.pdf: Choose a readable PDF/)).toBeVisible();

  const batchResults = page.locator('section[aria-labelledby="advanced-results-title"]');
  await expect(batchResults).toBeVisible();
  const batchOutputThumbnail = batchResults.locator('[data-testid="pdf-page-thumbnail"] img');
  await expect(batchOutputThumbnail).toBeVisible({ timeout: 15_000 });
  await expect(batchOutputThumbnail).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of good-processed.pdf'
  );
  await expect(batchResults.getByRole('button', { name: /View PDF/ })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('good-processed.pdf');
  const output = await PDFDocument.load(await downloadBytes(download));
  expect(output.getPageCount()).toBe(2);
  expect(output.getTitle()).toBe('Verified batch output');
});

test('clears a 40-file batch and revokes generated output URLs', async ({ page }) => {
  test.setTimeout(180_000);
  const bytes = Buffer.from(await makePdf());
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('batch');
  await page.locator('#batch-files').setInputFiles(
    Array.from({ length: 40 }, (_, index) => ({
      name: `cleanup-${String(index + 1).padStart(2, '0')}.pdf`,
      mimeType: 'application/pdf',
      buffer: bytes
    }))
  );
  await expect(\
    page.getByText('40 file(s) selected. Each output is processed independently.')\
  ).toBeVisible();
  await page.getByLabel('Update metadata').check();
  await page.locator('#batch-meta-title').fill('Batch cleanup regression');
  await page.getByRole('button', { name: 'Run batch workflow' }).click();

  await expect(page.getByRole('status').last()).toContainText('40 succeeded, 0 failed', {
    timeout: 120_000
  });
  const results = page.locator('section[aria-labelledby="advanced-results-title"]');
  await expect(results.locator('a[download]')).toHaveCount(40);
  const outputUrl = await results.locator('a[download]').first().getAttribute('href');
  expect(outputUrl).toMatch(/^blob:/);

  await page.getByTestId('clear-batch-files').click();
  await expect(\
    page.getByText('0 file(s) selected. Each output is processed independently.')\
  ).toBeVisible();
  await expect(page.getByTestId('batch-selected-file-name')).toHaveCount(0);
  await expect(page.locator('#batch-files')).toHaveValue('');
  await expect(results).toHaveCount(0);
  await expect(page.getByTestId('clear-batch-files')).toHaveCount(0);
  await expect(page.getByRole('status').last()).toContainText(
    'Batch files and generated outputs cleared from this page.'
  );
  await expect
    .poll(async () =>
      page.evaluate(async (url) => {
        try {
          await fetch(url);
          return true;
        } catch {
          return false;
        }
      }, outputUrl!)
    )
    .toBe(false);
});

test('batch workflow preset can be explicitly cleared from this browser', async ({ page }) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('batch');
  await page.locator('#batch-meta-title').fill('Private workflow metadata');
  await page.getByRole('button', { name: 'Save workflow preset' }).click();

  await expect(page.getByRole('status').last()).toContainText(
    'Workflow settings saved on this device'
  );
  await expect(page.getByRole('button', { name: 'Load saved preset' })).toBeVisible();

  await page.getByRole('button', { name: 'Clear saved preset' }).click();
  await expect(page.getByRole('status').last()).toContainText(
    'Saved workflow preset removed from this browser'
  );
  await expect(page.getByRole('button', { name: 'Load saved preset' })).toHaveCount(0);

  await page.reload();
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByLabel('Choose a tool').selectOption('batch');
  await expect(page.getByRole('button', { name: 'Load saved preset' })).toHaveCount(0);
});

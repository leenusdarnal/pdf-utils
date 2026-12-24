import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createPdfToolkit, type PdfToolkit } from 'pdfstudio';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createPasswordProtectedPdf } from './fixtures/pdf-regression-fixtures';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

let pdf: PdfToolkit;

test.beforeAll(async () => {
  pdf = await createPdfToolkit();
});

async function makePdfWithDocumentFeatures(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  document.setTitle('Password removal structure regression');
  document.setAuthor('PDF Utils test');
  const page = document.addPage([612, 792]);
  page.drawText('UNLOCKED TEXT REMAINS SELECTABLE', {
    x: 48,
    y: 720,
    size: 18,
    font
  });

  const field = document.getForm().createTextField('application.reference');
  field.setText('REF-2026-11');
  field.addToPage(page, { x: 48, y: 660, width: 240, height: 28 });

  return document.save();
}

async function downloadBytes(download: {
  path: () => Promise<string | null>;
}): Promise<Uint8Array> {
  const path = await download.path();
  expect(path).toBeTruthy();
  return new Uint8Array(await readFile(path!));
}

async function extractFirstPageText(bytes: Uint8Array): Promise<string> {
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(1);
    const content = await page.getTextContent();
    return content.items.flatMap((item) => ('str' in item ? [item.str] : [])).join(' ');
  } finally {
    await loadingTask.destroy();
  }
}

async function selectFile(page: import('@playwright/test').Page, bytes: Uint8Array, name: string) {
  await page.goto(appUrl('/unlock-pdf'));
  await expect(page.getByRole('heading', { name: 'Unlock PDF' })).toBeVisible();
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('#unlock-file').setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from(bytes)
  });
  await expect(page.getByTestId('selected-pdf-file-name')).toHaveText(name);
  const unlockForm = page.getByRole('form', { name: 'Unlock PDF' });
  await expect(unlockForm).toBeVisible();
  await expect(unlockForm.getByLabel('PDF password')).toHaveAttribute(
    'autocomplete',
    'current-password'
  );
  await expect(unlockForm.getByRole('button', { name: 'Unlock PDF' })).toBeEnabled();
}

test('removes AES-256 without flattening text or forms', async ({ page }) => {
  const network = monitorExternalRequests(page);
  const source = await makePdfWithDocumentFeatures();
  const protectedPdf = await pdf.lock(source, {
    userPassword: 'reader-secret',
    ownerPassword: 'reader-secret'
  });
  expect(await pdf.isEncrypted(protectedPdf)).toBe(true);

  await selectFile(page, protectedPdf, 'structure-preservation.pdf');
  await page.getByLabel('PDF password').fill('reader-secret');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Selectable content and document structure',
    {
      timeout: 30_000
    }
  );

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download unlocked PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('structure-preservation-unlocked.pdf');
  const outputPath = await download.path();
  expect(outputPath).toBeTruthy();
  const outputBytes = new Uint8Array(await readFile(outputPath!));
  expect(await pdf.isEncrypted(outputBytes)).toBe(false);

  const externalInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
  expect(externalInfo.status, externalInfo.stderr).toBe(0);
  expect(externalInfo.stdout).toMatch(/Pages:\s+1/);
  expect(externalInfo.stdout).toMatch(/Encrypted:\s+no/i);

  const externalText = spawnSync('pdftotext', [outputPath!, '-'], { encoding: 'utf8' });
  expect(externalText.status, externalText.stderr).toBe(0);
  expect(externalText.stdout).toContain('UNLOCKED TEXT REMAINS SELECTABLE');

  const output = await PDFDocument.load(outputBytes);
  expect(output.getPageCount()).toBe(1);
  expect(output.getTitle()).toBe('Password removal structure regression');
  expect(output.getForm().getTextField('application.reference').getText()).toBe('REF-2026-11');
  expect(await extractFirstPageText(outputBytes)).toContain('UNLOCKED TEXT REMAINS SELECTABLE');
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('removes legacy 40-bit RC4 encryption', async ({ page }) => {
  const protectedPdf = createPasswordProtectedPdf();
  await selectFile(page, new Uint8Array(protectedPdf), 'legacy-encrypted.pdf');
  await page.getByLabel('PDF password').fill('user-secret');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('status')).toContainText(
    'PDF unlocked. Selectable content and document structure are preserved.',
    {
      timeout: 30_000
    }
  );

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download unlocked PDF' }).click()
  ]);
  const outputBytes = await downloadBytes(download);
  expect(await pdf.isEncrypted(outputBytes)).toBe(false);
  expect(await extractFirstPageText(outputBytes)).toContain('PASSWORD PROTECTED PDF FIXTURE');
});

test('unlocks with a distinct owner password', async ({ page }) => {
  const source = await makePdfWithDocumentFeatures();
  const protectedPdf = await pdf.lock(source, {
    userPassword: 'reader-secret',
    ownerPassword: 'owner-secret'
  });

  await selectFile(page, protectedPdf, 'owner-password.pdf');
  await page.getByLabel('PDF password').fill('owner-secret');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('status')).toContainText(
    'PDF unlocked. Selectable content and document structure are preserved.',
    {
      timeout: 30_000
    }
  );

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download unlocked PDF' }).click()
  ]);
  expect(await pdf.isEncrypted(await downloadBytes(download))).toBe(false);
});

test('rejects a wrong password without an output file', async ({ page }) => {
  const source = await makePdfWithDocumentFeatures();
  const protectedPdf = await pdf.lock(source, { userPassword: 'correct-secret' });

  await selectFile(page, protectedPdf, 'wrong-password.pdf');
  await page.getByLabel('PDF password').fill('incorrect-secret');
  await page.getByLabel('PDF password').press('Enter');

  await expect(page.getByRole('alert')).toContainText('Wrong password or insufficient permission', {
    timeout: 30_000
  });
  await expect(page.getByRole('button', { name: 'Download unlocked PDF' })).toHaveCount(0);
});

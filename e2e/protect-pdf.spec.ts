import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createPdfToolkit, type PdfToolkit } from 'pdfstudio';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { appUrl } from './helpers/app-url';
import { monitorExternalRequests } from './helpers/network-guard';

let toolkit: PdfToolkit;

test.beforeAll(async () => {
  toolkit = await createPdfToolkit();
});

async function createSourcePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle('Protected PDF fidelity regression');
  const page = document.addPage([612, 792]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  page.drawText('PASSWORD PROTECTED TEXT REMAINS SELECTABLE', {
    x: 48,
    y: 720,
    size: 16,
    font
  });
  return document.save();
}

async function readDownloadedBytes(download: {
  path: () => Promise<string | null>;
}): Promise<Uint8Array> {
  const path = await download.path();
  expect(path).toBeTruthy();
  return new Uint8Array(await readFile(path!));
}

async function extractText(bytes: Uint8Array): Promise<string> {
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const document = await task.promise;
  try {
    const page = await document.getPage(1);
    const content = await page.getTextContent();
    return content.items.flatMap((item) => ('str' in item ? [item.str] : [])).join(' ');
  } finally {
    await task.destroy();
  }
}

async function selectFile(page: import('@playwright/test').Page, bytes: Uint8Array) {
  await page.goto(appUrl('/protect-pdf'));
  await expect(page.getByRole('heading', { name: 'Protect PDF' })).toBeVisible();
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.locator('#protect-file').setInputFiles({
    name: 'fidelity-check.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(bytes)
  });
  await expect(page.getByTestId('selected-pdf-file-name')).toHaveText('fidelity-check.pdf');
}

test('creates and verifies AES-256 output while preserving selectable text', async ({ page }) => {
  const network = monitorExternalRequests(page);
  const original = await createSourcePdf();
  const originalSnapshot = original.slice();

  await selectFile(page, original);
  await page.getByLabel('Open password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm open password').fill('reader-secret-2026');
  await page.getByLabel('Owner password', { exact: true }).fill('owner-secret-2026');
  await page.getByLabel('Confirm owner password').fill('owner-secret-2026');
  await page.getByLabel('Printing').selectOption('none');
  await page.getByLabel('Document changes').selectOption('none');
  await page.getByLabel('Allow copying text and images').uncheck();

  await page.getByRole('button', { name: 'Protect PDF' }).click();
  await expect(page.getByRole('status')).toContainText('AES-256', { timeout: 30_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download protected PDF' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('fidelity-check-protected.pdf');

  const encryptedPath = await download.path();
  expect(encryptedPath).toBeTruthy();
  const encrypted = new Uint8Array(await readFile(encryptedPath!));
  expect(await toolkit.isEncrypted(encrypted)).toBe(true);

  const externalInfo = spawnSync('pdfinfo', ['-upw', 'reader-secret-2026', encryptedPath!], {
    encoding: 'utf8'
  });
  expect(externalInfo.status, externalInfo.stderr).toBe(0);
  expect(externalInfo.stdout).toMatch(/Pages:\s+1/);
  expect(externalInfo.stdout).toMatch(/Encrypted:\s+yes/i);
  expect(externalInfo.stdout).toMatch(/print:no/i);
  expect(externalInfo.stdout).toMatch(/copy:no/i);
  expect(externalInfo.stdout).toMatch(/change:no/i);

  const externalText = spawnSync('pdftotext', ['-upw', 'reader-secret-2026', encryptedPath!, '-'], {
    encoding: 'utf8'
  });
  expect(externalText.status, externalText.stderr).toBe(0);
  expect(externalText.stdout).toContain('PASSWORD PROTECTED TEXT REMAINS SELECTABLE');

  const info = await toolkit.getInfo(encrypted, { password: 'reader-secret-2026' });
  expect(info.encrypted).toBe(true);
  expect(info.encryption?.bits).toBe(256);
  expect(info.encryption?.method).toBe('AESv3');
  expect(info.encryption?.userPasswordMatched).toBe(true);
  expect(info.encryption?.ownerPasswordMatched).toBe(false);
  expect(info.encryption?.permissions.print).toBe(false);
  expect(info.encryption?.permissions.modify).toBe(false);
  expect(info.encryption?.permissions.extract).toBe(false);

  const openedWithUserPassword = await toolkit.removePassword(encrypted, {
    password: 'reader-secret-2026'
  });
  expect(await toolkit.isEncrypted(openedWithUserPassword)).toBe(false);
  expect(await extractText(openedWithUserPassword)).toContain(
    'PASSWORD PROTECTED TEXT REMAINS SELECTABLE'
  );

  const openedWithOwnerPassword = await toolkit.removePassword(encrypted, {
    password: 'owner-secret-2026'
  });
  expect(await toolkit.isEncrypted(openedWithOwnerPassword)).toBe(false);
  const ownerOpenedDocument = await PDFDocument.load(openedWithOwnerPassword);
  expect(ownerOpenedDocument.getPageCount()).toBe(1);
  expect(await extractText(openedWithOwnerPassword)).toContain(
    'PASSWORD PROTECTED TEXT REMAINS SELECTABLE'
  );

  expect(original).toEqual(originalSnapshot);
  expect(network.externalRequests()).toEqual([]);
  network.stop();
});

test('uses the open password as the owner password when no separate owner password is supplied', async ({
  page
}) => {
  const original = await createSourcePdf();
  await selectFile(page, original);
  await page.getByLabel('Open password', { exact: true }).fill('single-password-2026');
  await page.getByLabel('Confirm open password').fill('single-password-2026');
  await page.getByRole('button', { name: 'Protect PDF' }).click();
  await expect(page.getByRole('status')).toContainText('AES-256', { timeout: 30_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download protected PDF' }).click()
  ]);
  const encrypted = await readDownloadedBytes(download);
  expect(await toolkit.isEncrypted(encrypted)).toBe(true);
  await expect(
    toolkit.removePassword(encrypted, { password: 'single-password-2026' })
  ).resolves.toBeInstanceOf(Uint8Array);
});

test('does not offer unverifiable low-resolution printing and supports full printing', async ({
  page
}) => {
  const source = await createSourcePdf();
  await selectFile(page, source);
  const printing = page.getByLabel('Printing');
  await expect(printing.locator('option[value="low"]')).toHaveCount(0);
  await page.getByLabel('Open password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm open password').fill('reader-secret-2026');
  await page.getByLabel('Owner password', { exact: true }).fill('owner-secret-2026');
  await page.getByLabel('Confirm owner password').fill('owner-secret-2026');
  await printing.selectOption('full');
  await page.getByRole('button', { name: 'Protect PDF' }).click();
  await expect(page.getByRole('status')).toContainText('AES-256', { timeout: 30_000 });
});

test('requires a distinct owner password when usage restrictions are selected', async ({
  page
}) => {
  await selectFile(page, await createSourcePdf());
  await page.getByLabel('Open password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm open password').fill('reader-secret-2026');
  await page.getByLabel('Printing').selectOption('none');
  await page.getByRole('button', { name: 'Protect PDF' }).click();

  await expect(page.getByRole('alert')).toContainText('different owner password');
  await expect(page.getByRole('button', { name: 'Download protected PDF' })).toHaveCount(0);
});

test('rejects an owner password that matches the open password when restrictions are selected', async ({
  page
}) => {
  await selectFile(page, await createSourcePdf());
  await page.getByLabel('Open password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm open password').fill('reader-secret-2026');
  await page.getByLabel('Owner password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm owner password').fill('reader-secret-2026');
  await page.getByLabel('Printing').selectOption('none');
  await page.getByRole('button', { name: 'Protect PDF' }).click();

  await expect(page.getByRole('alert')).toContainText('different owner password');
  await expect(page.getByRole('button', { name: 'Download protected PDF' })).toHaveCount(0);
});

test('rejects mismatched passwords and never exposes a download', async ({ page }) => {
  await selectFile(page, await createSourcePdf());
  await page.getByLabel('Open password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm open password').fill('different-secret-2026');
  await page.getByRole('button', { name: 'Protect PDF' }).click();

  await expect(page.getByRole('alert')).toContainText('do not match');
  await expect(page.getByRole('button', { name: 'Download protected PDF' })).toHaveCount(0);
});

test('clears password inputs after a failed encryption attempt', async ({ page }) => {
  const source = await createSourcePdf();
  const alreadyEncrypted = await toolkit.lock(source, { userPassword: 'existing-secret-2026' });
  await selectFile(page, alreadyEncrypted);

  await page.getByLabel('Open password', { exact: true }).fill('reader-secret-2026');
  await page.getByLabel('Confirm open password').fill('reader-secret-2026');
  await page.getByLabel('Owner password', { exact: true }).fill('owner-secret-2026');
  await page.getByLabel('Confirm owner password').fill('owner-secret-2026');
  await page.getByRole('button', { name: 'Protect PDF' }).click();

  await expect(page.getByRole('alert')).toContainText('already password-protected', {
    timeout: 30_000
  });
  await expect(page.getByLabel('Open password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Confirm open password')).toHaveValue('');
  await expect(page.getByLabel('Owner password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Confirm owner password')).toHaveCount(0);
});

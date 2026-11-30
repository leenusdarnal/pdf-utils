import { getPdfToolkit } from './pdf-toolkit';

export const PROTECT_PDF_MAX_BYTES = 100 * 1024 * 1024;
const MAX_PASSWORD_BYTES = 127;

export interface PdfProtectionPermissions {
  print?: 'full' | 'low' | 'none';
  modify?: 'all' | 'annotate' | 'form' | 'assembly' | 'none';
  extract?: boolean;
}

export interface ProtectPdfOptions {
  userPassword: string;
  ownerPassword?: string;
  permissions?: PdfProtectionPermissions;
}

function validatePdf(bytes: Uint8Array): void {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) {
    throw new Error('Choose a readable PDF document.');
  }
  if (bytes.length > PROTECT_PDF_MAX_BYTES) {
    throw new Error('This tool supports PDFs up to 100 MB.');
  }

  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  if (!header.includes('%PDF-')) {
    throw new Error('Choose a readable PDF document.');
  }
}

function validatePassword(password: string, label: string): void {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error(`Enter an ${label} password.`);
  }
  if ([...password].length < 8) {
    throw new Error(`The ${label} password must contain at least 8 characters.`);
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    throw new Error(`The ${label} password is too long. Use no more than 127 UTF-8 bytes.`);
  }
}

function hasUsageRestrictions(permissions?: PdfProtectionPermissions): boolean {
  return (
    (permissions?.print !== undefined && permissions.print !== 'full') ||
    (permissions?.modify !== undefined && permissions.modify !== 'all') ||
    permissions?.extract === false
  );
}

/**
 * Encrypt a new copy with AES-256. The source bytes are never modified.
 * The generated file is reopened through qpdf to confirm encryption and that
 * the supplied open password successfully decrypts it before it is returned.
 */
export async function protectPdf(
  bytes: Uint8Array,
  options: ProtectPdfOptions
): Promise<Uint8Array> {
  validatePdf(bytes);
  validatePassword(options.userPassword, 'open');

  if (options.ownerPassword !== undefined) {
    validatePassword(options.ownerPassword, 'owner');
  }
  if (
    hasUsageRestrictions(options.permissions) &&
    (!options.ownerPassword || options.ownerPassword === options.userPassword)
  ) {
    throw new Error(
      'Use a different owner password to enforce printing, editing, or copying restrictions.'
    );
  }

  const toolkit = await getPdfToolkit();
  if (await toolkit.isEncrypted(bytes)) {
    throw new Error(
      'This PDF is already password-protected. Unlock it before protecting it again.'
    );
  }

  const protectedBytes = await toolkit.lock(bytes, {
    userPassword: options.userPassword,
    ...(options.ownerPassword ? { ownerPassword: options.ownerPassword } : {}),
    keyLength: 256,
    permissions: options.permissions
  });

  if (!(await toolkit.isEncrypted(protectedBytes))) {
    throw new Error(
      'The output PDF could not be verified as encrypted. The original is unchanged.'
    );
  }

  const verificationCopy = await toolkit.removePassword(protectedBytes, {
    password: options.userPassword
  });
  if (await toolkit.isEncrypted(verificationCopy)) {
    throw new Error('The output password could not be verified. The original is unchanged.');
  }

  return protectedBytes;
}

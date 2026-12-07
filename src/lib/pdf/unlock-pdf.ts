import { getPdfToolkit } from './pdf-toolkit';
import { validatePdfInput } from './pdf-validation';

export const UNLOCK_PDF_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Remove standard PDF encryption using a password supplied by the document owner.
 * qpdf rewrites the PDF structure; it does not rasterize or rebuild page content.
 */
export async function removePdfPassword(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  validatePdfInput(bytes, UNLOCK_PDF_MAX_BYTES);
  if (typeof password !== 'string') {
    throw new Error('Enter the PDF user or owner password.');
  }

  const toolkit = await getPdfToolkit();
  const unlocked = await toolkit.removePassword(bytes, { password });

  if (await toolkit.isEncrypted(unlocked)) {
    throw new Error('The output PDF is still encrypted. The original file has not been changed.');
  }

  return unlocked;
}

export function isPdfPasswordError(reason: unknown): boolean {
  if (!(reason instanceof Error)) return false;

  return (
    reason.name === 'PdfPasswordError' ||
    /invalid password|incorrect password/i.test(reason.message)
  );
}

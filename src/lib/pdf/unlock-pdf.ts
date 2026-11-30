import type { PdfToolkit } from 'pdfstudio';

export const UNLOCK_PDF_MAX_BYTES = 100 * 1024 * 1024;

let toolkitPromise: Promise<PdfToolkit> | undefined;

function getPdfToolkit(): Promise<PdfToolkit> {
  if (!toolkitPromise) {
    toolkitPromise = import('pdfstudio')
      .then(({ createPdfToolkit }) => createPdfToolkit())
      .catch((reason: unknown) => {
        toolkitPromise = undefined;
        throw reason;
      });
  }

  return toolkitPromise;
}

/**
 * Remove standard PDF encryption using a password supplied by the document owner.
 * qpdf rewrites the PDF structure; it does not rasterize or rebuild page content.
 */
export async function removePdfPassword(
  bytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) {
    throw new Error('Choose a readable PDF document.');
  }
  if (bytes.length > UNLOCK_PDF_MAX_BYTES) {
    throw new Error('This tool supports PDFs up to 100 MB.');
  }
  if (typeof password !== 'string') {
    throw new Error('Enter the PDF user or owner password.');
  }

  const header = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 1024)));
  if (!header.includes('%PDF-')) {
    throw new Error('Choose a readable PDF document.');
  }

  const toolkit = await getPdfToolkit();
  const unlocked = await toolkit.removePassword(bytes, { password });

  if (await toolkit.isEncrypted(unlocked)) {
    throw new Error('The output PDF is still encrypted. The original file has not been changed.');
  }

  return unlocked;
}

export function isPdfPasswordError(reason: unknown): boolean {
  return (
    reason instanceof Error &&
    (reason.name === 'PdfPasswordError' ||
      /invalid password|incorrect password/i.test(reason.message))
  );
}

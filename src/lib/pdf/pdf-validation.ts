export const DEFAULT_PDF_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Validate the byte-level PDF envelope and the operation-specific size limit
 * before passing user-controlled bytes to a PDF parser or encryption engine.
 *
 * @param maxBytes Must be a positive safe integer representing bytes.
 */
export function validatePdfInput(bytes: Uint8Array, maxBytes = DEFAULT_PDF_MAX_BYTES): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error('The PDF size limit is invalid.');
  }
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) {
    throw new Error('Choose a readable PDF document.');
  }
  if (bytes.length > maxBytes) {
    throw new Error(`This tool supports PDFs up to ${Math.floor(maxBytes / (1024 * 1024))} MB.`);
  }

  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  if (!header.includes('%PDF-')) {
    throw new Error('Choose a readable PDF document.');
  }
}

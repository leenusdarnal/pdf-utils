import type { PdfToolkit } from 'pdfstudio';

let toolkitPromise: Promise<PdfToolkit> | undefined;

/**
 * Load the pinned qpdf/WebAssembly toolkit only when a password operation is
 * requested, and share the instance between protect and unlock workflows.
 */
export function getPdfToolkit(): Promise<PdfToolkit> {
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

import { PDFDocument } from 'pdf-lib';

export const MERGE_PDF_LIMITS = {
  maxFiles: 50,
  maxInputBytes: 150 * 1024 * 1024,
  maxPages: 500
} as const;

/**
 * Combines PDFs in the order supplied. The source files are read locally and
 * are never uploaded. Page content, size, and rotation are copied into a new
 * document; the source documents are left unchanged.
 *
 * Cancellation is checked between file reads and page-copy operations. A
 * running PDF parser or page-copy operation cannot be interrupted mid-call.
 */
export async function mergePdfFiles(
  sources: readonly Blob[],
  signal?: AbortSignal,
  onProgress?: (completed: number, total: number, fileName: string) => void
): Promise<Uint8Array> {
  if (sources.length < 2) {
    throw new Error('Choose at least two PDF files to merge.');
  }
  if (sources.length > MERGE_PDF_LIMITS.maxFiles) {
    throw new Error('You can merge up to 50 PDF files at a time.');
  }
  const totalInputBytes = sources.reduce((total, source) => total + source.size, 0);
  if (totalInputBytes > MERGE_PDF_LIMITS.maxInputBytes) {
    throw new Error('The combined PDF input must be 150 MB or smaller.');
  }

  const assertNotAborted = () => {
    if (signal?.aborted) throw new Error('PDF merge cancelled.');
  };

  const output = await PDFDocument.create();
  let copiedPageCount = 0;

  for (let sourceIndex = 0; sourceIndex < sources.length; sourceIndex += 1) {
    assertNotAborted();
    const sourceFile = sources[sourceIndex];

    let sourceDocument: PDFDocument;
    try {
      const bytes = new Uint8Array(await sourceFile.arrayBuffer());
      assertNotAborted();
      sourceDocument = await PDFDocument.load(bytes);
    } catch (error) {
      if (signal?.aborted) throw new Error('PDF merge cancelled.');
      throw new Error(
        'PDF ' +
          (sourceIndex + 1) +
          ' could not be opened. It may be damaged or password-protected.'
      );
    }

    const sourcePageIndices = sourceDocument.getPageIndices();
    if (sourcePageIndices.length === 0) {
      throw new Error('PDF ' + (sourceIndex + 1) + ' does not contain any pages.');
    }
    if (copiedPageCount + sourcePageIndices.length > MERGE_PDF_LIMITS.maxPages) {
      throw new Error('The merged document is limited to 500 pages.');
    }

    assertNotAborted();
    const copiedPages = await output.copyPages(sourceDocument, sourcePageIndices);
    assertNotAborted();
    for (const page of copiedPages) {
      output.addPage(page);
      copiedPageCount += 1;
    }
    onProgress?.(sourceIndex + 1, sources.length, 'PDF ' + (sourceIndex + 1));
  }

  if (copiedPageCount === 0) {
    throw new Error('No pages were available to merge.');
  }

  assertNotAborted();
  const mergedBytes = await output.save();
  assertNotAborted();
  return mergedBytes;
}

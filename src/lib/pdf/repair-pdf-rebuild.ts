import { PDFDocument, type PDFPage } from 'pdf-lib';
import { PDF_REPAIR_LIMITS } from './repair-pdf-constants';

function boxesMatch(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
  tolerance = 0.01
): boolean {
  return (
    Math.abs(first.x - second.x) <= tolerance &&
    Math.abs(first.y - second.y) <= tolerance &&
    Math.abs(first.width - second.width) <= tolerance &&
    Math.abs(first.height - second.height) <= tolerance
  );
}

function pageGeometryMatches(original: PDFPage, rebuilt: PDFPage): boolean {
  return (
    boxesMatch(original.getMediaBox(), rebuilt.getMediaBox()) &&
    boxesMatch(original.getCropBox(), rebuilt.getCropBox()) &&
    original.getRotation().angle === rebuilt.getRotation().angle
  );
}

export interface PdfRebuildResult {
  bytes: Uint8Array;
  pageCount: number;
}

/**
 * Rebuild and structurally validate a PDF. This module is shared by the
 * dedicated worker and the main-thread fallback so both paths enforce the
 * same page, output-size and geometry constraints.
 */
export async function rebuildPdfBytes(
  sourceBytes: Uint8Array,
  onRebuilding?: (pageCount: number) => void
): Promise<PdfRebuildResult> {
  let originalPdf: PDFDocument;
  try {
    originalPdf = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  } catch {
    throw new Error(
      'The PDF could not be parsed by the supported recovery engine. Password-protected files and damaged page-content streams cannot be repaired by this tool.'
    );
  }

  const originalPages = originalPdf.getPages();
  if (originalPages.length < 1) throw new Error('The PDF does not contain any pages.');
  if (originalPages.length > PDF_REPAIR_LIMITS.maxPages) {
    throw new Error('This tool supports up to ' + PDF_REPAIR_LIMITS.maxPages + ' pages per PDF.');
  }

  onRebuilding?.(originalPages.length);

  let rebuiltBytes: Uint8Array;
  try {
    rebuiltBytes = await originalPdf.save({ useObjectStreams: false, addDefaultPage: false });
  } catch {
    throw new Error(
      'The PDF structure could not be rewritten safely. The original file has not been changed.'
    );
  }
  if (rebuiltBytes.byteLength > PDF_REPAIR_LIMITS.maxOutputBytes) {
    throw new Error('The rebuilt PDF exceeds the 150 MB output safety limit.');
  }

  let rebuiltPdf: PDFDocument;
  try {
    rebuiltPdf = await PDFDocument.load(rebuiltBytes);
  } catch {
    throw new Error('The rebuilt PDF failed structural validation and was discarded.');
  }

  const rebuiltPages = rebuiltPdf.getPages();
  if (rebuiltPages.length !== originalPages.length) {
    throw new Error(
      'The rebuilt PDF does not contain the original number of pages and was discarded.'
    );
  }

  for (let index = 0; index < originalPages.length; index += 1) {
    if (!pageGeometryMatches(originalPages[index], rebuiltPages[index])) {
      throw new Error(
        'Page ' +
          (index + 1) +
          ' dimensions or rotation changed during rebuilding. The output was discarded.'
      );
    }
  }

  return { bytes: rebuiltBytes, pageCount: originalPages.length };
}

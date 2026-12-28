import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFPage
} from 'pdf-lib';
import { PDF_REPAIR_LIMITS } from './repair-pdf-constants';

const SUPPORTED_STREAM_FILTERS = new Set([
  'ASCIIHexDecode',
  'AHx',
  'ASCII85Decode',
  'A85',
  'LZWDecode',
  'LZW',
  'FlateDecode',
  'Fl',
  'RunLengthDecode',
  'RL',
  'CCITTFaxDecode',
  'CCF',
  'JBIG2Decode',
  'DCTDecode',
  'DCT',
  'JPXDecode',
  'Crypt'
]);

/**
 * Do not rebuild a file containing a stream filter that the supported parsers
 * cannot interpret. Otherwise a renderer may silently treat the page content
 * as empty and make the visual-preservation check give a false pass.
 */
function assertSupportedStreamFilters(pdf: PDFDocument): void {
  const unsupportedFilters = new Set<string>();

  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFStream)) continue;
    const filterObject = object.dict.get(PDFName.of('Filter'));
    if (!filterObject) continue;

    const filters =
      filterObject instanceof PDFArray
        ? Array.from({ length: filterObject.size() }, (_, index) => filterObject.get(index))
        : [filterObject];

    if (filters.length === 0) {
      throw new Error('The PDF contains an empty stream filter declaration and was not rebuilt.');
    }

    for (const filter of filters) {
      if (!(filter instanceof PDFName)) {
        throw new Error(
          'The PDF contains a stream filter declaration that could not be verified safely. No repaired file was created.'
        );
      }
      const filterName = filter.toString().slice(1);
      if (!SUPPORTED_STREAM_FILTERS.has(filterName)) unsupportedFilters.add(filter.toString());
    }
  }

  if (unsupportedFilters.size > 0) {
    throw new Error(
      'The PDF contains an unsupported stream filter: ' +
        Array.from(unsupportedFilters).sort().join(', ') +
        '. No repaired file was created.'
    );
  }
}

const SUPPORTED_PDF_ACTIONS = new Set(['GoTo', 'URI']);

function isSafeExternalUri(value: unknown): boolean {
  if (!(value instanceof PDFString) && !(value instanceof PDFHexString)) return false;
  try {
    const target = new URL(value.decodeText());
    return (
      (target.protocol === 'https:' || target.protocol === 'http:') &&
      !!target.hostname &&
      !target.username &&
      !target.password
    );
  } catch {
    return false;
  }
}

/**
 * Rebuilding a PDF invalidates signatures. Actions can run scripts, submit data,
 * launch applications, access remote files, or invoke media. Preserve only
 * internal GoTo destinations and absolute HTTP(S) links; refuse every other
 * action type rather than silently carrying executable behavior through rebuild.
 */
function assertSafeForRebuild(pdf: PDFDocument): void {
  const visited = new Set<object>();
  let hasSignature = false;
  const unsafeActions = new Set<string>();
  const inspectedActions = new Set<object>();

  function resolveReference(value: unknown): unknown {
    if (!(value instanceof PDFRef)) return value;
    try {
      return pdf.context.lookup(value);
    } catch {
      unsafeActions.add('unresolvable action reference');
      return null;
    }
  }

  function isValidDestination(value: unknown): boolean {
    const destination = resolveReference(value);
    if (
      destination instanceof PDFName ||
      destination instanceof PDFString ||
      destination instanceof PDFHexString
    ) {
      // Named destinations are resolved within the current document.
      return true;
    }
    if (!(destination instanceof PDFArray) || destination.size() < 2) return false;

    const page = resolveReference(destination.get(0));
    if (!(page instanceof PDFDict)) return false;
    const pageType = page.get(PDFName.of('Type'));
    if (!(pageType instanceof PDFName) || pageType.toString() !== '/Page') return false;

    const fitMode = destination.get(1);
    if (!(fitMode instanceof PDFName)) return false;
    const operandCounts: Record<string, number> = {
      XYZ: 3,
      Fit: 0,
      FitH: 1,
      FitV: 1,
      FitR: 4,
      FitB: 0,
      FitBH: 1,
      FitBV: 1
    };
    const mode = fitMode.toString().slice(1);
    const operandCount = operandCounts[mode];
    if (operandCount === undefined || destination.size() !== operandCount + 2) return false;

    for (let index = 2; index < destination.size(); index += 1) {
      const operand = destination.get(index);
      if (!(operand instanceof PDFNumber) && !(operand instanceof PDFNull)) return false;
      if (mode === 'FitR' && !(operand instanceof PDFNumber)) return false;
    }
    return true;
  }

  function inspectAction(value: unknown, allowActionArray = false, allowDestination = false): void {
    const resolved = resolveReference(value);
    if (!resolved) return;
    if (allowDestination && !(resolved instanceof PDFDict)) {
      if (!isValidDestination(resolved)) unsafeActions.add('malformed GoTo destination');
      return;
    }
    if (typeof resolved !== 'object' || inspectedActions.has(resolved)) return;
    inspectedActions.add(resolved);
    if (resolved instanceof PDFArray) {
      if (allowActionArray) {
        for (let index = 0; index < resolved.size(); index += 1) {
          inspectAction(resolved.get(index));
        }
      } else {
        unsafeActions.add('malformed action dictionary');
      }
      return;
    }
    if (!(resolved instanceof PDFDict)) {
      unsafeActions.add('malformed action dictionary');
      return;
    }

    const actionType = resolved.get(PDFName.of('S'));
    if (!(actionType instanceof PDFName)) {
      unsafeActions.add('malformed action dictionary');
    } else {
      const actionName = actionType.toString().slice(1);
      if (!SUPPORTED_PDF_ACTIONS.has(actionName)) {
        unsafeActions.add(actionName);
      } else if (actionName === 'URI' && !isSafeExternalUri(resolved.get(PDFName.of('URI')))) {
        unsafeActions.add('URI (only absolute HTTP(S) links are supported)');
      } else if (actionName === 'GoTo' && !isValidDestination(resolved.get(PDFName.of('D')))) {
        unsafeActions.add('GoTo (invalid or missing destination)');
      }
    }

    const next = resolved.get(PDFName.of('Next'));
    if (next !== undefined) inspectAction(next, true);
  }

  function inspectAdditionalActions(value: unknown): void {
    const resolved = resolveReference(value);
    if (!(resolved instanceof PDFDict)) {
      unsafeActions.add('malformed additional-action dictionary');
      return;
    }
    for (const [, action] of resolved.entries()) inspectAction(action);
  }

  function inspect(value: unknown): void {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);

    if (value instanceof PDFStream) {
      inspect(value.dict);
      return;
    }

    if (value instanceof PDFArray) {
      for (let index = 0; index < value.size(); index += 1) {
        inspect(value.get(index));
      }
      return;
    }

    if (!(value instanceof PDFDict)) return;

    const fieldType = value.get(PDFName.of('FT'));
    const objectType = value.get(PDFName.of('Type'));
    if (
      (fieldType instanceof PDFName && fieldType.toString() === '/Sig') ||
      (objectType instanceof PDFName && objectType.toString() === '/Sig') ||
      value.get(PDFName.of('ByteRange')) !== undefined
    ) {
      hasSignature = true;
    }

    for (const [key, child] of value.entries()) {
      const keyName = key.toString().slice(1);
      if (keyName === 'A') inspectAction(child);
      if (keyName === 'OpenAction') inspectAction(child, false, true);
      if (keyName === 'AA') inspectAdditionalActions(child);
      inspect(child);
    }
  }

  for (const [, object] of pdf.context.enumerateIndirectObjects()) inspect(object);

  if (hasSignature) {
    throw new Error(
      'This PDF contains a digital signature that rebuilding would invalidate. No repaired file was created.'
    );
  }

  if (unsafeActions.size > 0) {
    throw new Error(
      'This PDF contains an unsupported or unsafe active action (' +
        Array.from(unsafeActions).sort().join(', ') +
        '). No repaired file was created.'
    );
  }
}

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

function infoMetadataMatches(original: PDFDocument, rebuilt: PDFDocument): boolean {
  try {
    return (
      original.getTitle() === rebuilt.getTitle() &&
      original.getAuthor() === rebuilt.getAuthor() &&
      original.getSubject() === rebuilt.getSubject() &&
      original.getKeywords() === rebuilt.getKeywords() &&
      original.getCreator() === rebuilt.getCreator() &&
      original.getProducer() === rebuilt.getProducer() &&
      original.getCreationDate()?.getTime() === rebuilt.getCreationDate()?.getTime() &&
      original.getModificationDate()?.getTime() === rebuilt.getModificationDate()?.getTime()
    );
  } catch {
    return false;
  }
}

/**
 * Compare the XMP metadata stream without attempting to interpret or rewrite
 * its XML. Unsupported or malformed metadata objects fail closed.
 */
function xmpMetadataStreamMatches(original: PDFDocument, rebuilt: PDFDocument): boolean {
  try {
    const metadataKey = PDFName.of('Metadata');
    const originalStream = original.catalog.lookupMaybe(metadataKey, PDFStream);
    const rebuiltStream = rebuilt.catalog.lookupMaybe(metadataKey, PDFStream);

    if (Boolean(originalStream) !== Boolean(rebuiltStream)) return false;
    if (!originalStream || !rebuiltStream) return true;
    if (originalStream.dict.toString() !== rebuiltStream.dict.toString()) return false;

    const originalContents = originalStream.getContents();
    const rebuiltContents = rebuiltStream.getContents();
    if (originalContents.length !== rebuiltContents.length) return false;

    for (let index = 0; index < originalContents.length; index += 1) {
      if (originalContents[index] !== rebuiltContents[index]) return false;
    }

    return true;
  } catch {
    return false;
  }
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

  assertSafeForRebuild(originalPdf);
  assertSupportedStreamFilters(originalPdf);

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
    rebuiltPdf = await PDFDocument.load(rebuiltBytes, { updateMetadata: false });
  } catch {
    throw new Error('The rebuilt PDF failed structural validation and was discarded.');
  }

  if (!infoMetadataMatches(originalPdf, rebuiltPdf)) {
    throw new Error(
      'The document information metadata changed during rebuilding. The output was discarded.'
    );
  }
  if (!xmpMetadataStreamMatches(originalPdf, rebuiltPdf)) {
    throw new Error(
      'The XMP metadata stream changed or could not be verified. The output was discarded.'
    );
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

import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts
} from 'pdf-lib';
import type { PDFFont } from 'pdf-lib';
import { updateXmpMetadataXml } from './xmp-metadata';

export const ADVANCED_PDF_LIMITS = {
  maxInputBytes: 150 * 1024 * 1024,
  maxPages: 500,
  maxBatchInputBytes: 500 * 1024 * 1024,
  maxBatchOutputBytes: 400 * 1024 * 1024,
  maxBookmarks: 200,
  maxBookmarkDepth: 8
} as const;

export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type StandardPageSize = 'a4' | 'a3' | 'letter' | 'legal';
export type ResizeOrientation = 'match' | 'portrait' | 'landscape';
export type ResizeFit = 'contain' | 'stretch';

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  language: string;
}

export interface PdfFormFieldInfo {
  name: string;
  type: string;
  value: string | boolean;
  options: string[];
  editable: boolean;
}

export type PdfFormValues = Record<string, string | boolean | undefined>;

export interface PdfBookmark {
  id: string;
  parentId: string | null;
  title: string;
  pageNumber: number;
}

export interface BatchFile {
  name: string;
  bytes: Uint8Array;
}

export interface BatchResult {
  name: string;
  bytes: Uint8Array | null;
  error: string | null;
}

const PAGE_SIZES: Record<StandardPageSize, [number, number]> = {
  a4: [595.28, 841.89],
  a3: [841.89, 1190.55],
  letter: [612, 792],
  legal: [612, 1008]
};

function assertPdfBytes(bytes: Uint8Array): void {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) {
    throw new Error('Choose a readable PDF document.');
  }
  if (bytes.length > ADVANCED_PDF_LIMITS.maxInputBytes) {
    throw new Error('This PDF exceeds the 150 MB processing limit.');
  }
  const signature = [0x25, 0x50, 0x44, 0x46, 0x2d];
  const sample = bytes.subarray(0, Math.min(bytes.length, 1024));
  const hasHeader = Array.from(sample).some((value, index) =>
    signature.every((byte, offset) => sample[index + offset] === byte)
  );
  if (!hasHeader) throw new Error('Choose a readable PDF document.');
}

async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  assertPdfBytes(bytes);
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  if (document.getPageCount() < 1 || document.getPageCount() > ADVANCED_PDF_LIMITS.maxPages) {
    throw new Error('This tool supports PDFs with 1–500 pages.');
  }
  return document;
}

function resolvePageSelection(pageCount: number, pageNumbers?: readonly number[]): Set<number> {
  if (!pageNumbers?.length) {
    return new Set(Array.from({ length: pageCount }, (_, index) => index + 1));
  }
  const selected = new Set<number>();
  for (const pageNumber of pageNumbers) {
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount) {
      throw new Error(`Page numbers must be between 1 and ${pageCount}.`);
    }
    selected.add(pageNumber);
  }
  return selected;
}

function validateMargins(margins: PageMargins): void {
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    if (!Number.isFinite(margins[side]) || margins[side] < 0 || margins[side] > 45) {
      throw new Error('Each crop margin must be between 0% and 45%.');
    }
  }
}

function toPdfMargins(margins: PageMargins, rotation: number): PageMargins {
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { left: margins.top, right: margins.bottom, top: margins.right, bottom: margins.left };
    case 180:
      return { left: margins.right, right: margins.left, top: margins.bottom, bottom: margins.top };
    case 270:
      return { left: margins.bottom, right: margins.top, top: margins.left, bottom: margins.right };
    default:
      return margins;
  }
}

/**
 * Cropping changes the visible CropBox only. It never deletes hidden text or
 * graphics and must not be used or described as redaction.
 */
export async function cropPdfPages(
  bytes: Uint8Array,
  margins: PageMargins,
  pageNumbers?: readonly number[]
): Promise<Uint8Array> {
  validateMargins(margins);
  const document = await loadPdf(bytes);
  const pages = document.getPages();
  const selected = resolvePageSelection(pages.length, pageNumbers);

  for (let index = 0; index < pages.length; index += 1) {
    if (!selected.has(index + 1)) continue;
    const page = pages[index];
    const crop = page.getCropBox();
    const mapped = toPdfMargins(margins, page.getRotation().angle);
    const left = (crop.width * mapped.left) / 100;
    const right = (crop.width * mapped.right) / 100;
    const top = (crop.height * mapped.top) / 100;
    const bottom = (crop.height * mapped.bottom) / 100;
    const width = crop.width - left - right;
    const height = crop.height - top - bottom;
    if (width < 72 || height < 72) {
      throw new Error(`Crop margins leave too little printable area on page ${index + 1}.`);
    }
    page.setCropBox(crop.x + left, crop.y + bottom, width, height);
  }

  return document.save();
}

/**
 * Resizes page boxes and page content and annotations together.
 * Proportional fitting uses the lower-left page origin and may leave unused
 * space on the upper or right edge; stretch fills the target dimensions.
 */
export async function resizePdfPages(
  bytes: Uint8Array,
  pageSize: StandardPageSize,
  orientation: ResizeOrientation,
  fit: ResizeFit,
  pageNumbers?: readonly number[]
): Promise<Uint8Array> {
  if (!PAGE_SIZES[pageSize]) throw new Error('Choose a supported output page size.');
  if (!['match', 'portrait', 'landscape'].includes(orientation)) {
    throw new Error('Choose match, portrait, or landscape orientation.');
  }
  if (!['contain', 'stretch'].includes(fit)) throw new Error('Choose contain or stretch fitting.');

  const document = await loadPdf(bytes);
  const pages = document.getPages();
  const selected = resolvePageSelection(pages.length, pageNumbers);
  const [shortSide, longSide] = PAGE_SIZES[pageSize];

  for (let index = 0; index < pages.length; index += 1) {
    if (!selected.has(index + 1)) continue;
    const page = pages[index];
    const media = page.getMediaBox();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    const rotated = rotation === 90 || rotation === 270;
    const displayWidth = rotated ? media.height : media.width;
    const displayHeight = rotated ? media.width : media.height;
    const landscape =
      orientation === 'landscape' || (orientation === 'match' && displayWidth > displayHeight);
    const displayTargetWidth = landscape ? longSide : shortSide;
    const displayTargetHeight = landscape ? shortSide : longSide;
    const targetWidth = rotated ? displayTargetHeight : displayTargetWidth;
    const targetHeight = rotated ? displayTargetWidth : displayTargetHeight;
    const scaleX = targetWidth / media.width;
    const scaleY = targetHeight / media.height;
    const scale = fit === 'contain' ? Math.min(scaleX, scaleY) : null;
    const factorX = scale ?? scaleX;
    const factorY = scale ?? scaleY;

    const targetX = media.x * factorX;
    const targetY = media.y * factorY;
    page.scale(factorX, factorY);
    page.setMediaBox(targetX, targetY, targetWidth, targetHeight);
    page.setCropBox(targetX, targetY, targetWidth, targetHeight);
    page.setBleedBox(targetX, targetY, targetWidth, targetHeight);
    page.setTrimBox(targetX, targetY, targetWidth, targetHeight);
    page.setArtBox(targetX, targetY, targetWidth, targetHeight);
  }

  return document.save();
}

export async function readPdfPageCount(bytes: Uint8Array): Promise<number> {
  const document = await loadPdf(bytes);
  return document.getPageCount();
}

export async function readPdfMetadata(bytes: Uint8Array): Promise<PdfMetadata> {
  const document = await loadPdf(bytes);
  return {
    title: document.getTitle() ?? '',
    author: document.getAuthor() ?? '',
    subject: document.getSubject() ?? '',
    keywords: document.getKeywords() ?? '',
    creator: document.getCreator() ?? '',
    producer: document.getProducer() ?? '',
    language:
      (
        document.catalog.get(PDFName.of('Lang')) as unknown as
          { decodeText?: () => string } | undefined
      )?.decodeText?.() ?? ''
  };
}

function readRawXmpMetadata(document: PDFDocument): string | null {
  const metadataReference = document.catalog.get(PDFName.of('Metadata'));
  if (!metadataReference) return null;
  const metadata = document.context.lookup(metadataReference) as unknown as {
    dict: PDFDict;
    contents: Uint8Array;
  };
  if (metadata.dict.has(PDFName.of('Filter'))) {
    throw new Error(
      'This PDF uses a filtered XMP stream that cannot be safely edited by this version.'
    );
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(metadata.contents);
}

export async function updatePdfMetadata(
  bytes: Uint8Array,
  metadata: Partial<PdfMetadata>
): Promise<Uint8Array> {
  const document = await loadPdf(bytes);
  const rawXmp = readRawXmpMetadata(document);
  const updatedXmp = updateXmpMetadataXml(rawXmp, metadata);
  const clean = (value: string | undefined, limit = 500) =>
    typeof value === 'string' ? value.trim().slice(0, limit) : undefined;
  const title = clean(metadata.title, 200);
  const author = clean(metadata.author, 200);
  const subject = clean(metadata.subject, 500);
  const keywords = clean(metadata.keywords, 500);
  const creator = clean(metadata.creator, 200);
  const producer = clean(metadata.producer, 200);
  const language = clean(metadata.language, 35);

  if (title !== undefined) document.setTitle(title);
  if (author !== undefined) document.setAuthor(author);
  if (subject !== undefined) document.setSubject(subject);
  if (keywords !== undefined) {
    document.setKeywords(
      keywords
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 30)
    );
  }
  if (creator !== undefined) document.setCreator(creator);
  if (producer !== undefined) document.setProducer(producer);
  if (language !== undefined) document.setLanguage(language);
  document.setModificationDate(new Date());

  const metadataStream = document.context.stream(updatedXmp, {
    Type: 'Metadata',
    Subtype: 'XML'
  });
  document.catalog.set(PDFName.of('Metadata'), document.context.register(metadataStream));
  return document.save();
}

export async function inspectPdfFormFields(bytes: Uint8Array): Promise<PdfFormFieldInfo[]> {
  const document = await loadPdf(bytes);
  const form = document.getForm();

  return form.getFields().map((field) => {
    const name = field.getName();
    let type = 'Unsupported';
    let value: string | boolean = '';
    let options: string[] = [];

    if (field instanceof PDFTextField) {
      type = 'PDFTextField';
      value = field.getText() ?? '';
    } else if (field instanceof PDFCheckBox) {
      type = 'PDFCheckBox';
      value = field.isChecked();
    } else if (field instanceof PDFDropdown) {
      type = 'PDFDropdown';
      value = field.getSelected().join(', ');
      options = field.getOptions();
    } else if (field instanceof PDFRadioGroup) {
      type = 'PDFRadioGroup';
      value = field.getSelected() ?? '';
      options = field.getOptions();
    } else if (field instanceof PDFOptionList) {
      type = 'PDFOptionList';
      value = field.getSelected().join(', ');
      options = field.getOptions();
    }

    return {
      name,
      type,
      value,
      options,
      editable: type !== 'Unsupported'
    };
  });
}

export async function fillPdfForm(
  bytes: Uint8Array,
  values: PdfFormValues,
  flatten = false
): Promise<Uint8Array> {
  const document = await loadPdf(bytes);
  const form = document.getForm();
  let formTextFont: PDFFont | null = null;
  const assertTextCanBeRendered = async (text: string) => {
    if (!formTextFont) formTextFont = await document.embedFont(StandardFonts.Helvetica);
    try {
      formTextFont.encodeText(text);
    } catch (cause) {
      throw new Error(
        'The current PDF form font cannot render one or more characters. Devanagari and other unsupported non-Latin scripts are not yet supported in interactive form fields; use a visible text overlay instead.',
        { cause }
      );
    }
  };

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!Object.hasOwn(values, name) || values[name] === undefined) continue;
    const value = values[name];

    try {
      if (field instanceof PDFTextField) {
        const text = String(value);
        // AcroForm appearance generation currently relies on standard PDF fonts.
        // Preflight before mutating the field so unsupported scripts fail safely.
        await assertTextCanBeRendered(text);
        field.setText(text);
      } else if (field instanceof PDFCheckBox) {
        if (value === true || value === 'true' || value === 'on') field.check();
        else field.uncheck();
      } else if (field instanceof PDFDropdown) {
        const selected = String(value);
        if (!field.getOptions().includes(selected)) {
          throw new Error(`"${selected}" is not an available option.`);
        }
        await assertTextCanBeRendered(selected);
        field.select(selected);
      } else if (field instanceof PDFRadioGroup) {
        const selected = String(value);
        if (!field.getOptions().includes(selected)) {
          throw new Error(`"${selected}" is not an available option.`);
        }
        await assertTextCanBeRendered(selected);
        field.select(selected);
      } else if (field instanceof PDFOptionList) {
        const selected = String(value);
        if (!field.getOptions().includes(selected)) {
          throw new Error(`"${selected}" is not an available option.`);
        }
        await assertTextCanBeRendered(selected);
        field.select(selected);
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : 'Invalid field value.';
      throw new Error(`Could not update PDF form field "${name}": ${reason}`, { cause });
    }
  }

  try {
    form.updateFieldAppearances();
  } catch (cause) {
    throw new Error(
      'PDF form appearances could not be generated with the available fonts. Check that every entered value is supported by its form field font.',
      { cause }
    );
  }
  if (flatten) form.flatten();
  return document.save();
}

export async function flattenPdfForms(bytes: Uint8Array): Promise<Uint8Array> {
  const document = await loadPdf(bytes);
  const form = document.getForm();
  form.updateFieldAppearances();
  form.flatten();
  return document.save();
}

export async function replacePdfBookmarks(
  bytes: Uint8Array,
  bookmarks: readonly PdfBookmark[]
): Promise<Uint8Array> {
  const document = await loadPdf(bytes);
  if (bookmarks.length > ADVANCED_PDF_LIMITS.maxBookmarks) {
    throw new Error('A PDF can contain up to 200 bookmarks in this tool.');
  }

  const pages = document.getPages();
  const ids = new Set<string>();
  const normalized = bookmarks.map((bookmark, index) => {
    const id = bookmark.id || `bookmark-${index}`;
    if (ids.has(id)) throw new Error('Bookmark identifiers must be unique.');
    ids.add(id);
    const title = bookmark.title.trim().slice(0, 200);
    if (!title) throw new Error('Every bookmark needs a title.');
    if (
      !Number.isInteger(bookmark.pageNumber) ||
      bookmark.pageNumber < 1 ||
      bookmark.pageNumber > pages.length
    ) {
      throw new Error(`Bookmark page numbers must be between 1 and ${pages.length}.`);
    }
    return { id, parentId: bookmark.parentId ?? null, title, pageNumber: bookmark.pageNumber };
  });

  const byId = new Map(normalized.map((bookmark) => [bookmark.id, bookmark]));
  const children = new Map<string | null, typeof normalized>();
  for (const bookmark of normalized) {
    if (bookmark.parentId !== null && !byId.has(bookmark.parentId)) {
      throw new Error('A bookmark parent could not be found.');
    }
    const siblings = children.get(bookmark.parentId) ?? [];
    siblings.push(bookmark);
    children.set(bookmark.parentId, siblings);
  }

  const depths = new Map<string, number>();
  const depthOf = (id: string, trail = new Set<string>()): number => {
    if (depths.has(id)) return depths.get(id)!;
    if (trail.has(id)) throw new Error('Bookmark hierarchy cannot contain a cycle.');
    trail.add(id);
    const bookmark = byId.get(id)!;
    const depth = bookmark.parentId === null ? 1 : depthOf(bookmark.parentId, trail) + 1;
    trail.delete(id);
    if (depth > ADVANCED_PDF_LIMITS.maxBookmarkDepth) {
      throw new Error('Bookmark nesting is limited to 8 levels.');
    }
    depths.set(id, depth);
    return depth;
  };
  for (const bookmark of normalized) depthOf(bookmark.id);

  const context = document.context;
  const catalog = document.catalog;
  const outlinesName = PDFName.of('Outlines');
  catalog.delete(outlinesName);

  const roots = children.get(null) ?? [];
  if (normalized.length === 0) {
    return document.save();
  }

  const rootRef = context.register(PDFDict.withContext(context));
  const itemRefs = new Map(
    normalized.map((bookmark) => [bookmark.id, context.register(PDFDict.withContext(context))])
  );
  const descendantsCount = (id: string): number => {
    const direct = children.get(id) ?? [];
    return direct.reduce((total, child) => total + 1 + descendantsCount(child.id), 0);
  };

  const writeSiblings = (items: typeof normalized, parentRef: typeof rootRef) => {
    items.forEach((bookmark, index) => {
      const itemRef = itemRefs.get(bookmark.id)!;
      const item = context.lookup(itemRef, PDFDict);
      item.set(PDFName.of('Title'), PDFHexString.fromText(bookmark.title));
      item.set(PDFName.of('Parent'), parentRef);
      const destination = PDFArray.withContext(context);
      destination.push(pages[bookmark.pageNumber - 1].ref);
      destination.push(PDFName.of('Fit'));
      item.set(PDFName.of('Dest'), destination);
      const descendants = descendantsCount(bookmark.id);
      if (descendants > 0) {
        const nested = children.get(bookmark.id)!;
        item.set(PDFName.of('First'), itemRefs.get(nested[0].id)!);
        item.set(PDFName.of('Last'), itemRefs.get(nested[nested.length - 1].id)!);
        item.set(PDFName.of('Count'), PDFNumber.of(descendants));
      }
      if (index > 0) item.set(PDFName.of('Prev'), itemRefs.get(items[index - 1].id)!);
      if (index < items.length - 1)
        item.set(PDFName.of('Next'), itemRefs.get(items[index + 1].id)!);
      const nested = children.get(bookmark.id);
      if (nested?.length) writeSiblings(nested, itemRef);
    });
  };

  const root = context.lookup(rootRef, PDFDict);
  root.set(PDFName.of('Type'), PDFName.of('Outlines'));
  root.set(PDFName.of('Count'), PDFNumber.of(normalized.length));
  if (roots.length > 0) {
    root.set(PDFName.of('First'), itemRefs.get(roots[0].id)!);
    root.set(PDFName.of('Last'), itemRefs.get(roots[roots.length - 1].id)!);
    writeSiblings(roots, rootRef);
  }

  catalog.set(outlinesName, rootRef);
  catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  return document.save();
}

export async function processPdfBatch(
  files: readonly BatchFile[],
  transform: (bytes: Uint8Array, file: BatchFile) => Promise<Uint8Array>,
  onProgress?: (completed: number, total: number, fileName: string) => void,
  signal?: AbortSignal
): Promise<BatchResult[]> {
  if (files.length < 1 || files.length > 100) {
    throw new Error('Choose between 1 and 100 PDF files for a batch.');
  }
  const totalInputBytes = files.reduce((total, file) => total + file.bytes.byteLength, 0);
  if (totalInputBytes > ADVANCED_PDF_LIMITS.maxBatchInputBytes) {
    throw new Error('The combined batch input must be 500 MB or smaller.');
  }

  const results: BatchResult[] = [];
  let totalOutputBytes = 0;
  for (let index = 0; index < files.length; index += 1) {
    if (signal?.aborted) break;
    const file = files[index];
    try {
      assertPdfBytes(file.bytes);
      const bytes = await transform(file.bytes, file);
      if (signal?.aborted) break;
      if (totalOutputBytes + bytes.byteLength > ADVANCED_PDF_LIMITS.maxBatchOutputBytes) {
        throw new Error('The combined batch output limit of 400 MB would be exceeded.');
      }
      totalOutputBytes += bytes.byteLength;
      results.push({ name: file.name, bytes, error: null });
    } catch (error) {
      if (signal?.aborted) break;
      results.push({
        name: file.name,
        bytes: null,
        error: error instanceof Error ? error.message : 'This PDF could not be processed.'
      });
    }
    onProgress?.(index + 1, files.length, file.name);
  }
  return results;
}

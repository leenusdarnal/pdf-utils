import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  containsDevanagariText,
  drawDevanagariText,
  measureDevanagariText
} from './shaped-text';

export const MAX_CONTENT_OVERLAY_FILE_BYTES = 150 * 1024 * 1024;
export const MAX_CONTENT_OVERLAY_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_CONTENT_OVERLAY_TOTAL_IMAGE_BYTES = 50 * 1024 * 1024;
export const MAX_CONTENT_OVERLAY_COUNT = 50;
export const MAX_CONTENT_OVERLAY_PAGES = 500;
export const MAX_CONTENT_OVERLAY_TEXT_LENGTH = 1_000;

export type PdfContentOverlay =
  | {
      type: 'text';
      pageNumber: number;
      xPercent: number;
      yPercent: number;
      text: string;
      fontSize: number;
      color: string;
    }
  | {
      type: 'image';
      pageNumber: number;
      xPercent: number;
      yPercent: number;
      widthPercent: number;
      imageType: 'png' | 'jpeg';
      imageBytes: Uint8Array;
    };

export interface PdfContentOverlaysResult {
  bytes: Uint8Array;
  pageCount: number;
  overlayCount: number;
  fileSize: number;
  outlinedTextCount: number;
}

export interface PdfContentOverlayResult extends PdfContentOverlaysResult {
  pageNumber: number;
}

function validatePercent(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error(label + ' must be between 0 and 100.');
  }
}

function parseColor(value: string) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) {
    throw new Error('Choose a six-digit hex color such as #c62828.');
  }
  const color = Number.parseInt(value.slice(1), 16);
  return rgb(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
}

function validateOverlay(overlay: PdfContentOverlay): void {
  if (!overlay || (overlay.type !== 'text' && overlay.type !== 'image')) {
    throw new Error('Choose a valid text or image overlay.');
  }
  if (!Number.isInteger(overlay.pageNumber) || overlay.pageNumber < 1) {
    throw new Error('Choose a valid page number.');
  }
  validatePercent(overlay.xPercent, 'Horizontal position');
  validatePercent(overlay.yPercent, 'Vertical position');

  if (overlay.type === 'text') {
    if (typeof overlay.text !== 'string' || overlay.text.trim().length === 0) {
      throw new Error('Enter the text to add to the page.');
    }
    if (overlay.text.length > MAX_CONTENT_OVERLAY_TEXT_LENGTH) {
      throw new Error('Overlay text must be 1,000 characters or fewer.');
    }
    if (!Number.isFinite(overlay.fontSize) || overlay.fontSize < 6 || overlay.fontSize > 96) {
      throw new Error('Text size must be between 6 and 96 points.');
    }
    parseColor(overlay.color);
    return;
  }

  validatePercent(overlay.widthPercent, 'Image width');
  if (overlay.widthPercent <= 0 || overlay.widthPercent > 100) {
    throw new Error('Image width must be greater than 0 and no more than 100% of the page.');
  }
  if (!(overlay.imageBytes instanceof Uint8Array) || overlay.imageBytes.byteLength === 0) {
    throw new Error('Choose a non-empty PNG or JPEG image.');
  }
  if (overlay.imageBytes.byteLength > MAX_CONTENT_OVERLAY_IMAGE_BYTES) {
    throw new Error('The selected image exceeds the 25 MB limit.');
  }
  if (overlay.imageType !== 'png' && overlay.imageType !== 'jpeg') {
    throw new Error('Only PNG and JPEG images can be added to a PDF.');
  }
}

function getVisiblePage(document: PDFDocument, pageNumber: number) {
  const page = document.getPages()[pageNumber - 1];
  if (!page) throw new Error('The selected page is outside the document.');

  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (![0, 90, 180, 270].includes(rotation)) {
    throw new Error(
      'This page uses an unsupported rotation. Use a 0°, 90°, 180°, or 270° page rotation.'
    );
  }

  const crop = page.getCropBox();
  if (crop.width <= 0 || crop.height <= 0) {
    throw new Error('The selected page has invalid visible dimensions.');
  }

  const isQuarterTurn = rotation === 90 || rotation === 270;
  return {
    page,
    crop,
    rotation,
    visibleWidth: isQuarterTurn ? crop.height : crop.width,
    visibleHeight: isQuarterTurn ? crop.width : crop.height
  };
}

/**
 * Convert bottom-left, visible-page coordinates into the underlying PDF page
 * coordinate system. Overlay content is counter-rotated so it remains upright
 * after the page's /Rotate value is applied by a PDF viewer.
 */
function toPdfPoint(
  crop: { x: number; y: number; width: number; height: number },
  rotation: number,
  xPercent: number,
  yPercent: number
) {
  const visibleWidth = rotation === 90 || rotation === 270 ? crop.height : crop.width;
  const visibleHeight = rotation === 90 || rotation === 270 ? crop.width : crop.height;
  const x = (xPercent / 100) * visibleWidth;
  const y = (yPercent / 100) * visibleHeight;

  switch (rotation) {
    case 90:
      return { x: crop.x + crop.width - y, y: crop.y + x };
    case 180:
      return { x: crop.x + crop.width - x, y: crop.y + crop.height - y };
    case 270:
      return { x: crop.x + y, y: crop.y + crop.height - x };
    default:
      return { x: crop.x + x, y: crop.y + y };
  }
}

function getTextLines(value: string): string[] {
  return value.replace(/\r\n?/g, '\n').split('\n');
}

async function drawTextOverlay(
  document: PDFDocument,
  overlay: Extract<PdfContentOverlay, { type: 'text' }>
): Promise<boolean> {
  const { page, crop, rotation, visibleWidth, visibleHeight } = getVisiblePage(
    document,
    overlay.pageNumber
  );
  const lines = getTextLines(overlay.text);
  const xOffset = (overlay.xPercent / 100) * visibleWidth;
  const yOffset = (overlay.yPercent / 100) * visibleHeight;
  const point = toPdfPoint(crop, rotation, overlay.xPercent, overlay.yPercent);

  if (containsDevanagariText(overlay.text)) {
    const metrics = await measureDevanagariText(overlay.text, overlay.fontSize);
    if (xOffset + metrics.width > visibleWidth || yOffset + metrics.height > visibleHeight) {
      throw new Error(
        'The text overlay extends beyond the visible page. Move it or reduce the text size.'
      );
    }
    await drawDevanagariText(page, overlay.text, {
      ...point,
      fontSize: overlay.fontSize,
      color: parseColor(overlay.color),
      rotation
    });
    return true;
  }

  const font = await document.embedFont(StandardFonts.Helvetica);
  try {
    for (const line of lines) font.encodeText(line);
  } catch {
    throw new Error(
      'Text insertion currently supports standard Latin characters and Devanagari. Use a compatible font or simplify the text.'
    );
  }

  const widestLine = Math.max(
    ...lines.map((line) => font.widthOfTextAtSize(line, overlay.fontSize))
  );
  const blockHeight = overlay.fontSize * Math.max(1, lines.length) * 1.2;
  if (xOffset + widestLine > visibleWidth || yOffset + blockHeight > visibleHeight) {
    throw new Error(
      'The text overlay extends beyond the visible page. Move it or reduce the text size.'
    );
  }

  page.drawText(lines.join('\\n'), {
    ...point,
    size: overlay.fontSize,
    font,
    color: parseColor(overlay.color),
    lineHeight: overlay.fontSize * 1.2,
    rotate: degrees(rotation)
  });
  return false;
}

async function drawImageOverlay(
  document: PDFDocument,
  overlay: Extract<PdfContentOverlay, { type: 'image' }>
): Promise<void> {
  const { page, crop, rotation, visibleWidth, visibleHeight } = getVisiblePage(
    document,
    overlay.pageNumber
  );
  let image;
  try {
    image =
      overlay.imageType === 'png'
        ? await document.embedPng(overlay.imageBytes)
        : await document.embedJpg(overlay.imageBytes);
  } catch {
    throw new Error('The selected image could not be decoded. Choose a valid PNG or JPEG file.');
  }

  const width = (overlay.widthPercent / 100) * visibleWidth;
  const height = width * (image.height / image.width);
  const xOffset = (overlay.xPercent / 100) * visibleWidth;
  const yOffset = (overlay.yPercent / 100) * visibleHeight;

  if (xOffset + width > visibleWidth || yOffset + height > visibleHeight) {
    throw new Error(
      'The image overlay extends beyond the visible page. Move it or reduce its width.'
    );
  }

  const point = toPdfPoint(crop, rotation, overlay.xPercent, overlay.yPercent);
  page.drawImage(image, {
    ...point,
    width,
    height,
    rotate: degrees(rotation)
  });
}

/**
 * Adds an ordered collection of text and image overlays to a new local PDF copy.
 * Overlay order is preserved, so later overlays are drawn above earlier ones.
 */
export async function addPdfContentOverlays(
  source: Blob,
  overlays: PdfContentOverlay[]
): Promise<PdfContentOverlaysResult> {
  if (!source || source.size === 0) throw new Error('Choose a non-empty PDF file.');
  if (source.size > MAX_CONTENT_OVERLAY_FILE_BYTES) {
    throw new Error('This PDF exceeds the 150 MB limit.');
  }
  if (!Array.isArray(overlays) || overlays.length === 0) {
    throw new Error('Add at least one text or image overlay before exporting.');
  }
  if (overlays.length > MAX_CONTENT_OVERLAY_COUNT) {
    throw new Error('This tool supports up to 50 overlays per PDF.');
  }

  let totalImageBytes = 0;
  for (const overlay of overlays) {
    validateOverlay(overlay);
    if (overlay.type === 'image') totalImageBytes += overlay.imageBytes.byteLength;
  }
  if (totalImageBytes > MAX_CONTENT_OVERLAY_TOTAL_IMAGE_BYTES) {
    throw new Error('The combined image overlays exceed the 50 MB total limit.');
  }

  let document: PDFDocument;
  try {
    document = await PDFDocument.load(new Uint8Array(await source.arrayBuffer()));
  } catch {
    throw new Error('This PDF could not be opened. It may be damaged, encrypted, or unsupported.');
  }

  const pages = document.getPages();
  if (pages.length < 1) throw new Error('This PDF does not contain any pages.');
  if (pages.length > MAX_CONTENT_OVERLAY_PAGES) {
    throw new Error('This tool supports up to 500 pages per PDF.');
  }

  for (const overlay of overlays) {
    if (overlay.pageNumber > pages.length) {
      throw new Error('The selected page is outside the document.');
    }
    // Validate the page before modifying the in-memory document.
    getVisiblePage(document, overlay.pageNumber);
  }

  let outlinedTextCount = 0;
  try {
    for (const overlay of overlays) {
      if (overlay.type === 'text') {
        if (await drawTextOverlay(document, overlay)) outlinedTextCount += 1;
      } else {
        await drawImageOverlay(document, overlay);
      }
    }
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error('An overlay could not be added to the PDF.');
  }

  let bytes: Uint8Array;
  try {
    bytes = await document.save();
  } catch {
    throw new Error('The PDF could not be exported. Try fewer overlays or smaller images.');
  }

  return {
    bytes,
    pageCount: pages.length,
    overlayCount: overlays.length,
    fileSize: bytes.byteLength,
    outlinedTextCount
  };
}

/** Backwards-compatible helper for callers that add one overlay. */
export async function addPdfContentOverlay(
  source: Blob,
  overlay: PdfContentOverlay
): Promise<PdfContentOverlayResult> {
  const result = await addPdfContentOverlays(source, [overlay]);
  return { ...result, pageNumber: overlay.pageNumber };
}

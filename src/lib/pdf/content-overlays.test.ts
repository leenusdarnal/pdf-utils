import { readFile } from 'node:fs/promises';
import { degrees, PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addPdfContentOverlay,
  addPdfContentOverlays,
  MAX_CONTENT_OVERLAY_COUNT,
  MAX_CONTENT_OVERLAY_IMAGE_BYTES,
  type PdfContentOverlay
} from './content-overlays';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function stubDevanagariFont() {
  const bytes = await readFile(new URL('./fonts/NotoSansDevanagari.ttf', import.meta.url));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(buffer)));
}

const ONE_PIXEL_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0,
  0, 144, 119, 83, 222, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 0, 0, 3, 1, 1, 0,
  201, 254, 146, 239, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130
]);

async function createSourcePdf(rotation: number | boolean = false, pageCount = 1): Promise<Blob> {
  const document = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) {
    const page = document.addPage([612, 792]);
    page.setCropBox(24, 30, 560, 720);
    if (rotation) page.setRotation(degrees(typeof rotation === 'number' ? rotation : 90));
  }
  const bytes = await document.save();
  const blobBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(blobBuffer).set(bytes);
  return new Blob([blobBuffer], { type: 'application/pdf' });
}

const textOverlay: PdfContentOverlay = {
  type: 'text',
  pageNumber: 1,
  xPercent: 10,
  yPercent: 12,
  text: 'New content overlay',
  fontSize: 24,
  color: '#c62828'
};

const imageOverlay: PdfContentOverlay = {
  type: 'image',
  pageNumber: 1,
  xPercent: 8,
  yPercent: 10,
  widthPercent: 20,
  imageType: 'png',
  imageBytes: ONE_PIXEL_PNG
};

describe('addPdfContentOverlays', () => {
  it('adds text to a new PDF copy and preserves page boxes and source bytes', async () => {
    const source = await createSourcePdf();
    const originalBytes = new Uint8Array(await source.arrayBuffer());

    const result = await addPdfContentOverlays(source, [textOverlay]);
    const output = await PDFDocument.load(result.bytes);
    const outputPage = output.getPage(0);

    expect(result).toMatchObject({
      pageCount: 1,
      overlayCount: 1,
      fileSize: result.bytes.byteLength
    });
    expect(output.getPageCount()).toBe(1);
    expect(outputPage.getCropBox()).toMatchObject({ x: 24, y: 30, width: 560, height: 720 });
    expect(new Uint8Array(await source.arrayBuffer())).toEqual(originalBytes);
  });

  it('shapes Devanagari text into vector outlines without a remote font request', async () => {
    await stubDevanagariFont();
    const source = await createSourcePdf();
    const result = await addPdfContentOverlays(source, [
      { ...textOverlay, text: 'नमस्ते PDF' }
    ]);

    expect(result.outlinedTextCount).toBe(1);
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({ data: result.bytes.slice() });
    const reopened = await loadingTask.promise;
    try {
      const page = await reopened.getPage(1);
      const operators = await page.getOperatorList();
      expect(operators.fnArray).toContain(pdfjs.OPS.constructPath);
      expect(operators.fnArray.length).toBeGreaterThan(10);
      const textItems = (await page.getTextContent()).items.filter((item) => 'str' in item);
      expect(textItems).toHaveLength(0);
    } finally {
      await loadingTask.destroy();
    }
  });

  it('embeds a PNG image on the selected page', async () => {
    const source = await createSourcePdf();
    const result = await addPdfContentOverlays(source, [imageOverlay]);

    const output = await PDFDocument.load(result.bytes);
    expect(output.getPageCount()).toBe(1);
    expect(result.fileSize).toBeGreaterThan(source.size);
  });

  it('exports mixed overlays in order across the same and different pages', async () => {
    const source = await createSourcePdf(false, 2);
    const result = await addPdfContentOverlays(source, [
      textOverlay,
      imageOverlay,
      {
        ...textOverlay,
        pageNumber: 2,
        xPercent: 30,
        text: 'Second page overlay'
      }
    ]);

    const output = await PDFDocument.load(result.bytes);
    expect(result).toMatchObject({ pageCount: 2, overlayCount: 3 });
    expect(output.getPageCount()).toBe(2);
    expect(output.getPage(0).getCropBox()).toMatchObject({
      x: 24,
      y: 30,
      width: 560,
      height: 720
    });
    expect(output.getPage(1).getCropBox()).toMatchObject({
      x: 24,
      y: 30,
      width: 560,
      height: 720
    });
  });

  it('keeps the single-overlay helper backwards compatible', async () => {
    const source = await createSourcePdf();
    const result = await addPdfContentOverlay(source, textOverlay);

    expect(result).toMatchObject({ pageNumber: 1, overlayCount: 1 });
  });

  it.each([90, 180, 270])(
    'keeps text upright and positioned on a %i-degree rotated crop box',
    async (rotation) => {
      const source = await createSourcePdf(rotation);
      const output = await addPdfContentOverlays(source, [
        {
          ...textOverlay,
          xPercent: 12,
          yPercent: 18,
          text: 'ROTATED OVERLAY SENTINEL'
        }
      ]);

      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const loadingTask = pdfjs.getDocument({ data: output.bytes.slice() });
      const reopened = await loadingTask.promise;

      try {
        const page = await reopened.getPage(1);
        const [left, bottom, right, top] = page.view;
        const cropWidth = right - left;
        const cropHeight = top - bottom;
        const xOffset = 0.12 * (rotation === 90 || rotation === 270 ? cropHeight : cropWidth);
        const yOffset = 0.18 * (rotation === 90 || rotation === 270 ? cropWidth : cropHeight);
        let pdfX = left + xOffset;
        let pdfY = bottom + yOffset;

        if (rotation === 90) {
          pdfX = right - yOffset;
          pdfY = bottom + xOffset;
        } else if (rotation === 180) {
          pdfX = right - xOffset;
          pdfY = top - yOffset;
        } else if (rotation === 270) {
          pdfX = left + yOffset;
          pdfY = top - xOffset;
        }

        const expected = [pdfX, pdfY];
        const textItems = (await page.getTextContent()).items.filter((item) => 'str' in item);
        const textItem = textItems.find((item) => item.str.includes('ROTATED OVERLAY SENTINEL'));

        expect(textItem).toBeDefined();
        if (!textItem || !('transform' in textItem)) {
          throw new Error('The rotated overlay text could not be located.');
        }

        expect(
          Math.hypot(textItem.transform[4] - expected[0], textItem.transform[5] - expected[1]),
          'Position mismatch: ' +
            JSON.stringify({
              actual: [textItem.transform[4], textItem.transform[5]],
              expected,
              transform: textItem.transform
            })
        ).toBeLessThan(1.5);

        const displayRotation = (rotation * Math.PI) / 180;
        expect(textItem.transform[0]).toBeCloseTo(Math.cos(displayRotation) * 24, 5);
        expect(textItem.transform[1]).toBeCloseTo(Math.sin(displayRotation) * 24, 5);
        expect(textItem.transform[2]).toBeCloseTo(-Math.sin(displayRotation) * 24, 5);
        expect(textItem.transform[3]).toBeCloseTo(Math.cos(displayRotation) * 24, 5);
      } finally {
        await loadingTask.destroy();
      }
    }
  );

  it.each([90, 180, 270])('embeds image overlays on a %i-degree rotated page', async (rotation) => {
    const source = await createSourcePdf(rotation);
    const result = await addPdfContentOverlays(source, [imageOverlay]);
    const output = await PDFDocument.load(result.bytes);

    expect(output.getPageCount()).toBe(1);
    expect(output.getPage(0).getRotation().angle).toBe(rotation);
    expect(result.overlayCount).toBe(1);
  });

  it('rejects text or images that extend beyond the visible crop box', async () => {
    const source = await createSourcePdf();

    await expect(
      addPdfContentOverlays(source, [
        {
          ...textOverlay,
          xPercent: 99,
          yPercent: 95,
          text: 'Text outside page',
          fontSize: 48
        }
      ])
    ).rejects.toThrow('extends beyond the visible page');

    await expect(
      addPdfContentOverlays(source, [
        {
          ...imageOverlay,
          xPercent: 85,
          widthPercent: 30
        }
      ])
    ).rejects.toThrow('extends beyond the visible page');
  });

  it('rejects invalid image size and invalid page selections', async () => {
    const source = await createSourcePdf();

    await expect(
      addPdfContentOverlays(source, [
        {
          ...imageOverlay,
          imageBytes: new Uint8Array(MAX_CONTENT_OVERLAY_IMAGE_BYTES + 1)
        }
      ])
    ).rejects.toThrow('25 MB limit');

    await expect(
      addPdfContentOverlays(source, [
        {
          ...textOverlay,
          pageNumber: 2,
          text: 'Out of range'
        }
      ])
    ).rejects.toThrow('outside the document.');
  });

  it('rejects empty overlay lists and excessive overlay counts', async () => {
    const source = await createSourcePdf();
    const manyOverlays = Array.from({ length: MAX_CONTENT_OVERLAY_COUNT + 1 }, (_, index) => ({
      ...textOverlay,
      text: 'Overlay ' + index
    }));

    await expect(addPdfContentOverlays(source, [])).rejects.toThrow('Add at least one');
    await expect(addPdfContentOverlays(source, manyOverlays)).rejects.toThrow('up to 50 overlays');
  });

  it('rejects non-PDF and empty inputs safely', async () => {
    await expect(addPdfContentOverlays(new Blob([]), [textOverlay])).rejects.toThrow(
      'non-empty PDF'
    );

    await expect(addPdfContentOverlays(new Blob(['not a PDF']), [textOverlay])).rejects.toThrow(
      'damaged, encrypted, or unsupported'
    );
  });
});

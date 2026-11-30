import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { mergePdfFiles } from './merge-pdfs';

async function createPdf(pageSizes: Array<[number, number]>): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  for (const [width, height] of pageSizes) document.addPage([width, height]);
  return document.save();
}

describe('mergePdfFiles', () => {
  it('merges every page in the supplied file order', async () => {
    const first = await createPdf([
      [100, 200],
      [110, 210]
    ]);
    const second = await createPdf([[300, 400]]);

    const mergedBytes = await mergePdfFiles([
      new Blob([first as BlobPart], { type: 'application/pdf' }),
      new Blob([second as BlobPart], { type: 'application/pdf' })
    ]);
    const merged = await PDFDocument.load(mergedBytes);
    const pages = merged.getPages();

    expect(pages).toHaveLength(3);
    expect(pages.map((page) => [page.getWidth(), page.getHeight()])).toEqual([
      [100, 200],
      [110, 210],
      [300, 400]
    ]);
  });

  it('rejects an empty or single-file merge', async () => {
    await expect(mergePdfFiles([])).rejects.toThrow('at least two PDF files');
    const onePage = await createPdf([[100, 200]]);
    await expect(
      mergePdfFiles([new Blob([onePage as BlobPart], { type: 'application/pdf' })])
    ).rejects.toThrow('at least two PDF files');
  });

  it('rejects selections above the aggregate input size before reading files', async () => {
    const unread = {
      size: 150 * 1024 * 1024 + 1,
      arrayBuffer: () => {
        throw new Error('The file should not be read.');
      }
    } as unknown as Blob;
    await expect(mergePdfFiles([unread, unread])).rejects.toThrow(
      'combined PDF input must be 150 MB or smaller'
    );
  });

  it('rejects more than 50 source files', async () => {
    const source = await createPdf([[100, 200]]);
    const file = new Blob([source as BlobPart], { type: 'application/pdf' });
    await expect(mergePdfFiles(Array.from({ length: 51 }, () => file))).rejects.toThrow(
      'up to 50 PDF files'
    );
  });

  it('rejects a merged document that would exceed 500 pages', async () => {
    const source = await createPdf(
      Array.from({ length: 300 }, () => [100, 200] as [number, number])
    );
    const file = new Blob([source as BlobPart], { type: 'application/pdf' });
    await expect(mergePdfFiles([file, file])).rejects.toThrow('limited to 500 pages');
  });

  it('reports per-file progress in source order', async () => {
    const first = await createPdf([[100, 200]]);
    const second = await createPdf([[300, 400]]);
    const progress: string[] = [];
    await mergePdfFiles(
      [
        new Blob([first as BlobPart], { type: 'application/pdf' }),
        new Blob([second as BlobPart], { type: 'application/pdf' })
      ],
      undefined,
      (completed, total, fileName) => progress.push(`${completed}/${total} ${fileName}`)
    );
    expect(progress).toEqual(['1/2 PDF 1', '2/2 PDF 2']);
  });

  it('stops between source files when the caller cancels', async () => {
    const source = await createPdf([[100, 200]]);
    const controller = new AbortController();
    const first = new Blob([source as BlobPart], { type: 'application/pdf' });
    const second = {
      size: source.byteLength,
      arrayBuffer: async () => {
        controller.abort();
        return source.slice().buffer as ArrayBuffer;
      }
    } as unknown as Blob;
    await expect(mergePdfFiles([first, second], controller.signal)).rejects.toThrow(
      'PDF merge cancelled'
    );
  });

  it('reports an unreadable source file without returning partial output', async () => {
    const first = await createPdf([[100, 200]]);
    await expect(
      mergePdfFiles([
        new Blob([first as BlobPart], { type: 'application/pdf' }),
        new Blob(['not a PDF'], { type: 'application/pdf' })
      ])
    ).rejects.toThrow('PDF 2 could not be opened');
  });
});

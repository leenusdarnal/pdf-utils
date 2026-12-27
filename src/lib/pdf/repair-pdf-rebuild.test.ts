import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { rebuildPdfBytes } from './repair-pdf-rebuild';
import { PDF_REPAIR_LIMITS } from './repair-pdf-constants';

describe('rebuildPdfBytes', () => {
  it('rewrites a supported PDF and retains media/crop boxes and rotation', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    page.setCropBox(18, 24, 560, 730);
    page.setRotation(degrees(90));
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes);
    const outputPage = reopened.getPage(0);

    expect(result.pageCount).toBe(1);
    expect(outputPage.getMediaBox()).toMatchObject(page.getMediaBox());
    expect(outputPage.getCropBox()).toMatchObject(page.getCropBox());
    expect(outputPage.getRotation().angle).toBe(90);
  });


  it('preserves standard document information metadata during rebuild', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    source.setTitle('Original title');
    source.setAuthor('Original author');
    source.setSubject('Original subject');
    source.setKeywords(['original', 'metadata']);
    source.setCreator('Original creator');
    source.setProducer('Original producer');
    source.setCreationDate(new Date('2020-02-03T04:05:06.000Z'));
    source.setModificationDate(new Date('2021-03-04T05:06:07.000Z'));
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });

    expect(reopened.getTitle()).toBe('Original title');
    expect(reopened.getAuthor()).toBe('Original author');
    expect(reopened.getSubject()).toBe('Original subject');
    expect(reopened.getKeywords()).toBe('original metadata');
    expect(reopened.getCreator()).toBe('Original creator');
    expect(reopened.getProducer()).toBe('Original producer');
    const creationDate = reopened.getCreationDate();
    const modificationDate = reopened.getModificationDate();
    expect(creationDate?.toISOString()).toBe('2020-02-03T04:05:06.000Z');
    expect(modificationDate?.toISOString()).toBe('2021-03-04T05:06:07.000Z');
  });

  it('emits rebuild progress and refuses page counts above the safety limit', async () => {
    const source = await PDFDocument.create();
    for (let index = 0; index < PDF_REPAIR_LIMITS.maxPages + 1; index += 1) {
      source.addPage([100, 100]);
    }
    const sourceBytes = await source.save();
    const progress: number[] = [];

    await expect(
      rebuildPdfBytes(sourceBytes, (pageCount) => progress.push(pageCount))
    ).rejects.toThrow('supports up to 200 pages');
    expect(progress).toEqual([]);
  });

  it('rejects malformed input without producing output', async () => {
    await expect(rebuildPdfBytes(new Uint8Array([1, 2, 3]))).rejects.toThrow(
      'could not be parsed by the supported recovery engine'
    );
  });
});

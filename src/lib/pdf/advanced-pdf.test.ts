import {
  degrees,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  StandardFonts
} from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cropPdfPages,
  fillPdfForm,
  flattenPdfForms,
  inspectPdfFormFields,
  processPdfBatch,
  readPdfMetadata,
  replacePdfBookmarks,
  resizePdfPages,
  updatePdfMetadata
} from './advanced-pdf';

async function createPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const page = document.addPage([600, 800]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  page.setCropBox(20, 30, 540, 720);
  page.setRotation(degrees(90));
  page.drawText('Advanced PDF test content', { x: 80, y: 700, size: 14, font });
  return document.save();
}

describe('advanced PDF crop and resize', () => {
  it('maps visible crop margins through a 90-degree page rotation', async () => {
    const source = await createPdf();
    const output = await cropPdfPages(source, {
      top: 10,
      right: 5,
      bottom: 5,
      left: 10
    });
    const document = await PDFDocument.load(output);
    const crop = document.getPage(0).getCropBox();
    expect(crop.x).toBeCloseTo(74, 4);
    expect(crop.y).toBeCloseTo(102, 4);
    expect(crop.width).toBeCloseTo(459, 4);
    expect(crop.height).toBeCloseTo(612, 4);
    expect(document.getPage(0).getRotation().angle).toBe(90);
  });

  it('resizes rotated pages in the requested displayed orientation', async () => {
    const source = await createPdf();
    const output = await resizePdfPages(source, 'a4', 'portrait', 'contain');
    const document = await PDFDocument.load(output);
    const page = document.getPage(0);
    expect(page.getMediaBox().width).toBeCloseTo(841.89, 1);
    expect(page.getMediaBox().height).toBeCloseTo(595.28, 1);
    expect(page.getRotation().angle).toBe(90);
  });

  it('keeps non-zero media-box origins aligned with scaled content', async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([600, 800]);
    const font = await document.embedFont(StandardFonts.Helvetica);
    page.setMediaBox(50, 75, 600, 800);
    page.drawText('Origin must be preserved', { x: 70, y: 100, size: 12, font });
    const output = await resizePdfPages(await document.save(), 'a4', 'portrait', 'contain');
    const resized = await PDFDocument.load(output);
    const media = resized.getPage(0).getMediaBox();
    expect(media.x).toBeGreaterThan(0);
    expect(media.y).toBeGreaterThan(0);
    expect(media.width).toBeCloseTo(595.28, 1);
    expect(media.height).toBeCloseTo(841.89, 1);
  });

  it('rejects crop margins that leave no usable page area', async () => {
    await expect(
      cropPdfPages(await createPdf(), {
        top: 45,
        right: 45,
        bottom: 45,
        left: 45
      })
    ).rejects.toThrow(/too little printable area/);
  });
});

describe('form filling and flattening', () => {
  async function createFormPdf(): Promise<Uint8Array> {
    const document = await PDFDocument.create();
    const page = document.addPage();
    const form = document.getForm();
    form.createTextField('applicant.name').addToPage(page, {
      x: 40,
      y: 700,
      width: 220,
      height: 24
    });
    form.createCheckBox('applicant.confirmed').addToPage(page, {
      x: 40,
      y: 650,
      width: 16,
      height: 16
    });
    const delivery = form.createDropdown('applicant.delivery');
    delivery.addOptions(['Standard', 'Express']);
    delivery.addToPage(page, { x: 40, y: 600, width: 140, height: 22 });
    const contact = form.createRadioGroup('applicant.contact');
    contact.addOptionToPage('Email', page, { x: 40, y: 550, width: 16, height: 16 });
    contact.addOptionToPage('Phone', page, { x: 80, y: 550, width: 16, height: 16 });
    return document.save();
  }

  it('inspects and fills supported interactive fields', async () => {
    const source = await createFormPdf();
    const fields = await inspectPdfFormFields(source);
    expect(fields.map((field) => field.type)).toEqual([
      'PDFTextField',
      'PDFCheckBox',
      'PDFDropdown',
      'PDFRadioGroup'
    ]);
    expect(fields.find((field) => field.name === 'applicant.delivery')?.options).toEqual([
      'Standard',
      'Express'
    ]);
    expect(fields.find((field) => field.name === 'applicant.contact')?.options).toEqual([
      'Email',
      'Phone'
    ]);

    const output = await fillPdfForm(source, {
      'applicant.name': 'Ada Lovelace',
      'applicant.confirmed': true,
      'applicant.delivery': 'Express',
      'applicant.contact': 'Phone'
    });
    const document = await PDFDocument.load(output);
    expect(document.getForm().getTextField('applicant.name').getText()).toBe('Ada Lovelace');
    expect(document.getForm().getCheckBox('applicant.confirmed').isChecked()).toBe(true);
    expect(document.getForm().getDropdown('applicant.delivery').getSelected()).toEqual(['Express']);
    expect(document.getForm().getRadioGroup('applicant.contact').getSelected()).toBe('Phone');
  });

  it('detects and fills fields even when constructor names are minified', async () => {
    const source = await createFormPdf();
    const document = await PDFDocument.load(source);
    const prototype = Object.getPrototypeOf(
      document.getForm().getTextField('applicant.name')
    ) as object;
    const originalConstructor = Object.getOwnPropertyDescriptor(prototype, 'constructor');

    Object.defineProperty(prototype, 'constructor', {
      configurable: true,
      value: function MinifiedField() {}
    });

    try {
      const fields = await inspectPdfFormFields(source);
      expect(fields.find((field) => field.name === 'applicant.name')).toMatchObject({
        type: 'PDFTextField',
        editable: true,
        value: ''
      });

      const output = await fillPdfForm(source, { 'applicant.name': 'Ada Lovelace' });
      const filled = await PDFDocument.load(output, { updateMetadata: false });
      expect(filled.getForm().getTextField('applicant.name').getText()).toBe('Ada Lovelace');
    } finally {
      if (originalConstructor) {
        Object.defineProperty(prototype, 'constructor', originalConstructor);
      }
    }
  });

  it.each(['नमस्ते', 'Привет', '你好'])(
    'rejects form text that the current appearance font cannot render (%s)',
    async (text) => {
      const source = await createFormPdf();
      await expect(fillPdfForm(source, { 'applicant.name': text })).rejects.toThrow(
        /applicant\.name.*Devanagari and other unsupported non-Latin scripts are not yet supported/
      );
    }
  );

  it('reports the field name when a selected option is invalid', async () => {
    const source = await createFormPdf();
    await expect(fillPdfForm(source, { 'applicant.delivery': 'Overnight' })).rejects.toThrow(
      /applicant\.delivery.*Overnight/
    );
  });

  it('flattens only on explicit request', async () => {
    const source = await createFormPdf();
    const output = await fillPdfForm(source, { 'applicant.name': 'Ada' }, true);
    const document = await PDFDocument.load(output);
    expect(document.getForm().getFields()).toHaveLength(0);
    await expect(flattenPdfForms(source)).resolves.toBeInstanceOf(Uint8Array);
  });
});

describe('metadata and bookmarks', () => {
  it('reopens updated standard metadata fields', async () => {
    const output = await updatePdfMetadata(await createPdf(), {
      title: 'Test document',
      author: 'PDF Utils',
      subject: 'Metadata verification',
      keywords: 'test verification',
      language: 'en-GB'
    });
    await expect(readPdfMetadata(output)).resolves.toMatchObject({
      title: 'Test document',
      author: 'PDF Utils',
      subject: 'Metadata verification',
      keywords: 'test verification',
      language: 'en-GB'
    });
  });

  it('preserves original metadata during page transformations', async () => {
    const sourceDocument = await PDFDocument.load(await createPdf(), {
      updateMetadata: false
    });
    const originalDate = new Date('2020-01-02T03:04:05.000Z');
    sourceDocument.setTitle('Original document title');
    sourceDocument.setProducer('Original producer');
    sourceDocument.setModificationDate(originalDate);
    const source = await sourceDocument.save();

    const output = await cropPdfPages(source, {
      top: 1,
      right: 1,
      bottom: 1,
      left: 1
    });
    const result = await PDFDocument.load(output, { updateMetadata: false });

    expect(result.getTitle()).toBe('Original document title');
    expect(result.getProducer()).toBe('Original producer');
    expect(result.getModificationDate()?.toISOString()).toBe(originalDate.toISOString());
  });

  it('updates XMP fields while preserving unrelated packet properties', async () => {
    const source = await PDFDocument.load(await createPdf());
    const packet =
      '<?xml version="1.0"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:custom="https://example.test/ns/"><custom:Keep>preserve me</custom:Keep></rdf:Description></rdf:RDF></x:xmpmeta>';
    const stream = source.context.stream(packet, { Type: 'Metadata', Subtype: 'XML' });
    source.catalog.set(PDFName.of('Metadata'), source.context.register(stream));

    const output = await updatePdfMetadata(await source.save(), {
      title: 'Updated XMP title'
    });
    const reopened = await PDFDocument.load(output);
    const metadata = reopened.catalog.lookup(PDFName.of('Metadata')) as unknown as {
      contents: Uint8Array;
    };
    const xml = new TextDecoder().decode(metadata.contents);

    expect(xml).toContain('<dc:title>');
    expect(xml).toContain('Updated XMP title');
    expect(xml).toContain('<custom:Keep>preserve me</custom:Keep>');
  });

  it('writes page destinations for ordered top-level bookmarks', async () => {
    const output = await replacePdfBookmarks(await createPdf(), [
      { id: 'introduction', parentId: null, title: 'Introduction', pageNumber: 1 }
    ]);
    const document = await PDFDocument.load(output);
    const root = document.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    expect(root.lookup(PDFName.of('Count'), PDFNumber).asNumber()).toBe(1);
    expect(root.lookup(PDFName.of('First'))).toBeTruthy();
  });

  it('writes nested bookmark parent and child links with descendant counts', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    source.addPage([612, 792]);
    const output = await replacePdfBookmarks(await source.save(), [
      { id: 'chapter', parentId: null, title: 'Chapter', pageNumber: 1 },
      { id: 'section', parentId: 'chapter', title: 'Section', pageNumber: 2 }
    ]);
    const document = await PDFDocument.load(output);
    const root = document.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const chapter = root.lookup(PDFName.of('First'), PDFDict);
    expect(chapter.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Chapter');
    expect(chapter.lookup(PDFName.of('Count'), PDFNumber).asNumber()).toBe(1);
    const section = chapter.lookup(PDFName.of('First'), PDFDict);
    expect(section.lookup(PDFName.of('Title'), PDFHexString).decodeText()).toBe('Section');
    expect(section.get(PDFName.of('Parent'))?.toString()).toBe(
      root.get(PDFName.of('First'))?.toString()
    );
  });

  it('rejects cyclic bookmark hierarchies', async () => {
    await expect(
      replacePdfBookmarks(await createPdf(), [
        { id: 'first', parentId: 'second', title: 'First', pageNumber: 1 },
        { id: 'second', parentId: 'first', title: 'Second', pageNumber: 1 }
      ])
    ).rejects.toThrow('Bookmark hierarchy cannot contain a cycle.');
  });

  it('preserves the document PageMode when removing bookmarks', async () => {
    const withBookmark = await replacePdfBookmarks(await createPdf(), [
      { id: 'start', parentId: null, title: 'Start', pageNumber: 1 }
    ]);
    const document = await PDFDocument.load(withBookmark, { updateMetadata: false });
    document.catalog.set(PDFName.of('PageMode'), PDFName.of('FullScreen'));

    const output = await replacePdfBookmarks(await document.save(), []);
    const reopened = await PDFDocument.load(output, { updateMetadata: false });

    expect(reopened.catalog.get(PDFName.of('PageMode'))?.toString()).toBe(
      PDFName.of('FullScreen').toString()
    );
  });

  it('removes the outline tree when given an empty list', async () => {
    const withBookmark = await replacePdfBookmarks(await createPdf(), [
      { id: 'start', parentId: null, title: 'Start', pageNumber: 1 }
    ]);
    const output = await replacePdfBookmarks(withBookmark, []);
    const document = await PDFDocument.load(output);
    expect(document.catalog.has(PDFName.of('Outlines'))).toBe(false);
    expect(document.getPageCount()).toBe(1);
  });
});

describe('batch processing', () => {
  afterEach(() => {
    // Keep this suite deterministic and avoid retaining generated PDF data.
  });

  it('stops after the current file when an AbortSignal is triggered', async () => {
    const source = await createPdf();
    const controller = new AbortController();
    const processed: string[] = [];
    const results = await processPdfBatch(
      [
        { name: 'first.pdf', bytes: source },
        { name: 'second.pdf', bytes: source }
      ],
      async (bytes, file) => {
        processed.push(file.name);
        controller.abort();
        return bytes;
      },
      undefined,
      controller.signal
    );

    expect(processed).toEqual(['first.pdf']);
    expect(results.map((result) => result.name)).toEqual([]);
  });

  it('continues after a failed file and reports per-file progress', async () => {
    const source = await createPdf();
    const progress: string[] = [];
    const results = await processPdfBatch(
      [
        { name: 'good.pdf', bytes: source },
        { name: 'bad.pdf', bytes: new Uint8Array([1, 2, 3, 4]) },
        { name: 'also-good.pdf', bytes: source }
      ],
      async (bytes) => updatePdfMetadata(bytes, { title: 'Batch result' }),
      (_completed, _total, name) => progress.push(name)
    );

    expect(results.map((result) => result.error === null)).toEqual([true, false, true]);
    expect(progress).toEqual(['good.pdf', 'bad.pdf', 'also-good.pdf']);
    expect(results[0].bytes).toBeInstanceOf(Uint8Array);
    expect(results[1].error).toMatch(/readable PDF/);
  });

  it('processes a bounded mixed batch sequentially without mutating source bytes', async () => {
    const source = await createPdf();
    const original = source.slice();
    const files = Array.from({ length: 40 }, (_, index) => ({
      name: `batch-${String(index + 1).padStart(2, '0')}.pdf`,
      bytes: source
    }));
    const progress: Array<{ completed: number; total: number; name: string }> = [];
    let activeTransforms = 0;
    let maximumActiveTransforms = 0;

    const results = await processPdfBatch(
      files,
      async (bytes, file) => {
        activeTransforms += 1;
        maximumActiveTransforms = Math.max(maximumActiveTransforms, activeTransforms);
        const output = await updatePdfMetadata(bytes, { title: file.name });
        activeTransforms -= 1;
        return output;
      },
      (completed, total, name) => progress.push({ completed, total, name })
    );

    expect(results).toHaveLength(40);
    expect(
      results.every((result) => result.error === null && result.bytes instanceof Uint8Array)
    ).toBe(true);
    expect(maximumActiveTransforms).toBe(1);
    expect(progress).toHaveLength(40);
    expect(progress[0]).toEqual({ completed: 1, total: 40, name: 'batch-01.pdf' });
    expect(progress.at(-1)).toEqual({ completed: 40, total: 40, name: 'batch-40.pdf' });
    expect(source).toEqual(original);

    for (const [index, result] of results.entries()) {
      const output = await PDFDocument.load(result.bytes!);
      expect(output.getTitle()).toBe(files[index].name);
      expect(output.getPageCount()).toBe(1);
    }
  });

  it('rejects batches beyond the documented file-count limit before processing', async () => {
    const source = await createPdf();
    const files = Array.from({ length: 101 }, (_, index) => ({
      name: `too-many-${index}.pdf`,
      bytes: source
    }));
    let transformCalled = false;
    const transform = async (bytes: Uint8Array) => {
      transformCalled = true;
      return bytes;
    };

    await expect(processPdfBatch(files, transform)).rejects.toThrow(
      'Choose between 1 and 100 PDF files for a batch.'
    );
    expect(transformCalled).toBe(false);
  });
});

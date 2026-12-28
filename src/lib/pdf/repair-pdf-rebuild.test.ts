import { inflateSync } from 'node:zlib';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFStream,
  PDFString,
  degrees
} from 'pdf-lib';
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

  it('refuses a stream with an unsupported filter before rebuilding', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const stream = PDFRawStream.of(
      source.context.obj({ Filter: PDFName.of('UnsupportedRegressionFilter') }),
      new TextEncoder().encode('q Q')
    );
    page.node.set(PDFName.of('Contents'), source.context.register(stream));

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'unsupported stream filter: /UnsupportedRegressionFilter'
    );
  });

  it('refuses JavaScript actions instead of carrying executable content through rebuild', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('JavaScript'),
        JS: PDFString.of('app.alert("unsafe")')
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'unsafe active action (JavaScript)'
    );
  });

  it('refuses Launch actions instead of retaining external application execution', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('Launch'),
        F: PDFString.of('external-program')
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'unsafe active action (Launch)'
    );
  });

  it.each([
    'GoToR',
    'GoToE',
    'SubmitForm',
    'ResetForm',
    'ImportData',
    'SetOCGState',
    'Rendition',
    'Movie',
    'Sound',
    'Hide',
    'Thread',
    'Trans',
    'GoTo3DView',
    'RichMediaExecute',
    'Named',
    'CustomVendorAction'
  ])('refuses unsupported active action type %s', async (actionName) => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of(actionName)
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      `unsupported or unsafe active action (${actionName})`
    );
  });

  it.each([
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,not-safe',
    '../relative-target.pdf'
  ])('refuses URI action target %s', async (target) => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('URI'),
        URI: PDFString.of(target)
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'URI (only absolute HTTP(S) links are supported)'
    );
  });

  it.each([
    'http://user:password@example.com/document',
    'https://example.com:443@attacker.example/document'
  ])('refuses HTTP(S) URI targets with embedded credentials: %s', async (target) => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('URI'),
        URI: PDFString.of(target)
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'URI (only absolute HTTP(S) links are supported)'
    );
  });

  it('refuses URI actions with missing or non-string targets', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('URI'),
        URI: PDFName.of('NotAString')
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'URI (only absolute HTTP(S) links are supported)'
    );
  });

  it('refuses GoTo actions with malformed destination arrays', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const destination = PDFArray.withContext(source.context);
    destination.push(page.ref);
    destination.push(PDFString.of('Fit'));
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('GoTo'),
        D: destination
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'GoTo (invalid or missing destination)'
    );
  });

  it('refuses direct OpenAction destinations without a valid page reference', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const destination = PDFArray.withContext(source.context);
    destination.push(PDFString.of('not-a-page'));
    destination.push(PDFName.of('Fit'));
    source.catalog.set(PDFName.of('OpenAction'), destination);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'malformed GoTo destination'
    );
  });

  it('refuses GoTo destinations with invalid fit-mode operand counts', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const destination = PDFArray.withContext(source.context);
    destination.push(page.ref);
    destination.push(PDFName.of('Fit'));
    destination.push(source.context.obj(12));
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('GoTo'),
        D: destination
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), action);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'GoTo (invalid or missing destination)'
    );
  });

  it('allows internal GoTo and absolute HTTP(S) link actions', async () => {
    const source = await PDFDocument.create();
    const firstPage = source.addPage([612, 792]);
    const secondPage = source.addPage([612, 792]);
    const context = source.context;

    const destination = PDFArray.withContext(context);
    destination.push(secondPage.ref);
    destination.push(PDFName.of('Fit'));
    const goToAction = context.register(
      context.obj({
        S: PDFName.of('GoTo'),
        D: destination
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), goToAction);

    const uriAction = context.register(
      context.obj({
        S: PDFName.of('URI'),
        URI: PDFHexString.fromText('https://example.com/document')
      })
    );
    const linkAnnotation = context.register(
      context.obj({
        Type: PDFName.of('Annot'),
        Subtype: PDFName.of('Link'),
        Rect: context.obj([0, 0, 100, 20]),
        A: uriAction
      })
    );
    const annotations = PDFArray.withContext(context);
    annotations.push(linkAnnotation);
    firstPage.node.set(PDFName.of('Annots'), annotations);

    const result = await rebuildPdfBytes(await source.save());

    expect(result.pageCount).toBe(2);
    const reopened = await PDFDocument.load(result.bytes);
    expect(reopened.getPageCount()).toBe(2);
  });

  it('finds unsafe actions nested in a page additional-action dictionary', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const action = source.context.register(
      source.context.obj({
        S: PDFName.of('SubmitForm'),
        F: PDFString.of('https://example.com/submit')
      })
    );
    const additionalActions = source.context.register(
      source.context.obj({
        E: action
      })
    );
    page.node.set(PDFName.of('AA'), additionalActions);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'unsupported or unsafe active action (SubmitForm)'
    );
  });

  it('allows a direct destination array in the catalog OpenAction entry', async () => {
    const source = await PDFDocument.create();
    const firstPage = source.addPage([612, 792]);
    source.addPage([612, 792]);
    const destination = PDFArray.withContext(source.context);
    destination.push(firstPage.ref);
    destination.push(PDFName.of('Fit'));
    source.catalog.set(PDFName.of('OpenAction'), destination);

    const result = await rebuildPdfBytes(await source.save());

    expect(result.pageCount).toBe(2);
  });

  it('checks every action in a chained Next action sequence', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const destination = PDFArray.withContext(source.context);
    destination.push(page.ref);
    destination.push(PDFName.of('Fit'));
    const launchAction = source.context.register(
      source.context.obj({
        S: PDFName.of('Launch'),
        F: PDFString.of('external-program')
      })
    );
    const goToAction = source.context.register(
      source.context.obj({
        S: PDFName.of('GoTo'),
        D: destination,
        Next: launchAction
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), goToAction);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'unsupported or unsafe active action (Launch)'
    );
  });

  it('refuses malformed action dictionaries without an action type', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const malformedAction = source.context.register(
      source.context.obj({
        Type: PDFName.of('Action'),
        URI: PDFString.of('https://example.com')
      })
    );
    source.catalog.set(PDFName.of('OpenAction'), malformedAction);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'malformed action dictionary'
    );
  });

  it('refuses signed PDFs because rebuilding invalidates their signature byte ranges', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const signature = source.context.register(
      source.context.obj({
        Type: PDFName.of('Sig'),
        ByteRange: [0, 100, 200, 300]
      })
    );
    const permissions = source.context.register(source.context.obj({ DocMDP: signature }));
    source.catalog.set(PDFName.of('Perms'), permissions);

    await expect(rebuildPdfBytes(await source.save())).rejects.toThrow(
      'digital signature that rebuilding would invalidate'
    );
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

  it('preserves the XMP metadata stream byte-for-byte', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const xmp = new TextEncoder().encode(
      '<?xpacket begin="﻿"?>' +
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">' +
        '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
        '<rdf:Description rdf:about=""><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Original XMP title</dc:title></rdf:Description>' +
        '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>'
    );
    const metadataStream = PDFRawStream.of(
      source.context.obj({ Type: 'Metadata', Subtype: 'XML' }),
      xmp
    );
    source.catalog.set(PDFName.of('Metadata'), source.context.register(metadataStream));
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltMetadata = reopened.catalog.lookup(PDFName.of('Metadata'), PDFStream);

    expect(Array.from(rebuiltMetadata.getContents())).toEqual(Array.from(xmp));
    expect(rebuiltMetadata.dict.toString()).toContain('/Subtype /XML');
  });

  it('preserves AcroForm field values and widgets during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const form = source.getForm();
    const field = form.createTextField('Customer.Name');
    field.setText('Ada Lovelace');
    field.addToPage(page, { x: 72, y: 640, width: 220, height: 28 });
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltForm = reopened.getForm();
    const rebuiltField = rebuiltForm.getTextField('Customer.Name');

    expect(rebuiltForm.getFields().map((item) => item.getName())).toEqual(['Customer.Name']);
    expect(rebuiltField.getText()).toBe('Ada Lovelace');
    expect(reopened.getPage(0).node.Annots()?.size()).toBe(1);
  });

  it('preserves checkbox state and its widget during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const checkbox = source.getForm().createCheckBox('Preferences.EmailUpdates');
    checkbox.check();
    checkbox.addToPage(page, { x: 72, y: 640, width: 18, height: 18 });
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltCheckbox = reopened.getForm().getCheckBox('Preferences.EmailUpdates');

    expect(rebuiltCheckbox.isChecked()).toBe(true);
    expect(reopened.getPage(0).node.Annots()?.size()).toBe(1);
  });

  it('preserves radio-group selection and all option widgets during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const radioGroup = source.getForm().createRadioGroup('Preferences.Delivery');
    radioGroup.addOptionToPage('Email', page, { x: 72, y: 640, width: 18, height: 18 });
    radioGroup.addOptionToPage('SMS', page, { x: 108, y: 640, width: 18, height: 18 });
    radioGroup.select('SMS');
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltRadioGroup = reopened.getForm().getRadioGroup('Preferences.Delivery');

    expect(rebuiltRadioGroup.getOptions()).toEqual(['Email', 'SMS']);
    expect(rebuiltRadioGroup.getSelected()).toBe('SMS');
    expect(reopened.getPage(0).node.Annots()?.size()).toBe(2);
  });

  it('preserves dropdown options and selected value during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const dropdown = source.getForm().createDropdown('Preferences.Color');
    dropdown.addOptions(['Blue', 'Green', 'Red']);
    dropdown.select('Green');
    dropdown.addToPage(page, { x: 72, y: 640, width: 180, height: 24 });
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltDropdown = reopened.getForm().getDropdown('Preferences.Color');

    expect(rebuiltDropdown.getOptions()).toEqual(['Blue', 'Green', 'Red']);
    expect(rebuiltDropdown.getSelected()).toEqual(['Green']);
    expect(reopened.getPage(0).node.Annots()?.size()).toBe(1);
  });

  it('preserves a page hyperlink annotation and its URI action during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const link = source.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [24, 24, 220, 48],
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of('https://example.com/repair-preservation')
      }
    });
    page.node.addAnnot(source.context.register(link));
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const annotations = reopened.getPage(0).node.Annots();

    expect(annotations?.size()).toBe(1);
    const annotationRef = annotations?.get(0);
    const annotation = reopened.context.lookup(annotationRef);
    expect(annotation?.toString()).toContain('/Subtype /Link');
    expect(annotation?.toString()).toContain('https://example.com/repair-preservation');
  });

  it('preserves embedded file attachments and their bytes during rebuild', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const attachmentBytes = new TextEncoder().encode('Repair attachment preservation fixture');
    await source.attach(attachmentBytes, 'notes.txt', {
      mimeType: 'text/plain',
      description: 'Repair preservation fixture'
    });
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const names = reopened.catalog.lookup(PDFName.of('Names'), PDFDict);
    const embeddedFiles = names.lookup(PDFName.of('EmbeddedFiles'), PDFDict);
    const nameEntries = embeddedFiles.lookup(PDFName.of('Names'), PDFArray);
    const fileName = nameEntries.lookup(0, PDFHexString);
    const fileSpec = reopened.context.lookup(nameEntries.get(1), PDFDict);
    const embeddedFileDictionary = fileSpec.lookup(PDFName.of('EF'), PDFDict);
    const embeddedFileStream = embeddedFileDictionary.lookup(PDFName.of('F'), PDFStream);

    expect(fileName.decodeText()).toBe('notes.txt');
    expect(Array.from(inflateSync(embeddedFileStream.getContents()))).toEqual(
      Array.from(attachmentBytes)
    );
  });

  it('preserves named destinations during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const destination = source.context.obj([page.ref, PDFName.of('Fit')]);
    const destinationTree = source.context.obj({
      Names: [PDFString.of('chapter-one'), destination]
    });
    const namesDictionary = source.context.obj({ Dests: destinationTree });
    source.catalog.set(PDFName.of('Names'), source.context.register(namesDictionary));
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltNames = reopened.catalog.lookup(PDFName.of('Names'), PDFDict);
    const rebuiltDestinationTree = rebuiltNames.lookup(PDFName.of('Dests'), PDFDict);
    const destinationEntries = rebuiltDestinationTree.lookup(PDFName.of('Names'), PDFArray);
    const destinationName = destinationEntries.lookup(0, PDFString);
    const rebuiltDestination = reopened.context.lookup(destinationEntries.get(1), PDFArray);

    expect(destinationName.decodeText()).toBe('chapter-one');
    expect(rebuiltDestination.get(0).toString()).toBe(reopened.getPage(0).ref.toString());
    expect(rebuiltDestination.get(1).toString()).toBe('/Fit');
  });

  it('preserves a basic outline entry during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const outlineRoot = source.context.obj({ Type: 'Outlines', Count: 1 });
    const outlineRootRef = source.context.register(outlineRoot);
    const destination = source.context.obj([page.ref, PDFName.of('Fit')]);
    const outlineItem = source.context.obj({
      Title: PDFString.of('Chapter One'),
      Parent: outlineRootRef,
      Dest: destination
    });
    const outlineItemRef = source.context.register(outlineItem);
    outlineRoot.set(PDFName.of('First'), outlineItemRef);
    outlineRoot.set(PDFName.of('Last'), outlineItemRef);
    source.catalog.set(PDFName.of('Outlines'), outlineRootRef);
    const sourceBytes = await source.save();

    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltOutlineRoot = reopened.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const firstItem = reopened.context.lookup(rebuiltOutlineRoot.get(PDFName.of('First')), PDFDict);
    const rebuiltDestination = reopened.context.lookup(firstItem.get(PDFName.of('Dest')), PDFArray);

    expect(firstItem.lookup(PDFName.of('Title'), PDFString).decodeText()).toBe('Chapter One');
    expect(rebuiltDestination.get(0).toString()).toBe(reopened.getPage(0).ref.toString());
    expect(rebuiltDestination.get(1).toString()).toBe('/Fit');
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

  it('preserves nested outline hierarchy and collapsed state during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const outlineRoot = source.context.obj({ Type: 'Outlines', Count: 1 });
    const outlineRootRef = source.context.register(outlineRoot);
    const parentItem = source.context.obj({
      Title: PDFString.of('Part One'),
      Parent: outlineRootRef,
      Count: -1
    });
    const parentItemRef = source.context.register(parentItem);
    const childItem = source.context.obj({
      Title: PDFString.of('Section One'),
      Parent: parentItemRef,
      Dest: source.context.obj([page.ref, PDFName.of('Fit')])
    });
    const childItemRef = source.context.register(childItem);

    outlineRoot.set(PDFName.of('First'), parentItemRef);
    outlineRoot.set(PDFName.of('Last'), parentItemRef);
    parentItem.set(PDFName.of('First'), childItemRef);
    parentItem.set(PDFName.of('Last'), childItemRef);
    source.catalog.set(PDFName.of('Outlines'), outlineRootRef);

    const sourceBytes = await source.save();
    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltRoot = reopened.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const rebuiltParent = reopened.context.lookup(rebuiltRoot.get(PDFName.of('First')), PDFDict);
    const rebuiltChild = reopened.context.lookup(rebuiltParent.get(PDFName.of('First')), PDFDict);
    const rebuiltDestination = reopened.context.lookup(
      rebuiltChild.get(PDFName.of('Dest')),
      PDFArray
    );

    expect(rebuiltParent.lookup(PDFName.of('Title'), PDFString).decodeText()).toBe('Part One');
    expect(rebuiltParent.get(PDFName.of('Count'))?.toString()).toBe('-1');
    expect(rebuiltChild.lookup(PDFName.of('Title'), PDFString).decodeText()).toBe('Section One');
    expect(rebuiltChild.get(PDFName.of('Parent'))?.toString()).toBe(
      rebuiltRoot.get(PDFName.of('First'))?.toString()
    );
    expect(rebuiltDestination.get(0).toString()).toBe(reopened.getPage(0).ref.toString());
    expect(rebuiltDestination.get(1).toString()).toBe('/Fit');
  });

  it('preserves common non-link annotation subtypes and payloads during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const annotationRecords = [
      source.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [12, 12, 44, 44],
        Contents: PDFString.of('Review note'),
        Name: 'Comment',
        Open: true
      }),
      source.context.obj({
        Type: 'Annot',
        Subtype: 'Highlight',
        Rect: [48, 102, 170, 120],
        QuadPoints: [48, 120, 170, 120, 48, 102, 170, 102],
        Contents: PDFString.of('Highlighted passage'),
        C: [1, 1, 0]
      }),
      source.context.obj({
        Type: 'Annot',
        Subtype: 'FreeText',
        Rect: [180, 102, 320, 140],
        Contents: PDFString.of('Free text comment'),
        DA: PDFString.of('/Helv 10 Tf 0 g'),
        Q: 0
      }),
      source.context.obj({
        Type: 'Annot',
        Subtype: 'Ink',
        Rect: [20, 170, 100, 210],
        InkList: [[20, 180, 45, 205, 70, 190]],
        BS: { W: 2, S: 'S' },
        Contents: PDFString.of('Ink strokes')
      }),
      source.context.obj({
        Type: 'Annot',
        Subtype: 'Stamp',
        Rect: [120, 170, 220, 210],
        Name: 'Approved',
        Contents: PDFString.of('Approved stamp')
      })
    ];
    for (const annotation of annotationRecords) {
      page.node.addAnnot(source.context.register(annotation));
    }

    const sourceBytes = await source.save();
    const result = await rebuildPdfBytes(sourceBytes);
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const annotations = reopened.getPage(0).node.Annots();

    expect(annotations?.size()).toBe(5);
    const rebuilt = Array.from({ length: 5 }, (_, index) =>
      reopened.context.lookup(annotations!.get(index), PDFDict)
    );
    const rebuiltSubtypes = rebuilt.map((annotation) =>
      annotation.get(PDFName.of('Subtype'))?.toString()
    );
    expect(rebuiltSubtypes).toEqual(['/Text', '/Highlight', '/FreeText', '/Ink', '/Stamp']);

    expect(rebuilt[0].lookup(PDFName.of('Contents'), PDFString).decodeText()).toBe('Review note');
    expect(rebuilt[0].lookup(PDFName.of('Name'), PDFName).toString()).toBe('/Comment');
    expect(rebuilt[1].lookup(PDFName.of('Contents'), PDFString).decodeText()).toBe(
      'Highlighted passage'
    );
    expect(rebuilt[1].lookup(PDFName.of('QuadPoints'), PDFArray).size()).toBe(8);
    expect(rebuilt[2].lookup(PDFName.of('Contents'), PDFString).decodeText()).toBe(
      'Free text comment'
    );
    expect(rebuilt[2].lookup(PDFName.of('DA'), PDFString).decodeText()).toBe('/Helv 10 Tf 0 g');
    expect(rebuilt[3].lookup(PDFName.of('Contents'), PDFString).decodeText()).toBe('Ink strokes');
    expect(rebuilt[3].get(PDFName.of('InkList'))?.toString()).toContain('20 180 45 205 70 190');
    expect(rebuilt[4].lookup(PDFName.of('Name'), PDFName).toString()).toBe('/Approved');
    expect(rebuilt[4].lookup(PDFName.of('Contents'), PDFString).decodeText()).toBe(
      'Approved stamp'
    );
  });

  it('preserves popup relationships and annotation appearance streams during rebuild', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([612, 792]);
    const note = source.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [12, 12, 44, 44],
      Contents: PDFString.of('Review note')
    });
    const noteRef = source.context.register(note);
    const popup = source.context.obj({
      Type: 'Annot',
      Subtype: 'Popup',
      Rect: [48, 12, 180, 110],
      Parent: noteRef,
      Open: true
    });
    const popupRef = source.context.register(popup);
    note.set(PDFName.of('Popup'), popupRef);

    const appearanceBytes = new TextEncoder().encode('q 1 0 0 rg 0 0 100 40 re f Q');
    const appearanceStream = PDFRawStream.of(
      source.context.obj({
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 100, 40],
        Resources: {}
      }),
      appearanceBytes
    );
    const appearanceRef = source.context.register(appearanceStream);
    const stamp = source.context.obj({
      Type: 'Annot',
      Subtype: 'Stamp',
      Rect: [120, 170, 220, 210],
      Name: 'Approved',
      Contents: PDFString.of('Approved stamp'),
      AP: { N: appearanceRef }
    });
    const stampRef = source.context.register(stamp);

    page.node.addAnnot(noteRef);
    page.node.addAnnot(popupRef);
    page.node.addAnnot(stampRef);

    const result = await rebuildPdfBytes(await source.save());
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const annotations = reopened.getPage(0).node.Annots();

    expect(annotations?.size()).toBe(3);
    const noteRefAfter = annotations!.get(0);
    const popupRefAfter = annotations!.get(1);
    const stampRefAfter = annotations!.get(2);
    const rebuiltNote = reopened.context.lookup(noteRefAfter, PDFDict);
    const rebuiltPopup = reopened.context.lookup(popupRefAfter, PDFDict);
    const rebuiltStamp = reopened.context.lookup(stampRefAfter, PDFDict);

    expect(rebuiltNote.get(PDFName.of('Popup'))?.toString()).toBe(popupRefAfter.toString());
    expect(rebuiltPopup.get(PDFName.of('Parent'))?.toString()).toBe(noteRefAfter.toString());
    expect(rebuiltPopup.lookup(PDFName.of('Subtype'), PDFName).toString()).toBe('/Popup');

    const appearanceDictionary = rebuiltStamp.lookup(PDFName.of('AP'), PDFDict);
    const rebuiltAppearance = reopened.context.lookup(
      appearanceDictionary.get(PDFName.of('N')),
      PDFStream
    );
    expect(rebuiltAppearance.dict.lookup(PDFName.of('Subtype'), PDFName).toString()).toBe('/Form');
    expect(Array.from(rebuiltAppearance.getContents())).toEqual(Array.from(appearanceBytes));
  });

  it('preserves a basic XFA packet stream byte-for-byte during rebuild', async () => {
    const source = await PDFDocument.create();
    source.addPage([612, 792]);
    const xfaBytes = new TextEncoder().encode(
      '<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">' +
        '<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">' +
        '<subform name="form"/></template></xdp:xdp>'
    );
    const xfaStream = PDFRawStream.of(source.context.obj({}), xfaBytes);
    const xfaRef = source.context.register(xfaStream);
    const acroForm = source.context.obj({ Fields: [], XFA: xfaRef });
    source.catalog.set(PDFName.of('AcroForm'), source.context.register(acroForm));

    const result = await rebuildPdfBytes(await source.save());
    const reopened = await PDFDocument.load(result.bytes, { updateMetadata: false });
    const rebuiltAcroForm = reopened.catalog.lookup(PDFName.of('AcroForm'), PDFDict);
    const rebuiltXfa = reopened.context.lookup(rebuiltAcroForm.get(PDFName.of('XFA')), PDFStream);

    expect(Array.from(rebuiltXfa.getContents())).toEqual(Array.from(xfaBytes));
  });
});

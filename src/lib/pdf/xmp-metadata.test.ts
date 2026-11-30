import { describe, expect, it } from 'vitest';
import { updateXmpMetadataXml } from './xmp-metadata';

const source = `<?xml version="1.0"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:custom="https://example.test/ns/">
      <custom:Keep>preserve me</custom:Keep>
      <dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">
        <rdf:Alt><rdf:li xml:lang="x-default">Old title</rdf:li></rdf:Alt>
      </dc:title>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>`;

describe('updateXmpMetadataXml', () => {
  it('updates supported properties and preserves unrelated XMP properties', () => {
    const result = updateXmpMetadataXml(source, {
      title: 'A & B',
      author: 'Ada Lovelace',
      subject: 'Document details',
      keywords: 'alpha, beta',
      creator: 'PDF Utils',
      producer: 'PDF Utils',
      language: 'en-GB'
    });

    expect(result).toContain('<dc:title>');
    expect(result).toContain('A &amp; B');
    expect(result).toContain('<dc:creator>');
    expect(result).toContain('Ada Lovelace');
    expect(result).toContain('<pdf:Keywords>alpha, beta</pdf:Keywords>');
    expect(result).toContain('<xmp:CreatorTool>PDF Utils</xmp:CreatorTool>');
    expect(result).toContain('<pdf:Producer>PDF Utils</pdf:Producer>');
    expect(result).toContain('<dc:language>');
    expect(result).toContain('<custom:Keep>preserve me</custom:Keep>');
  });

  it('removes XML 1.0 forbidden control characters while preserving valid Unicode', () => {
    const result = updateXmpMetadataXml(null, {
      title: 'A\\u0000B\\u0001C\\tD\\n😀'
    });

    expect(result).toContain('AB\\tD\\n😀');
    expect(result).not.toContain('\\u0000');
    expect(result).not.toContain('\\u0001');
  });

  it('creates a standards-based XMP packet when none exists', () => {
    const result = updateXmpMetadataXml(null, { title: 'New document' });
    expect(result).toContain('<x:xmpmeta');
    expect(result).toContain('<rdf:RDF');
    expect(result).toContain('<dc:title>');
    expect(result).toContain('New document');
  });

  it('rejects malformed metadata instead of replacing it', () => {
    expect(() => updateXmpMetadataXml('<not-xmp/>', { title: 'New' })).toThrow(
      'malformed or unsupported'
    );
  });

  it('rejects duplicate properties rather than creating ambiguous metadata', () => {
    const duplicate = source.replace(
      '</rdf:Description>',
      '<dc:title>Second title</dc:title></rdf:Description>'
    );
    expect(() => updateXmpMetadataXml(duplicate, { title: 'New' })).toThrow('duplicate dc:title');
  });

  it('enforces a bounded XMP packet size', () => {
    expect(() => updateXmpMetadataXml('x'.repeat(1024 * 1024 + 1), {})).toThrow(
      '1 MB editing limit'
    );
  });
});

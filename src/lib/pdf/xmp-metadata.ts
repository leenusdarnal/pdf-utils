import type { PdfMetadata } from './advanced-pdf';

const XML_LIMIT = 1024 * 1024;

function escapeXml(value: string): string {
  const xmlSafeValue = Array.from(value)
    .filter((character) => {
      const codePoint = character.codePointAt(0)!;
      return (
        codePoint === 0x9 ||
        codePoint === 0xa ||
        codePoint === 0xd ||
        (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
        (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
        (codePoint >= 0x10000 && codePoint <= 0x10ffff)
      );
    })
    .join('');

  return xmlSafeValue
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function propertyXml(name: string, value: string, kind: 'text' | 'alt' | 'sequence'): string {
  const escaped = escapeXml(value);
  if (kind === 'alt') {
    return `<${name}><rdf:Alt><rdf:li xml:lang="x-default">${escaped}</rdf:li></rdf:Alt></${name}>`;
  }
  if (kind === 'sequence') {
    return `<${name}><rdf:Seq><rdf:li>${escaped}</rdf:li></rdf:Seq></${name}>`;
  }
  return `<${name}>${escaped}</${name}>`;
}

const FIELDS = [
  ['title', 'dc:title', 'alt'],
  ['author', 'dc:creator', 'sequence'],
  ['subject', 'dc:description', 'alt'],
  ['keywords', 'pdf:Keywords', 'text'],
  ['creator', 'xmp:CreatorTool', 'text'],
  ['producer', 'pdf:Producer', 'text'],
  ['language', 'dc:language', 'sequence']
] as const;

/**
 * Updates only the standard XMP properties managed by PDF Utils. Unknown
 * namespaces and properties remain untouched. Unsupported/malformed packets
 * are rejected rather than silently replaced or discarded.
 */
export function updateXmpMetadataXml(
  rawXml: string | null | undefined,
  metadata: Partial<PdfMetadata>
): string {
  if (rawXml && rawXml.length > XML_LIMIT) {
    throw new Error('The existing XMP metadata exceeds the 1 MB editing limit.');
  }

  let xml =
    rawXml?.trim() ||
    '<?xml version="1.0" encoding="UTF-8"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" /></rdf:RDF></x:xmpmeta>';

  if (!/<(?:[\w.-]+:)?xmpmeta\b/.test(xml) || !/<(?:[\w.-]+:)?RDF\b/.test(xml)) {
    throw new Error(
      'The existing XMP metadata is malformed or unsupported; it was not overwritten.'
    );
  }

  const description = /<rdf:Description\b[^>]*\/?\s*>/;
  const match = xml.match(description);
  if (!match) {
    const rdfClose = xml.match(/<\/rdf:RDF\s*>/);
    if (!rdfClose || rdfClose.index === undefined) {
      throw new Error(
        'The existing XMP metadata is malformed or unsupported; it was not overwritten.'
      );
    }
    const node =
      '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"></rdf:Description>';
    xml = xml.slice(0, rdfClose.index) + node + xml.slice(rdfClose.index);
  } else {
    const tag = match[0];
    const additions = [
      ['dc', 'http://purl.org/dc/elements/1.1/'],
      ['pdf', 'http://ns.adobe.com/pdf/1.3/'],
      ['xmp', 'http://ns.adobe.com/xap/1.0/']
    ] as const;
    let updatedTag = tag;
    for (const [prefix, uri] of additions) {
      if (!new RegExp('xmlns:' + prefix + '\\s*=').test(updatedTag)) {
        updatedTag = updatedTag.replace(/\s*\/?\s*>$/, ` xmlns:${prefix}="${uri}"$&`);
      }
    }
    xml = xml.replace(tag, updatedTag);
    if (/\/>$/.test(updatedTag)) {
      xml = xml.replace(updatedTag, updatedTag.replace(/\s*\/>$/, '>') + '</rdf:Description>');
    }
  }

  for (const [key, name, kind] of FIELDS) {
    const value = metadata[key];
    if (typeof value !== 'string') continue;
    const limit = key === 'subject' || key === 'keywords' ? 500 : key === 'language' ? 35 : 200;
    const replacement = propertyXml(name, value.trim().slice(0, limit), kind);
    const property = new RegExp(
      `<${name}\\b[^>]*>[\\s\\S]*?<\\/${name}\\s*>|<${name}\\b[^>]*/>`,
      'g'
    );
    const matches = xml.match(property) ?? [];
    if (matches.length > 1) {
      throw new Error(
        `The existing XMP metadata contains duplicate ${name} properties and was not overwritten.`
      );
    }
    if (matches.length === 1) {
      xml = xml.replace(property, replacement);
    } else {
      const close = xml.indexOf('</rdf:Description>');
      if (close < 0) {
        throw new Error(
          'The existing XMP metadata is malformed or unsupported; it was not overwritten.'
        );
      }
      xml = xml.slice(0, close) + replacement + xml.slice(close);
    }
  }

  return xml;
}

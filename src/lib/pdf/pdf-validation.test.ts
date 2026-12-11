import { describe, expect, it } from 'vitest';
import { validatePdfInput } from './pdf-validation';

const validPdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj');

describe('validatePdfInput', () => {
  it('accepts a PDF signature within the first 1024 bytes', () => {
    const bytes = new Uint8Array(1024 + validPdf.length);
    bytes.set(validPdf, 512);
    expect(() => validatePdfInput(bytes, 2048)).not.toThrow();
  });

  it('rejects non-byte input and undersized input', () => {
    expect(() => validatePdfInput('not bytes' as unknown as Uint8Array)).toThrow(
      'Choose a readable PDF document.'
    );
    expect(() => validatePdfInput(new Uint8Array(7))).toThrow('Choose a readable PDF document.');
  });

  it('rejects data without a PDF signature', () => {
    expect(() => validatePdfInput(new TextEncoder().encode('not a document'))).toThrow(
      'Choose a readable PDF document.'
    );
  });

  it('enforces the caller-provided size limit', () => {
    const oversizedPdf = new Uint8Array(1024 * 1024 + 1);
    oversizedPdf.set(validPdf);
    expect(() => validatePdfInput(oversizedPdf, 1024 * 1024)).toThrow(
      'This tool supports PDFs up to 1 MB.'
    );
  });

  it('accepts a PDF exactly equal to the caller-provided size limit', () => {
    expect(() => validatePdfInput(validPdf, validPdf.length)).not.toThrow();
  });

  it.each([
    ['NaN', Number.NaN],
    ['positive infinity', Number.POSITIVE_INFINITY],
    ['negative infinity', Number.NEGATIVE_INFINITY],
    ['zero', 0],
    ['a negative value', -1],
    ['a fractional value', 1.5],
    ['an unsafe integer', Number.MAX_SAFE_INTEGER + 1]
  ])('rejects %s as a size limit', (_description, maxBytes) => {
    expect(() => validatePdfInput(validPdf, maxBytes)).toThrow('Invalid PDF size limit.');
  });
});

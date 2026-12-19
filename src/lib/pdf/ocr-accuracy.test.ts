import { describe, expect, it } from 'vitest';
import { measureOcrAccuracy } from './ocr-accuracy';

describe('OCR accuracy metrics', () => {
  it('reports diplomatic and normalized rates separately', () => {
    const report = measureOcrAccuracy('The cafe—bird.', 'the cafe bird');

    expect(report.diplomatic.wordErrorRate).toBe(1.5);
    expect(report.diplomatic.characterErrorRate).toBeGreaterThan(0);
    expect(report.normalized.wordErrorRate).toBe(0);
    expect(report.normalized.characterErrorRate).toBe(0);
  });

  it('uses Unicode code points and NFKC compatibility normalization', () => {
    const report = measureOcrAccuracy('ﬁancée Æther', 'fiancée Æther');

    expect(report.normalized.characterErrorRate).toBe(0);
    expect(report.normalized.wordErrorRate).toBe(0);
    expect(report.diplomatic.characterErrorRate).toBeGreaterThan(0);
  });

  it('treats replacement characters in the reference as unknown glyphs for CER', () => {
    const report = measureOcrAccuracy('Birds �f Britain', 'Birds of Britain');

    expect(report.diplomatic.characterErrorRate).toBe(0);
    expect(report.normalized.characterErrorRate).toBe(0);
    expect(report.diplomatic.expectedCharacters).toBe(Array.from('Birds �f Britain').length);
  });

  it('handles empty references without returning NaN', () => {
    const report = measureOcrAccuracy('', 'recognized text');

    expect(report.diplomatic.characterErrorRate).toBe(0);
    expect(report.diplomatic.wordErrorRate).toBe(0);
    expect(Number.isNaN(report.normalized.characterErrorRate)).toBe(false);
  });
  it('penalizes reordered OCR lines and reports line segmentation sensitivity', () => {
    const ordered = measureOcrAccuracy('First line\\nSecond line', 'First line\\nSecond line');
    const reversed = measureOcrAccuracy('First line\\nSecond line', 'Second line\\nFirst line');
    const merged = measureOcrAccuracy('First line\\nSecond line', 'First line Second line');

    expect(ordered.lineSequenceErrorRate).toBe(0);
    expect(reversed.lineSequenceErrorRate).toBeGreaterThan(0);
    expect(merged.lineSequenceErrorRate).toBeGreaterThan(0);
  });

});

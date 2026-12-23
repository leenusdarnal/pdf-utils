import assert from 'node:assert/strict';
import test from 'node:test';
import {
  editDistance,
  normalizeText,
  percentile,
  scoreText,
  summarize
} from '../scripts/run-arabic-line-benchmark.mjs';
import {
  parseChecksums,
  parseJsonl,
  validateArchiveEntries
} from '../scripts/prepare-arabic-line-corpus.mjs';

test('edit distance counts Unicode code points rather than UTF-16 code units', () => {
  assert.equal(editDistance('كتاب', 'كتابة'), 1);
  assert.equal(editDistance('😀', ''), 1);
});

test('Arabic normalization collapses whitespace but preserves diacritics', () => {
  assert.equal(normalizeText('  السَّلَام   عليكم '), 'السَّلَام عليكم');
  const result = scoreText('بِ', 'ب');
  assert.equal(result.normalized.characterErrors, 1);
  assert.equal(result.normalized.characterErrorRate, 0.5);
});

test('identical Arabic recognition has zero CER and WER', () => {
  const result = scoreText('السَّلَام عليكم', 'السَّلَام عليكم');
  assert.equal(result.diplomatic.characterErrors, 0);
  assert.equal(result.normalized.characterErrorRate, 0);
  assert.equal(result.normalized.wordErrorRate, 0);
});

test('NFC and whitespace normalization do not remove punctuation or tatweel', () => {
  const reference = 'السَّلام، ـ عليكم';
  const prediction = 'السَّلام عليكم';
  const result = scoreText(reference, prediction);
  assert.ok(result.normalized.characterErrors > 0);
});

test('percentile uses the nearest-rank convention', () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 0.5), 3);
  assert.equal(percentile([5, 1, 3, 2, 4], 0.95), 5);
  assert.equal(percentile([], 0.95), null);
});

test('summary keeps corpus-weighted and per-line metrics distinct', () => {
  const records = [
    {
      image: 'one.png',
      elapsedMs: 10,
      error: null,
      prediction: 'سلام',
      metrics: scoreText('سلام', 'سلام')
    },
    {
      image: 'two.png',
      elapsedMs: 20,
      error: null,
      prediction: 'سلم',
      metrics: scoreText('سلام', 'سلم')
    }
  ];
  const result = summarize(records);
  assert.equal(result.lineCount, 2);
  assert.equal(result.failedLines, 0);
  assert.equal(result.corpusWeighted.normalizedCER.errorRate, 1 / 8);
  assert.equal(result.perLineNormalizedWER.worst.image, 'two.png');
  assert.equal(result.latencyMs.median, 10);
});

test('held-out JSONL parser enforces image and transcription fields', () => {
  const records = parseJsonl('{"image":"line-1.png","text":"سلام"}\n');
  assert.deepEqual(records, [{ image: 'line-1.png', text: 'سلام' }]);
  assert.throws(() => parseJsonl('{"image":"../line.png","text":"سلام"}'));
  assert.throws(() => parseJsonl('{"image":"line.png","text":""}'));
});

test('archive validator rejects traversal and duplicate image basenames', () => {
  const entries = validateArchiveEntries(['set-a/line-1.png', 'set-b/line-2.png']);
  assert.equal(entries.get('line-1.png'), 'set-a/line-1.png');
  assert.throws(() => validateArchiveEntries(['../../outside.png']));
  assert.throws(() => validateArchiveEntries(['set-a/line.png', 'set-b/line.png']));
});

test('publisher checksums require both pinned benchmark files', () => {
  const rows = [
    'e5836edf3bba4a4b49ed6cb2018cc08fcf0f026d48605fe14a329acf6fda3f75  images.zip',
    'c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d  real_holdout_test.jsonl'
  ].join('\n');
  const checksums = parseChecksums(rows);
  assert.equal(checksums.size, 2);
  assert.throws(() => parseChecksums('bad  images.zip'), /Invalid or duplicate/);
  assert.throws(
    () =>
      parseChecksums(
        'e5836edf3bba4a4b49ed6cb2018cc08fcf0f026d48605fe14a329acf6fda3f75  images.zip'
      ),
    /missing real_holdout_test.jsonl/
  );
});

import { createHash } from 'node:crypto';
import { compareRecords } from '../scripts/compare-arabic-line-results.mjs';

const COMPARISON_DOI = '10.5281/zenodo.21702529';
const COMPARISON_HOLDOUT_SHA = 'c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d';

function comparisonSha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function comparisonRecords() {
  return Array.from({ length: 1212 }, (_, index) => {
    const reference = 'سلام';
    const createProfile = () => ({
      referenceCharacters: 4,
      predictionCharacters: 4,
      characterErrors: 0,
      characterErrorRate: 0,
      referenceWords: 1,
      predictionWords: 1,
      wordErrors: 0,
      wordErrorRate: 0
    });
    return {
      datasetDoi: COMPARISON_DOI,
      lineIndex: index + 1,
      image: 'line-' + String(index + 1).padStart(4, '0') + '.png',
      imageSha256: comparisonSha256('image-' + (index + 1)),
      groundTruthSha256: comparisonSha256(reference),
      reference,
      prediction: reference,
      error: null,
      metrics: { diplomatic: createProfile(), normalized: createProfile() }
    };
  });
}

function comparisonSummary(name) {
  return {
    dataset: {
      doi: COMPARISON_DOI,
      holdoutSha256: COMPARISON_HOLDOUT_SHA,
      evaluatedLines: 1212
    },
    engine: {
      name,
      version: name === 'Tesseract.js' ? '7.0.0' : '7.2.0',
      model: name === 'Tesseract.js' ? 'ara' : 'PP-OCRv6-medium/multilingual',
      modelSha256: comparisonSha256(name)
    }
  };
}

test('Arabic engine comparison verifies all 1,212 image and transcription hashes', () => {
  const result = compareRecords(
    comparisonRecords(),
    comparisonRecords(),
    comparisonSummary('Tesseract.js'),
    comparisonSummary('Kraken')
  );
  assert.equal(result.dataset.lines, 1212);
  assert.equal(result.dataset.inputIdentityVerified, true);
  assert.equal(result.engines.tesseract.summary.corpusWeighted.normalizedCER.errorRate, 0);
  assert.equal(result.engines.kraken.summary.corpusWeighted.normalizedWER.errorRate, 0);
});

test('Arabic engine comparison rejects mismatched input pixels and inaccurate CER/WER fields', () => {
  const mismatched = comparisonRecords();
  mismatched[12].imageSha256 = comparisonSha256('different-source-image');
  assert.throws(
    () =>
      compareRecords(
        comparisonRecords(),
        mismatched,
        comparisonSummary('Tesseract.js'),
        comparisonSummary('Kraken')
      ),
    /identical inputs/
  );

  const inaccurate = comparisonRecords();
  inaccurate[50].metrics.normalized.characterErrors = 1;
  assert.throws(
    () =>
      compareRecords(
        inaccurate,
        comparisonRecords(),
        comparisonSummary('Tesseract.js'),
        comparisonSummary('Kraken')
      ),
    /inconsistent normalized.characterErrors/
  );
});

test('Arabic engine comparison rejects incomplete or incorrectly pinned holdouts', () => {
  assert.throws(
    () =>
      compareRecords(
        comparisonRecords().slice(0, 1211),
        comparisonRecords(),
        comparisonSummary('Tesseract.js'),
        comparisonSummary('Kraken')
      ),
    /all 1,212/
  );
  const invalidSummary = comparisonSummary('Tesseract.js');
  invalidSummary.dataset.holdoutSha256 = '0'.repeat(64);
  assert.throws(
    () =>
      compareRecords(
        comparisonRecords(),
        comparisonRecords(),
        invalidSummary,
        comparisonSummary('Kraken')
      ),
    /holdout SHA-256/
  );
});

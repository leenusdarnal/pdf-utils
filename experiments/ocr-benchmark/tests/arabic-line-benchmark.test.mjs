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
  ].join('\\n');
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

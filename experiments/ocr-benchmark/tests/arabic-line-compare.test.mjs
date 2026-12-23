import assert from 'node:assert/strict';
import test from 'node:test';
import { compareRecords } from '../scripts/compare-arabic-line-results.mjs';

function record(engine, image, reference, prediction) {
  const referenceCharacters = Array.from(reference);
  const predictionCharacters = Array.from(prediction);
  const referenceWords = reference.split(/\s+/u).filter(Boolean);
  const predictionWords = prediction.split(/\s+/u).filter(Boolean);
  const characterErrors = reference === prediction ? 0 : 1;
  const wordErrors = reference === prediction ? 0 : 1;
  return {
    engine,
    engineVersion: engine === 'tesseract-js' ? '7.0.0' : '7.2.0',
    model: engine === 'tesseract-js' ? 'ara-traineddata' : 'PP-OCRv6',
    modelSha256: 'a'.repeat(64),
    image,
    imageSha256: 'b'.repeat(64),
    groundTruthSha256: 'c'.repeat(64),
    reference,
    prediction,
    error: null,
    metrics: {
      normalized: {
        wordErrors,
        referenceWords: referenceWords.length,
        wordErrorRate: referenceWords.length ? wordErrors / referenceWords.length : null,
        characterErrors,
        referenceCharacters: referenceCharacters.length,
        characterErrorRate: referenceCharacters.length
          ? characterErrors / referenceCharacters.length
          : null
      }
    }
  };
}

test('Arabic comparison requires identical 1,212-line image and ground-truth inputs', () => {
  const left = Array.from({ length: 1212 }, (_, index) =>
    record('tesseract-js', 'line-' + index + '.png', 'سلام', 'سلام')
  );
  const right = Array.from({ length: 1212 }, (_, index) =>
    record('kraken', 'line-' + index + '.png', 'سلام', 'سلم')
  );
  const result = compareRecords(left, right);
  assert.equal(result.dataset.inputIdentityVerified, true);
  assert.equal(result.engines.tesseract.summary.weightedNormalizedCER, 0);
  assert.ok(result.engines.kraken.summary.weightedNormalizedCER > 0);
});

test('Arabic comparison rejects image and transcription hash mismatches', () => {
  const left = Array.from({ length: 1212 }, (_, index) =>
    record('tesseract-js', 'line-' + index + '.png', 'سلام', 'سلام')
  );
  const right = Array.from({ length: 1212 }, (_, index) =>
    record('kraken', 'line-' + index + '.png', 'سلام', 'سلام')
  );
  right[4].groundTruthSha256 = 'd'.repeat(64);
  assert.throws(() => compareRecords(left, right), /identical inputs/);
});

test('Arabic comparison rejects missing or duplicate records', () => {
  const left = Array.from({ length: 1212 }, (_, index) =>
    record('tesseract-js', 'line-' + index + '.png', 'سلام', 'سلام')
  );
  const right = Array.from({ length: 1212 }, (_, index) =>
    record('kraken', 'line-' + index + '.png', 'سلام', 'سلام')
  );
  right[9].image = right[8].image;
  assert.throws(() => compareRecords(left, right), /Duplicate image IDs/);
});

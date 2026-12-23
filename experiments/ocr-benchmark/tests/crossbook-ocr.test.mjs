import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cleanNormalized, editDistance, profile } from '../scripts/run-crossbook-tesseract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const manifestPath = resolve(root, 'experiments/ocr-benchmark/fixtures-crossbook.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

test('normalization preserves accented letters and removes punctuation consistently', () => {
  assert.equal(cleanNormalized('Été, 1913!'), 'ÉTÉ 1913');
});

test('unknown glyphs act as wildcards for character distance', () => {
  assert.equal(editDistance(['A', '\uFFFD', 'B'], ['A', 'X', 'B'], true), 0);
  assert.equal(editDistance(['A', '\uFFFD', 'B'], ['A', 'X', 'B']), 1);
});

test('normalized word and character scoring is case and punctuation insensitive', () => {
  const metrics = profile('DAS CHITINSKELETT, 1913.', 'das chitinskelett 1913', true);
  assert.equal(metrics.wordErrorRate, 0);
  assert.equal(metrics.characterErrorRate, 0);
});

test('cross-book manifest is a six-page holdout from two previously unused books', async () => {
  assert.equal(manifest.dataset, 'finebooks/bhl-impact-gt');
  assert.equal(manifest.datasetRevision, 'b7bda5fac0471d6d2237360abc799c6d13559465');
  assert.equal(manifest.datasetUrl, 'https://huggingface.co/datasets/finebooks/bhl-impact-gt');
  assert.equal(manifest.datasetLicense, 'CC-BY-3.0');
  assert.equal(manifest.fixtures.length, 6);
  assert.equal(manifest.books.length, 2);
  assert.equal(manifest.books[0].bhlCopyrightStatus, 'NOT_IN_COPYRIGHT');
  assert.equal(
    manifest.books[1].bhlCopyrightStatus,
    'Public domain. The BHL considers that this work is no longer under copyright protection.'
  );
  assert.ok(
    manifest.books.every((book) =>
      book.bhlItemUrl.startsWith('https://www.biodiversitylibrary.org/item/')
    )
  );
  assert.deepEqual(manifest.books.map((book) => book.languageCode).sort(), ['deu', 'fra']);
  assert.deepEqual(
    manifest.fixtures.reduce((counts, fixture) => {
      counts[fixture.language] = (counts[fixture.language] ?? 0) + 1;
      return counts;
    }, {}),
    { deu: 3, fra: 3 }
  );
  assert.equal(new Set(manifest.fixtures.map((fixture) => fixture.id)).size, 6);
  assert.equal(new Set(manifest.fixtures.map((fixture) => fixture.sourcePageId)).size, 6);

  for (const fixture of manifest.fixtures) {
    assert.match(
      fixture.imageUrl,
      /^https:\/\/huggingface\.co\/datasets\/finebooks\/bhl-impact-gt\//u
    );
    assert.ok(fixture.width > 0 && fixture.height > 0);
    const groundTruthPath = resolve(dirname(manifestPath), fixture.groundTruth);
    const text = await readFile(groundTruthPath, 'utf8');
    assert.ok(
      text.trim().length > 500,
      fixture.id + ' should contain full-page expert transcription'
    );
    assert.equal(
      text.includes('\uFFFD'),
      false,
      fixture.id + ' must not contain unknown-glyph placeholders'
    );
  }
});

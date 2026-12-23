#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const EXPECTED_LINES = 1212;
const EXPECTED_DATASET_DOI = '10.5281/zenodo.21702529';
const EXPECTED_HOLDOUT_SHA256 = 'c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d';

function parseJsonl(content, label) {
  return content
    .split(/\r?\n/u)
    .filter((line) => line.trim())
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(label + ' has invalid JSON at line ' + (index + 1));
      }
    });
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function normalizeText(value) {
  return String(value).normalize('NFC').replace(/\s+/gu, ' ').trim();
}

function editDistance(leftValues, rightValues) {
  const left = Array.from(leftValues);
  const right = Array.from(rightValues);
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;
  if (left.length > right.length) return editDistance(right, left);

  let previous = Array.from({ length: left.length + 1 }, (_, index) => index);
  for (let row = 1; row <= right.length; row += 1) {
    const current = new Array(left.length + 1);
    current[0] = row;
    for (let column = 1; column <= left.length; column += 1) {
      const substitution = previous[column - 1] + (left[column - 1] === right[row - 1] ? 0 : 1);
      current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, substitution);
    }
    previous = current;
  }
  return previous[left.length];
}

function scoreProfile(reference, prediction) {
  const referenceCharacters = Array.from(reference);
  const predictionCharacters = Array.from(prediction);
  const referenceWords = reference.trim() ? reference.trim().split(/\s+/u) : [];
  const predictionWords = prediction.trim() ? prediction.trim().split(/\s+/u) : [];
  const characterErrors = editDistance(referenceCharacters, predictionCharacters);
  const wordErrors = editDistance(referenceWords, predictionWords);
  return {
    referenceCharacters: referenceCharacters.length,
    predictionCharacters: predictionCharacters.length,
    characterErrors,
    characterErrorRate: referenceCharacters.length
      ? characterErrors / referenceCharacters.length
      : null,
    referenceWords: referenceWords.length,
    predictionWords: predictionWords.length,
    wordErrors,
    wordErrorRate: referenceWords.length ? wordErrors / referenceWords.length : null
  };
}

function scoreText(reference, prediction) {
  return {
    diplomatic: scoreProfile(reference, prediction),
    normalized: scoreProfile(normalizeText(reference), normalizeText(prediction))
  };
}

function sameNumber(left, right) {
  if (left === null || right === null) return left === right;
  return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= 1e-12;
}

function validateRecord(record, engineName) {
  if (
    !record ||
    typeof record.image !== 'string' ||
    typeof record.imageSha256 !== 'string' ||
    typeof record.groundTruthSha256 !== 'string' ||
    typeof record.reference !== 'string' ||
    typeof record.prediction !== 'string'
  ) {
    throw new Error(
      engineName + ' record is missing required image, hash, reference or prediction fields.'
    );
  }
  if (record.datasetDoi !== EXPECTED_DATASET_DOI) {
    throw new Error(engineName + ' record has an unexpected dataset DOI: ' + record.image);
  }
  if (record.groundTruthSha256 !== sha256(record.reference)) {
    throw new Error(engineName + ' ground-truth text hash mismatch: ' + record.image);
  }
  const expected = scoreText(record.reference, record.prediction);
  for (const profileName of ['diplomatic', 'normalized']) {
    const actualProfile = record.metrics?.[profileName];
    const expectedProfile = expected[profileName];
    if (!actualProfile)
      throw new Error(engineName + ' is missing ' + profileName + ' metrics: ' + record.image);
    for (const key of Object.keys(expectedProfile)) {
      if (!sameNumber(actualProfile[key], expectedProfile[key])) {
        throw new Error(
          engineName + ' has inconsistent ' + profileName + '.' + key + ': ' + record.image
        );
      }
    }
  }
  return expected;
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const index = Math.min(ordered.length - 1, Math.max(0, Math.ceil(fraction * ordered.length) - 1));
  return ordered[index];
}

function summarize(records, engineName) {
  const totals = {
    diplomaticWER: { errors: 0, referenceCount: 0 },
    diplomaticCER: { errors: 0, referenceCount: 0 },
    normalizedWER: { errors: 0, referenceCount: 0 },
    normalizedCER: { errors: 0, referenceCount: 0 }
  };
  const wer = [];
  const cer = [];
  let worstWer = null;
  let worstCer = null;
  let failedLines = 0;
  let emptyPredictions = 0;

  for (const record of records) {
    const metrics = validateRecord(record, engineName);
    if (record.error) failedLines += 1;
    if (!record.prediction.trim()) emptyPredictions += 1;
    for (const [name, profileName, errorKey, countKey] of [
      ['diplomaticWER', 'diplomatic', 'wordErrors', 'referenceWords'],
      ['diplomaticCER', 'diplomatic', 'characterErrors', 'referenceCharacters'],
      ['normalizedWER', 'normalized', 'wordErrors', 'referenceWords'],
      ['normalizedCER', 'normalized', 'characterErrors', 'referenceCharacters']
    ]) {
      totals[name].errors += metrics[profileName][errorKey];
      totals[name].referenceCount += metrics[profileName][countKey];
    }
    const lineWer = metrics.normalized.wordErrorRate;
    const lineCer = metrics.normalized.characterErrorRate;
    if (lineWer !== null) {
      wer.push(lineWer);
      if (!worstWer || lineWer > worstWer.errorRate) {
        worstWer = {
          image: record.image,
          errorRate: lineWer,
          errors: metrics.normalized.wordErrors,
          referenceUnits: metrics.normalized.referenceWords
        };
      }
    }
    if (lineCer !== null) {
      cer.push(lineCer);
      if (!worstCer || lineCer > worstCer.errorRate) {
        worstCer = {
          image: record.image,
          errorRate: lineCer,
          errors: metrics.normalized.characterErrors,
          referenceUnits: metrics.normalized.referenceCharacters
        };
      }
    }
  }

  const weighted = Object.fromEntries(
    Object.entries(totals).map(([key, value]) => [
      key,
      { ...value, errorRate: value.referenceCount ? value.errors / value.referenceCount : null }
    ])
  );
  return {
    lineCount: records.length,
    failedLines,
    emptyPredictions,
    corpusWeighted: weighted,
    perLineNormalizedWER: {
      median: percentile(wer, 0.5),
      p95: percentile(wer, 0.95),
      worst: worstWer
    },
    perLineNormalizedCER: {
      median: percentile(cer, 0.5),
      p95: percentile(cer, 0.95),
      worst: worstCer
    }
  };
}

function validateSummary(summary, engineName) {
  if (summary?.dataset?.doi !== EXPECTED_DATASET_DOI) {
    throw new Error(engineName + ' summary has an unexpected dataset DOI.');
  }
  if (summary?.dataset?.holdoutSha256 !== EXPECTED_HOLDOUT_SHA256) {
    throw new Error(engineName + ' summary has an unexpected publisher holdout SHA-256.');
  }
  if (summary?.dataset?.evaluatedLines !== EXPECTED_LINES) {
    throw new Error(engineName + ' summary does not report the full publisher holdout.');
  }
}

export function compareRecords(tesseractRecords, krakenRecords, tesseractSummary, krakenSummary) {
  if (tesseractRecords.length !== EXPECTED_LINES || krakenRecords.length !== EXPECTED_LINES) {
    throw new Error('Both engines must return all 1,212 publisher holdout lines.');
  }
  validateSummary(tesseractSummary, 'Tesseract');
  validateSummary(krakenSummary, 'Kraken');

  const tesseract = new Map(tesseractRecords.map((record) => [record.image, record]));
  const kraken = new Map(krakenRecords.map((record) => [record.image, record]));
  if (tesseract.size !== EXPECTED_LINES || kraken.size !== EXPECTED_LINES) {
    throw new Error('Duplicate image IDs detected in an engine result.');
  }

  const mismatches = [];
  for (const [image, left] of tesseract) {
    const right = kraken.get(image);
    if (!right) {
      mismatches.push({ image, reason: 'missing-from-kraken' });
      continue;
    }
    for (const field of ['imageSha256', 'groundTruthSha256', 'reference', 'lineIndex']) {
      if (left[field] !== right[field]) mismatches.push({ image, field, reason: 'input-mismatch' });
    }
  }
  if (mismatches.length) {
    throw new Error(
      'Engines were not evaluated on identical inputs: ' + JSON.stringify(mismatches.slice(0, 10))
    );
  }

  const tesseractMeta = tesseractSummary.engine;
  const krakenMeta = krakenSummary.engine;
  return {
    schemaVersion: 1,
    dataset: {
      doi: EXPECTED_DATASET_DOI,
      license: 'CC BY 4.0',
      holdoutSha256: EXPECTED_HOLDOUT_SHA256,
      lines: EXPECTED_LINES,
      inputIdentityVerified: true
    },
    engines: {
      tesseract: {
        name: tesseractMeta.name,
        version: tesseractMeta.version,
        model: tesseractMeta.model,
        modelSha256: tesseractMeta.modelSha256,
        modelPackageLicense: tesseractMeta.modelPackageLicense,
        modelDataSourceLicense: tesseractMeta.modelDataSourceLicense,
        summary: summarize(tesseractRecords, 'Tesseract')
      },
      kraken: {
        name: krakenMeta.name,
        version: krakenMeta.version,
        model: krakenMeta.model,
        modelSha256: krakenMeta.modelSha256,
        modelLicense: krakenMeta.modelLicense,
        summary: summarize(krakenRecords, 'Kraken')
      }
    },
    caveats: [
      'This compares line-crop recognition only; no page segmentation or reading-order evaluation is performed.',
      'The two engines may have different training data and transcription conventions.',
      'A single publisher holdout does not establish broad Arabic OCR quality or production suitability.',
      'The model metadata reports Kraken PP-OCRv6 as Apache-2.0; verify upstream notices before redistributing model weights.'
    ]
  };
}

async function main() {
  const [tesseractLinesPath, tesseractSummaryPath, krakenLinesPath, krakenSummaryPath, outputPath] =
    process.argv.slice(2);
  if (!outputPath) {
    throw new Error(
      'Usage: node compare-arabic-line-results.mjs <tesseract-lines.jsonl> <tesseract-summary.json> <kraken-lines.jsonl> <kraken-summary.json> <output.json>'
    );
  }
  const [tesseractLines, tesseractSummary, krakenLines, krakenSummary] = await Promise.all([
    readFile(resolve(tesseractLinesPath), 'utf8'),
    readFile(resolve(tesseractSummaryPath), 'utf8').then(JSON.parse),
    readFile(resolve(krakenLinesPath), 'utf8'),
    readFile(resolve(krakenSummaryPath), 'utf8').then(JSON.parse)
  ]);
  const result = compareRecords(
    parseJsonl(tesseractLines, 'Tesseract'),
    parseJsonl(krakenLines, 'Kraken'),
    tesseractSummary,
    krakenSummary
  );
  const target = resolve(outputPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(result, null, 2) + '\n', 'utf8');
  const rows = Object.values(result.engines).map((engine) => {
    const summary = engine.summary;
    return (
      '| ' +
      engine.name +
      ' ' +
      engine.version +
      ' | ' +
      (summary.corpusWeighted.normalizedWER.errorRate * 100).toFixed(2) +
      '% | ' +
      (summary.corpusWeighted.normalizedCER.errorRate * 100).toFixed(2) +
      '% | ' +
      summary.emptyPredictions +
      ' |'
    );
  });
  const markdown = [
    '# Arabic line OCR engine comparison',
    '',
    'Identical 1,212-line publisher holdout; every line image and ground-truth hash was checked.',
    '',
    '| Engine | Weighted normalized WER | Weighted normalized CER | Empty predictions |',
    '| --- | ---: | ---: | ---: |',
    ...rows,
    '',
    'Line-crop recognition only. This comparison does not test full-page segmentation, reading order, RTL presentation or searchable-PDF placement.',
    ''
  ].join('\n');
  await writeFile(target.replace(/\.json$/u, '.md'), markdown, 'utf8');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(String(error.stack || error) + '\n');
    process.exitCode = 1;
  });
}

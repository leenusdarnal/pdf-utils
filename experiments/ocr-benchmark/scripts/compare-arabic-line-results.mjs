#!/usr/bin/env node
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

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

function percentile(values, fraction) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const index = Math.min(ordered.length - 1, Math.max(0, Math.ceil(fraction * ordered.length) - 1));
  return ordered[index];
}

function summarize(records) {
  const total = {
    wordErrors: 0,
    referenceWords: 0,
    characterErrors: 0,
    referenceCharacters: 0
  };
  const wer = [];
  const cer = [];
  let worstWer = null;
  let worstCer = null;
  for (const record of records) {
    const metric = record.metrics?.normalized;
    if (!metric) throw new Error('Missing normalized metrics for ' + record.image);
    total.wordErrors += metric.wordErrors;
    total.referenceWords += metric.referenceWords;
    total.characterErrors += metric.characterErrors;
    total.referenceCharacters += metric.referenceCharacters;
    if (metric.wordErrorRate !== null) wer.push(metric.wordErrorRate);
    if (metric.characterErrorRate !== null) cer.push(metric.characterErrorRate);
    if (
      metric.wordErrorRate !== null &&
      (!worstWer || metric.wordErrorRate > worstWer.errorRate)
    ) {
      worstWer = {
        image: record.image,
        errorRate: metric.wordErrorRate,
        errors: metric.wordErrors,
        referenceUnits: metric.referenceWords
      };
    }
    if (
      metric.characterErrorRate !== null &&
      (!worstCer || metric.characterErrorRate > worstCer.errorRate)
    ) {
      worstCer = {
        image: record.image,
        errorRate: metric.characterErrorRate,
        errors: metric.characterErrors,
        referenceUnits: metric.referenceCharacters
      };
    }
  }
  return {
    lineCount: records.length,
    failedLines: records.filter((record) => Boolean(record.error)).length,
    emptyPredictions: records.filter((record) => !String(record.prediction ?? '').trim()).length,
    weightedNormalizedWER:
      total.referenceWords > 0 ? total.wordErrors / total.referenceWords : null,
    weightedNormalizedCER:
      total.referenceCharacters > 0
        ? total.characterErrors / total.referenceCharacters
        : null,
    wordErrors: total.wordErrors,
    referenceWords: total.referenceWords,
    characterErrors: total.characterErrors,
    referenceCharacters: total.referenceCharacters,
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

export function compareRecords(tesseractRecords, krakenRecords) {
  if (tesseractRecords.length !== 1212 || krakenRecords.length !== 1212) {
    throw new Error('Both engines must return all 1,212 publisher holdout lines.');
  }
  const tesseract = new Map(tesseractRecords.map((record) => [record.image, record]));
  const kraken = new Map(krakenRecords.map((record) => [record.image, record]));
  if (tesseract.size !== 1212 || kraken.size !== 1212) {
    throw new Error('Duplicate image IDs detected in an engine result.');
  }
  const mismatches = [];
  for (const [image, left] of tesseract) {
    const right = kraken.get(image);
    if (!right) {
      mismatches.push({ image, reason: 'missing-from-kraken' });
      continue;
    }
    for (const field of ['imageSha256', 'groundTruthSha256', 'reference']) {
      if (left[field] !== right[field]) {
        mismatches.push({ image, field, reason: 'input-mismatch' });
      }
    }
  }
  if (mismatches.length) {
    throw new Error('Engines were not evaluated on identical inputs: ' + JSON.stringify(mismatches.slice(0, 10)));
  }
  return {
    schemaVersion: 1,
    dataset: {
      doi: '10.5281/zenodo.21702529',
      license: 'CC BY 4.0',
      lines: 1212,
      inputIdentityVerified: true
    },
    engines: {
      tesseract: {
        name: 'Tesseract.js',
        version: tesseractRecords[0].engineVersion,
        model: tesseractRecords[0].model,
        modelSha256: tesseractRecords[0].modelSha256 ?? null,
        summary: summarize(tesseractRecords)
      },
      kraken: {
        name: 'Kraken',
        version: krakenRecords[0].engineVersion,
        model: krakenRecords[0].model,
        modelSha256: krakenRecords[0].modelSha256,
        summary: summarize(krakenRecords)
      }
    },
    caveats: [
      'This compares line-crop recognition only; no page segmentation or reading-order evaluation is performed.',
      'The two engines may have different training data and transcription conventions.',
      'A single publisher holdout does not establish broad Arabic OCR quality or production suitability.'
    ]
  };
}

async function main() {
  const [tesseractPath, krakenPath, outputPath] = process.argv.slice(2);
  if (!tesseractPath || !krakenPath || !outputPath) {
    throw new Error(
      'Usage: node compare-arabic-line-results.mjs <tesseract.jsonl> <kraken.jsonl> <output.json>'
    );
  }
  const tesseract = parseJsonl(await readFile(resolve(tesseractPath), 'utf8'), 'Tesseract');
  const kraken = parseJsonl(await readFile(resolve(krakenPath), 'utf8'), 'Kraken');
  const result = compareRecords(tesseract, kraken);
  const target = resolve(outputPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(result, null, 2) + '\n', 'utf8');
  const rows = Object.entries(result.engines).map(([key, engine]) => {
    const s = engine.summary;
    return '| ' + engine.name + ' ' + engine.version + ' | ' +
      (s.weightedNormalizedWER * 100).toFixed(2) + '% | ' +
      (s.weightedNormalizedCER * 100).toFixed(2) + '% | ' +
      s.emptyPredictions + ' |';
  });
  const markdown = [
    '# Arabic line OCR engine comparison',
    '',
    'Identical 1,212-line publisher holdout; image and ground-truth hashes verified.',
    '',
    '| Engine | Weighted normalized WER | Weighted normalized CER | Empty predictions |',
    '| --- | ---: | ---: | ---: |',
    ...rows,
    '',
    'This is line-crop recognition only. It does not test full-page segmentation, reading order, RTL layout or searchable-PDF placement.',
    ''
  ].join('\n');
  await writeFile(target.replace(/\.json$/u, '.md'), markdown, 'utf8');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  main().catch((error) => {
    process.stderr.write(String(error.stack || error) + '\n');
    process.exitCode = 1;
  });
}

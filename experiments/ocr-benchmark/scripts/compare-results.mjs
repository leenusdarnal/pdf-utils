#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function loadRecords(path) {
  const content = await readFile(path, 'utf8');
  return content
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(`${path} line ${index + 1} is not valid JSON`);
      }
    });
}

const paths = process.argv.slice(2);
if (paths.length < 2) {
  throw new Error(
    'Usage: node experiments/ocr-benchmark/scripts/compare-results.mjs paddle.jsonl tesseract.jsonl [kraken.jsonl]'
  );
}

const datasets = await Promise.all(
  paths.map(async (path) => ({
    path,
    records: await loadRecords(path)
  }))
);
const reference = new Map(datasets[0].records.map((record) => [record.fixtureId, record]));
if (!reference.size) throw new Error('Reference result file is empty.');
if (reference.size !== datasets[0].records.length) {
  throw new Error(`${datasets[0].path} contains duplicate fixture IDs`);
}
const engineNames = datasets.map(({ records }) => records[0]?.engine);
if (engineNames.some((name) => !name) || new Set(engineNames).size !== engineNames.length) {
  throw new Error('Each result file must identify a distinct, non-empty engine.');
}

for (const { path, records } of datasets) {
  const ids = new Set(records.map((record) => record.fixtureId));
  if (
    ids.size !== records.length ||
    ids.size !== reference.size ||
    [...reference.keys()].some((id) => !ids.has(id))
  ) {
    throw new Error(`${path} does not contain the same fixture IDs as ${datasets[0].path}`);
  }
  for (const record of records) {
    const baseline = reference.get(record.fixtureId);
    if (
      record.imageSha256 !== baseline.imageSha256 ||
      record.groundTruthSha256 !== baseline.groundTruthSha256
    ) {
      throw new Error(`${path} has mismatched scan or ground-truth bytes for ${record.fixtureId}`);
    }
    if (record.schemaVersion !== 1 || typeof record.text !== 'string') {
      throw new Error(
        `${path} has an invalid schema or missing raw OCR text for ${record.fixtureId}`
      );
    }
    if (
      !record.metrics?.normalized ||
      !record.metrics?.diplomatic ||
      !Number.isFinite(record.metrics?.lineSequenceErrorRate) ||
      record.metrics.lineSequenceErrorRate < 0
    ) {
      throw new Error(`${path} is missing diplomatic/normalized metrics for ${record.fixtureId}`);
    }
    for (const profile of [record.metrics.normalized, record.metrics.diplomatic]) {
      for (const metric of ['wordErrorRate', 'characterErrorRate']) {
        if (!Number.isFinite(profile[metric]) || profile[metric] < 0) {
          throw new Error(`${path} has an invalid ${metric} for ${record.fixtureId}`);
        }
      }
    }
  }
}

const summary = datasets.map(({ path, records }) => {
  const wers = records.map((record) => record.metrics.normalized.wordErrorRate);
  const cers = records.map((record) => record.metrics.normalized.characterErrorRate);
  const lineSequenceErrors = records.map((record) => record.metrics.lineSequenceErrorRate);
  const worstWer = records.reduce((worst, record) =>
    record.metrics.normalized.wordErrorRate > worst.metrics.normalized.wordErrorRate
      ? record
      : worst
  );
  const worstCer = records.reduce((worst, record) =>
    record.metrics.normalized.characterErrorRate > worst.metrics.normalized.characterErrorRate
      ? record
      : worst
  );
  return {
    file: path,
    engine: records[0].engine,
    version: records[0].engineVersion,
    pages: records.length,
    meanNormalizedWer: wers.reduce((sum, value) => sum + value, 0) / wers.length,
    medianNormalizedWer: median(wers),
    worstPageByWer: worstWer.fixtureId,
    worstNormalizedWer: worstWer.metrics.normalized.wordErrorRate,
    meanNormalizedCer: cers.reduce((sum, value) => sum + value, 0) / cers.length,
    medianNormalizedCer: median(cers),
    meanLineSequenceErrorRate:
      lineSequenceErrors.reduce((sum, value) => sum + value, 0) / lineSequenceErrors.length,
    medianLineSequenceErrorRate: median(lineSequenceErrors),
    worstPageByCer: worstCer.fixtureId,
    worstNormalizedCer: worstCer.metrics.normalized.characterErrorRate,
    perPage: records.map((record) => ({
      fixtureId: record.fixtureId,
      normalizedWer: record.metrics.normalized.wordErrorRate,
      normalizedCer: record.metrics.normalized.characterErrorRate,
      diplomaticWer: record.metrics.diplomatic.wordErrorRate,
      diplomaticCer: record.metrics.diplomatic.characterErrorRate,
      lineSequenceErrorRate: record.metrics.lineSequenceErrorRate
    }))
  };
});

process.stdout.write(
  JSON.stringify(
    {
      schemaVersion: 1,
      identicalInputsVerified: true,
      fixtureCount: reference.size,
      engines: summary
    },
    null,
    2
  ) + '\n'
);

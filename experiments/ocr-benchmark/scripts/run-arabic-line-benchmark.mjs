#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { createWorker, OEM, PSM } from 'tesseract.js';
import { performance } from 'node:perf_hooks';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

function normalizeText(value) {
  return String(value).normalize('NFC').replace(/\s+/gu, ' ').trim();
}

function tokens(value) {
  const text = String(value).trim();
  return text ? text.split(/\s+/u) : [];
}

function codePoints(value) {
  return Array.from(String(value));
}

function editDistance(leftValues, rightValues) {
  const left = Array.isArray(leftValues) ? leftValues : codePoints(leftValues);
  const right = Array.isArray(rightValues) ? rightValues : codePoints(rightValues);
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
  const referenceCharacters = codePoints(reference);
  const predictionCharacters = codePoints(prediction);
  const referenceWords = tokens(reference);
  const predictionWords = tokens(prediction);
  const characterErrors = editDistance(referenceCharacters, predictionCharacters);
  const wordErrors = editDistance(referenceWords, predictionWords);
  return {
    referenceCharacters: referenceCharacters.length,
    predictionCharacters: predictionCharacters.length,
    characterErrors,
    characterErrorRate:
      referenceCharacters.length > 0 ? characterErrors / referenceCharacters.length : null,
    referenceWords: referenceWords.length,
    predictionWords: predictionWords.length,
    wordErrors,
    wordErrorRate: referenceWords.length > 0 ? wordErrors / referenceWords.length : null
  };
}

function scoreText(reference, prediction) {
  const rawReference = String(reference);
  const rawPrediction = String(prediction);
  const normalizedReference = normalizeText(rawReference);
  const normalizedPrediction = normalizeText(rawPrediction);
  return {
    diplomatic: scoreProfile(rawReference, rawPrediction),
    normalized: scoreProfile(normalizedReference, normalizedPrediction)
  };
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function sha256File(path) {
  return sha256(await readFile(path));
}

function aggregate(records, profile, metric) {
  let errors = 0;
  let referenceCount = 0;
  for (const record of records) {
    const values = record.metrics[profile];
    if (metric === 'characterErrorRate') {
      errors += values.characterErrors;
      referenceCount += values.referenceCharacters;
    } else {
      errors += values.wordErrors;
      referenceCount += values.referenceWords;
    }
  }
  return {
    errors,
    referenceCount,
    errorRate: referenceCount > 0 ? errors / referenceCount : null
  };
}

function summarize(records) {
  const lineTimes = records
    .filter((record) => Number.isFinite(record.elapsedMs))
    .map((record) => record.elapsedMs);
  const worstWer = records.reduce((worst, record) => {
    const rate = record.metrics.normalized.wordErrorRate ?? -1;
    const worstRate = worst?.metrics.normalized.wordErrorRate ?? -1;
    return rate > worstRate ? record : worst;
  }, null);
  const worstCer = records.reduce((worst, record) => {
    const rate = record.metrics.normalized.characterErrorRate ?? -1;
    const worstRate = worst?.metrics.normalized.characterErrorRate ?? -1;
    return rate > worstRate ? record : worst;
  }, null);
  const failed = records.filter((record) => Boolean(record.error)).length;

  return {
    lineCount: records.length,
    failedLines: failed,
    emptyPredictions: records.filter((record) => !record.prediction.trim()).length,
    corpusWeighted: {
      diplomaticWER: aggregate(records, 'diplomatic', 'wordErrorRate'),
      diplomaticCER: aggregate(records, 'diplomatic', 'characterErrorRate'),
      normalizedWER: aggregate(records, 'normalized', 'wordErrorRate'),
      normalizedCER: aggregate(records, 'normalized', 'characterErrorRate')
    },
    perLineNormalizedWER: {
      median: percentile(
        records.map((record) => record.metrics.normalized.wordErrorRate ?? 0),
        0.5
      ),
      p95: percentile(
        records.map((record) => record.metrics.normalized.wordErrorRate ?? 0),
        0.95
      ),
      worst: worstWer
        ? {
            image: worstWer.image,
            errorRate: worstWer.metrics.normalized.wordErrorRate,
            wordErrors: worstWer.metrics.normalized.wordErrors,
            referenceWords: worstWer.metrics.normalized.referenceWords
          }
        : null
    },
    perLineNormalizedCER: {
      median: percentile(
        records.map((record) => record.metrics.normalized.characterErrorRate ?? 0),
        0.5
      ),
      p95: percentile(
        records.map((record) => record.metrics.normalized.characterErrorRate ?? 0),
        0.95
      ),
      worst: worstCer
        ? {
            image: worstCer.image,
            errorRate: worstCer.metrics.normalized.characterErrorRate,
            characterErrors: worstCer.metrics.normalized.characterErrors,
            referenceCharacters: worstCer.metrics.normalized.referenceCharacters
          }
        : null
    },
    latencyMs: {
      total: lineTimes.reduce((sum, value) => sum + value, 0),
      median: percentile(lineTimes, 0.5),
      p95: percentile(lineTimes, 0.95),
      max: lineTimes.length ? Math.max(...lineTimes) : null
    }
  };
}

function parseArgs(args) {
  const options = {
    corpusDirectory: resolve('artifacts/arabic-line-corpus'),
    outputDirectory: resolve('artifacts/arabic-line-ocr'),
    limit: null
  };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === '--corpus-dir') options.corpusDirectory = resolve(args[++index] ?? '');
    else if (flag === '--output-dir') options.outputDirectory = resolve(args[++index] ?? '');
    else if (flag === '--limit') {
      const value = Number(args[++index]);
      if (!Number.isSafeInteger(value) || value <= 0)
        throw new Error('--limit must be a positive integer');
      options.limit = value;
    } else {
      throw new Error('Unknown argument: ' + flag);
    }
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const corpusManifestPath = join(options.corpusDirectory, 'corpus-manifest.json');
  const holdoutPath = join(options.corpusDirectory, 'real_holdout_test.jsonl');
  const imageDirectory = join(options.corpusDirectory, 'images');
  const corpusManifest = JSON.parse(await readFile(corpusManifestPath, 'utf8'));
  const sourceRecords = (await readFile(holdoutPath, 'utf8'))
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line, index) => {
      try {
        const record = JSON.parse(line);
        if (typeof record.image !== 'string' || typeof record.text !== 'string') {
          throw new Error('invalid record shape');
        }
        return { ...record, lineIndex: index + 1 };
      } catch (error) {
        throw new Error(
          'Invalid held-out JSONL record at line ' + (index + 1) + ': ' + error.message
        );
      }
    });
  if (sourceRecords.length !== corpusManifest.dataset.expectedLines) {
    throw new Error('The prepared holdout count does not match its manifest.');
  }
  const selectedRecords = options.limit ? sourceRecords.slice(0, options.limit) : sourceRecords;
  if (!selectedRecords.length) throw new Error('The held-out split is empty.');

  const packageRoot = resolve('node_modules');
  const enginePackagePath = join(packageRoot, 'tesseract.js', 'package.json');
  const modelPackagePath = join(packageRoot, '@tesseract.js-data', 'ara', 'package.json');
  const modelDirectory = join(packageRoot, '@tesseract.js-data', 'ara', '4.0.0_best_int');
  const modelPath = join(modelDirectory, 'ara.traineddata.gz');
  const [enginePackage, modelPackage, modelFile] = await Promise.all([
    readFile(enginePackagePath, 'utf8').then(JSON.parse),
    readFile(modelPackagePath, 'utf8').then(JSON.parse),
    stat(modelPath)
  ]);
  if (!modelFile.isFile() || modelFile.size === 0)
    throw new Error('Arabic traineddata is missing or empty.');

  await mkdir(options.outputDirectory, { recursive: true });
  const rawOutputPath = join(options.outputDirectory, 'arabic-tesseract-lines.jsonl');
  const summaryPath = join(options.outputDirectory, 'arabic-tesseract-summary.json');
  const output = createWriteStream(rawOutputPath, { encoding: 'utf8' });
  const outputDone = new Promise((resolvePromise, reject) => {
    output.on('error', reject);
    output.on('finish', resolvePromise);
  });

  const modelHash = await sha256File(modelPath);
  const cacheDirectory = join(tmpdir(), 'pdf-utils-tesseractjs-cache');
  await mkdir(cacheDirectory, { recursive: true });
  const initialRssBytes = process.memoryUsage().rss;
  let peakRssBytes = initialRssBytes;
  const memorySampler = setInterval(() => {
    peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss);
  }, 100);
  memorySampler.unref();

  const totalStart = performance.now();
  const initializationStart = performance.now();
  let initializationMs = 0;
  let worker;
  const results = [];
  try {
    worker = await createWorker('ara', OEM.LSTM_ONLY, {
      langPath: modelDirectory,
      cachePath: cacheDirectory,
      gzip: true
    });
    initializationMs = performance.now() - initializationStart;
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });

    for (let index = 0; index < selectedRecords.length; index += 1) {
      const source = selectedRecords[index];
      const imageName = basename(source.image);
      const relativeImagePath = corpusManifest.imagePathByFilename?.[imageName] ?? imageName;
      const imagePath = join(imageDirectory, ...relativeImagePath.split('/'));
      const imageInfo = await stat(imagePath);
      if (!imageInfo.isFile() || imageInfo.size === 0) {
        throw new Error('Missing/empty holdout image: ' + imageName);
      }
      const imageHash = await sha256File(imagePath);
      const referenceHash = sha256(source.text);
      const lineStart = performance.now();
      let prediction = '';
      let error = null;
      try {
        const { data } = await worker.recognize(imagePath);
        prediction = typeof data.text === 'string' ? data.text : '';
      } catch (caught) {
        error = String(caught && caught.message ? caught.message : caught);
      }
      const elapsedMs = performance.now() - lineStart;
      const record = {
        schemaVersion: 1,
        datasetDoi: corpusManifest.dataset.doi,
        datasetLicense: corpusManifest.dataset.license,
        lineIndex: source.lineIndex,
        image: imageName,
        engineVersion: enginePackage.version,
        model: '4.0.0_best_int/ara.traineddata.gz',
        modelSha256: modelHash,
        imageSha256: imageHash,
        groundTruthSha256: referenceHash,
        reference: source.text,
        prediction,
        elapsedMs: Number(elapsedMs.toFixed(3)),
        error,
        metrics: scoreText(source.text, prediction)
      };
      results.push(record);
      if (!output.write(JSON.stringify(record) + '\n')) {
        await new Promise((resolvePromise) => output.once('drain', resolvePromise));
      }
      process.stdout.write(
        '[' +
          (index + 1) +
          '/' +
          selectedRecords.length +
          '] ' +
          imageName +
          ' ' +
          elapsedMs.toFixed(0) +
          'ms' +
          (error ? ' ERROR' : '') +
          '\n'
      );
    }
  } finally {
    clearInterval(memorySampler);
    try {
      await worker?.terminate();
    } finally {
      output.end();
      await outputDone;
    }
  }

  const elapsedTotalMs = performance.now() - totalStart;
  const summary = {
    schemaVersion: 1,
    dataset: {
      doi: corpusManifest.dataset.doi,
      version: corpusManifest.dataset.version,
      license: corpusManifest.dataset.license,
      attribution: corpusManifest.attribution,
      holdoutSha256: corpusManifest.holdoutSha256,
      imagesArchiveSha256: corpusManifest.imagesArchiveSha256,
      declaredHoldoutLines: corpusManifest.dataset.expectedLines,
      evaluatedLines: results.length,
      fullPublisherHoldoutEvaluated: results.length === corpusManifest.dataset.expectedLines,
      trainingDataDownloaded: false
    },
    engine: {
      name: 'Tesseract.js',
      version: enginePackage.version,
      language: 'ara',
      modelPackage: '@tesseract.js-data/ara',
      modelPackageVersion: modelPackage.version,
      modelPackageLicense: modelPackage.license ?? null,
      modelDataSource: 'https://github.com/naptha/tessdata',
      modelDataSourceLicense:
        'Apache-2.0 (upstream repository license; verify package contents before redistribution)',
      model: '4.0.0_best_int/ara.traineddata.gz',
      modelSha256: modelHash,
      modelBytes: modelFile.size,
      oem: 'LSTM_ONLY',
      psm: 'SINGLE_LINE'
    },
    runtime: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      initializationMs: Number(initializationMs.toFixed(3)),
      totalElapsedMs: Number(elapsedTotalMs.toFixed(3)),
      initialRssBytes,
      finalRssBytes: process.memoryUsage().rss,
      sampledPeakRssBytes: peakRssBytes,
      finalHeapUsedBytes: process.memoryUsage().heapUsed
    },
    metricPolicy: {
      diplomatic:
        'Raw Unicode code points; WER tokenized on whitespace. No Unicode or orthographic normalization.',
      normalized:
        'NFC and collapse Unicode whitespace; preserve Arabic diacritics, punctuation, tatweel and letter variants.',
      referenceOrder:
        'Dataset specifies Unicode logical (memory) order; raw predictions are compared as returned.',
      errorRates:
        'Levenshtein edit errors divided by reference code-point/word count; rates are not capped at 100%.',
      caveat:
        'This is a line-crop recognition track, not page layout, reading order or searchable-PDF validation.'
    },
    summary: summarize(results),
    rawResultsFile: basename(rawOutputPath),
    executionLimit: options.limit
  };
  await writeFile(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error) + '\n');
    process.exitCode = 1;
  });
}

export { editDistance, normalizeText, percentile, scoreText, summarize };

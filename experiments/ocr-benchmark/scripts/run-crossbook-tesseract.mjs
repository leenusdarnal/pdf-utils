#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createWorker, OEM, PSM } from 'tesseract.js';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function editDistance(leftValues, rightValues, unknownGlyph = false) {
  const left = Array.isArray(leftValues) ? leftValues : Array.from(String(leftValues));
  const right = Array.isArray(rightValues) ? rightValues : Array.from(String(rightValues));
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;
  if (left.length > right.length) return editDistance(right, left, unknownGlyph);

  let previous = Array.from({ length: left.length + 1 }, (_, index) => index);
  for (let row = 1; row <= right.length; row += 1) {
    const current = new Array(left.length + 1);
    current[0] = row;
    for (let column = 1; column <= left.length; column += 1) {
      const expected = left[column - 1];
      const actual = right[row - 1];
      const substitution =
        previous[column - 1] +
        (expected === actual || (unknownGlyph && expected === '\uFFFD') ? 0 : 1);
      current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, substitution);
    }
    previous = current;
  }
  return previous[left.length];
}

function cleanNormalized(value) {
  const folded = String(value).normalize('NFKC').toUpperCase();
  return folded
    .split('')
    .map((character) =>
      character === '\uFFFD' || /[\p{L}\p{N}]/u.test(character) ? character : ' '
    )
    .join('')
    .split(/\s+/u)
    .filter(Boolean)
    .join(' ');
}

function profile(expected, actual, normalized) {
  const expectedText = normalized
    ? cleanNormalized(expected)
    : String(expected).normalize('NFC').split(/\s+/u).filter(Boolean).join(' ');
  const actualText = normalized
    ? cleanNormalized(actual)
    : String(actual).normalize('NFC').split(/\s+/u).filter(Boolean).join(' ');
  const expectedWords = expectedText ? expectedText.split(/\s+/u) : [];
  const actualWords = actualText ? actualText.split(/\s+/u) : [];
  const expectedCharacters = Array.from(
    normalized ? expectedText.replace(/\s+/gu, '') : expectedText
  );
  const actualCharacters = Array.from(normalized ? actualText.replace(/\s+/gu, '') : actualText);
  const wordErrors = editDistance(expectedWords, actualWords);
  const characterErrors = editDistance(expectedCharacters, actualCharacters, true);
  return {
    wordErrors,
    wordErrorRate: expectedWords.length ? wordErrors / expectedWords.length : 0,
    characterErrors,
    characterErrorRate: expectedCharacters.length ? characterErrors / expectedCharacters.length : 0,
    expectedWords: expectedWords.length,
    recognizedWords: actualWords.length,
    expectedCharacters: expectedCharacters.length,
    recognizedCharacters: actualCharacters.length
  };
}

function normalizedLines(value) {
  return String(value)
    .split(/\r?\n/u)
    .map((line) => cleanNormalized(line))
    .filter(Boolean);
}

function score(expected, actual) {
  const expectedLines = normalizedLines(expected);
  const actualLines = normalizedLines(actual);
  return {
    diplomatic: profile(expected, actual, false),
    normalized: profile(expected, actual, true),
    lineSequenceErrorRate: expectedLines.length
      ? editDistance(expectedLines, actualLines, true) / expectedLines.length
      : 0
  };
}

function parseArgs(args) {
  const options = {
    manifest: resolve('experiments/ocr-benchmark/fixtures-crossbook.json'),
    imageDir: resolve('artifacts/crossbook-scans'),
    output: resolve('artifacts/crossbook-ocr/tesseract.jsonl')
  };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === '--manifest') options.manifest = resolve(args[++index] ?? '');
    else if (flag === '--image-dir') options.imageDir = resolve(args[++index] ?? '');
    else if (flag === '--output') options.output = resolve(args[++index] ?? '');
    else throw new Error('Unknown argument: ' + flag);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(await readFile(options.manifest, 'utf8'));
  if (manifest.fixtures?.length !== 6 || manifest.books?.length !== 2) {
    throw new Error(
      'The held-out cross-book corpus must contain exactly six pages from two books.'
    );
  }
  const enginePackage = JSON.parse(
    await readFile(resolve('node_modules/tesseract.js/package.json'), 'utf8')
  );
  const workerByLanguage = new Map();
  const cacheDirectory = join(tmpdir(), 'pdf-utils-crossbook-tesseract-cache');
  await mkdir(cacheDirectory, { recursive: true });
  await mkdir(dirname(options.output), { recursive: true });
  const outputRecords = [];
  const totalStarted = performance.now();

  try {
    for (const fixture of manifest.fixtures) {
      if (!['deu', 'fra'].includes(fixture.language)) {
        throw new Error(fixture.id + ': unsupported language ' + fixture.language);
      }
      const imagePath = join(options.imageDir, fixture.id + '.webp');
      const truthPath = resolve(dirname(options.manifest), fixture.groundTruth);
      const [imageInfo, imageBytes, expected] = await Promise.all([
        stat(imagePath),
        readFile(imagePath),
        readFile(truthPath, 'utf8')
      ]);
      if (!imageInfo.isFile() || imageBytes.length === 0 || !expected.trim()) {
        throw new Error(fixture.id + ': missing or empty image/transcription');
      }
      if (expected.includes('\uFFFD')) {
        throw new Error(
          fixture.id + ': selected transcription contains an unknown-glyph placeholder'
        );
      }

      let workerEntry = workerByLanguage.get(fixture.language);
      if (!workerEntry) {
        const modelPackagePath = resolve('node_modules', '@tesseract.js-data', fixture.language);
        const modelPackage = JSON.parse(
          await readFile(join(modelPackagePath, 'package.json'), 'utf8')
        );
        const modelDirectory = join(modelPackagePath, '4.0.0_best_int');
        const modelPath = join(modelDirectory, fixture.language + '.traineddata.gz');
        const modelBytes = await readFile(modelPath);
        const initializationStarted = performance.now();
        const worker = await createWorker(fixture.language, OEM.LSTM_ONLY, {
          langPath: modelDirectory,
          cachePath: cacheDirectory,
          gzip: true
        });
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.AUTO,
          preserve_interword_spaces: '1'
        });
        workerEntry = {
          worker,
          initializationMs: Number((performance.now() - initializationStarted).toFixed(3)),
          modelPackageVersion: modelPackage.version,
          modelPackageLicense: modelPackage.license ?? null,
          modelSha256: sha256(modelBytes),
          modelBytes: modelBytes.length
        };
        workerByLanguage.set(fixture.language, workerEntry);
      }

      const inferenceStarted = performance.now();
      const recognition = await workerEntry.worker.recognize(imagePath);
      const inferenceMs = Number((performance.now() - inferenceStarted).toFixed(3));
      const prediction = typeof recognition.data.text === 'string' ? recognition.data.text : '';
      const record = {
        schemaVersion: 1,
        engine: 'tesseract-js',
        engineVersion: enginePackage.version,
        language: fixture.language,
        model: '4.0.0_best_int/' + fixture.language + '.traineddata.gz',
        modelSource: 'https://github.com/naptha/tessdata',
        modelLicense: 'Apache-2.0',
        modelPackage: '@tesseract.js-data/' + fixture.language,
        modelPackageVersion: workerEntry.modelPackageVersion,
        modelPackageLicense: workerEntry.modelPackageLicense,
        modelSha256: workerEntry.modelSha256,
        modelBytes: workerEntry.modelBytes,
        fixtureId: fixture.id,
        imageSha256: sha256(imageBytes),
        groundTruthSha256: sha256(expected),
        text: prediction,
        timing: {
          initializationMs: workerEntry.initializationMs,
          inferenceMs,
          endToEndMs: Number((workerEntry.initializationMs + inferenceMs).toFixed(3))
        },
        runtime: { backend: 'node-wasm', worker: true, language: fixture.language },
        metrics: score(expected, prediction)
      };
      outputRecords.push(record);
      process.stdout.write(
        '[' + outputRecords.length + '/6] ' + fixture.id + ' ' + inferenceMs.toFixed(0) + 'ms\n'
      );
    }
  } finally {
    await Promise.all([...workerByLanguage.values()].map(({ worker }) => worker.terminate()));
  }

  await writeFile(
    options.output,
    outputRecords.map((record) => JSON.stringify(record)).join('\n') + '\n'
  );
  const summary = {
    schemaVersion: 1,
    corpus: {
      dataset: manifest.dataset,
      datasetRevision: manifest.datasetRevision,
      datasetUrl: manifest.datasetUrl,
      datasetLicense: manifest.datasetLicense,
      evaluatedPages: outputRecords.length,
      fullHoldoutEvaluated: outputRecords.length === manifest.fixtures.length,
      languages: [...new Set(outputRecords.map((record) => record.language))],
      books: manifest.books.map((book) => ({
        barcode: book.barcode,
        title: book.title,
        year: book.year,
        language: book.language
      }))
    },
    engine: {
      name: 'Tesseract.js',
      version: enginePackage.version,
      models: [...workerByLanguage.entries()].map(([language, entry]) => ({
        language,
        package: '@tesseract.js-data/' + language,
        packageVersion: entry.modelPackageVersion,
        packageLicense: entry.modelPackageLicense,
        model: '4.0.0_best_int/' + language + '.traineddata.gz',
        modelLicense: 'Apache-2.0',
        modelSha256: entry.modelSha256,
        modelBytes: entry.modelBytes,
        initializationMs: entry.initializationMs
      }))
    },
    runtime: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      totalElapsedMs: Number((performance.now() - totalStarted).toFixed(3))
    },
    resultsFile: basename(options.output),
    records: outputRecords.length
  };
  await writeFile(
    options.output.replace(/\.jsonl$/u, '-summary.json'),
    JSON.stringify(summary, null, 2) + '\n'
  );
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error) + '\n');
    process.exitCode = 1;
  });
}

export { cleanNormalized, editDistance, profile, score };

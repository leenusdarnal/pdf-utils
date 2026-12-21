#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { basename, join, resolve, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const DATASET = {
  doi: '10.5281/zenodo.21702529',
  version: '1.0.0',
  license: 'CC BY 4.0',
  baseUrl: 'https://zenodo.org/records/21702529/files',
  files: {
    'checksums.txt': {
      urls: [
        'https://zenodo.org/api/records/21702529/files/checksums.txt/content',
        'https://zenodo.org/records/21702529/files/checksums.txt?download=1'
      ],
      algorithm: 'md5',
      checksum: 'e60a91f85629a96f510a57b4e7c35489'
    },
    'images.zip': {
      urls: [
        'https://zenodo.org/api/records/21702529/files/images.zip/content',
        'https://zenodo.org/records/21702529/files/images.zip?download=1'
      ],
      sha256: 'e5836edf3bba4a4b49ed6cb2018cc08fcf0f026d48605fe14a329acf6fda3f75'
    },
    'real_holdout_test.jsonl': {
      urls: [
        'https://zenodo.org/api/records/21702529/files/real_holdout_test.jsonl/content',
        'https://zenodo.org/records/21702529/files/real_holdout_test.jsonl?download=1'
      ],
      sha256: 'c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d'
    }
  },
  expectedLines: 1212
};

function digest(buffer, algorithm = 'sha256') {
  return createHash(algorithm).update(buffer).digest('hex');
}

async function digestFile(path, algorithm = 'sha256') {
  const content = await readFile(path);
  return digest(content, algorithm);
}

function parseChecksums(content) {
  const entries = new Map();
  for (const line of String(content)
    .split(/\r?\n/u)
    .filter((value) => value.trim())) {
    const match = line.trim().match(/^([a-f0-9]{64})\s+(.+)$/u);
    if (!match || entries.has(match[2]))
      throw new Error('Invalid or duplicate publisher checksum row');
    entries.set(match[2], match[1]);
  }
  for (const filename of ['images.zip', 'real_holdout_test.jsonl']) {
    if (!entries.has(filename)) throw new Error('Publisher checksums are missing ' + filename);
  }
  return entries;
}

async function downloadVerified(name, destination) {
  const metadata = DATASET.files[name];
  if (!metadata) throw new Error('Unpinned dataset file: ' + name);
  const algorithm = metadata.algorithm || 'sha256';
  const expected = metadata.checksum || metadata.sha256;
  await mkdir(resolve(destination, '..'), { recursive: true });

  try {
    if ((await digestFile(destination, algorithm)) === expected) {
      process.stdout.write('Reusing verified ' + name + '\n');
      return;
    }
  } catch {
    // Missing or incomplete file; download it again.
  }

  const failures = [];
  for (const url of metadata.urls) {
    await rm(destination, { force: true });
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(5 * 60 * 1000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.8154.112 Safari/537.36',
          Accept: 'application/octet-stream'
        }
      });
      if (!response.ok || !response.body) {
        const detail = await response
          .clone()
          .text()
          .catch(() => '');
        failures.push(
          url + ': HTTP ' + response.status + (detail ? ' — ' + detail.slice(0, 500) : '')
        );
        continue;
      }

      await pipeline(Readable.fromWeb(response.body), createWriteStream(destination));
      const actual = await digestFile(destination, algorithm);
      if (actual !== expected) {
        failures.push(
          url +
            ': ' +
            algorithm.toUpperCase() +
            ' mismatch (expected ' +
            expected +
            ', got ' +
            actual +
            ')'
        );
        await rm(destination, { force: true });
        continue;
      }

      process.stdout.write(
        'Downloaded and verified ' + name + ' ' + algorithm.toUpperCase() + ' ' + actual + '\n'
      );
      return;
    } catch (error) {
      failures.push(url + ': ' + String(error && error.message ? error.message : error));
      await rm(destination, { force: true });
    }
  }

  throw new Error(
    'Could not obtain verified ' + name + ' from official Zenodo endpoints:\n' + failures.join('\n')
  );
}

function parseJsonl(content) {
  const lines = content.split(/\r?\n/u).filter((line) => line.trim().length > 0);
  return lines.map((line, index) => {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      throw new Error('Holdout JSONL line ' + (index + 1) + ' is invalid JSON');
    }
    if (
      !record ||
      typeof record.image !== 'string' ||
      !record.image ||
      typeof record.text !== 'string' ||
      !record.text
    ) {
      throw new Error(
        'Holdout JSONL line ' + (index + 1) + ' must contain non-empty image and text strings'
      );
    }
    if (
      record.image !== basename(record.image) ||
      record.image.includes('\\') ||
      !record.image.endsWith('.png')
    ) {
      throw new Error('Unsafe or unexpected image filename at holdout line ' + (index + 1));
    }
    return { image: record.image, text: record.text };
  });
}

function validateArchiveEntries(entries) {
  const seen = new Map();
  for (const entry of entries) {
    if (entry.endsWith('/')) continue;
    const normalized = posix.normalize(entry);
    if (
      normalized.startsWith('/') ||
      normalized === '..' ||
      normalized.startsWith('../') ||
      normalized.includes('/../') ||
      normalized.includes('\\') ||
      !normalized.endsWith('.png')
    ) {
      throw new Error('Unexpected or unsafe entry in pinned images archive: ' + entry);
    }
    const name = posix.basename(normalized);
    if (seen.has(name)) throw new Error('Duplicate image basename in archive: ' + name);
    seen.set(name, normalized);
  }
  return seen;
}

async function main() {
  const outputIndex = process.argv.indexOf('--output-dir');
  const outputDirectory =
    outputIndex >= 0 && process.argv[outputIndex + 1]
      ? resolve(process.argv[outputIndex + 1])
      : resolve('artifacts/arabic-line-corpus');

  await mkdir(outputDirectory, { recursive: true });
  const imageArchive = join(outputDirectory, 'images.zip');
  const checksumsPath = join(outputDirectory, 'checksums.txt');
  const holdoutPath = join(outputDirectory, 'real_holdout_test.jsonl');
  await downloadVerified('checksums.txt', checksumsPath);
  const officialChecksums = parseChecksums(await readFile(checksumsPath, 'utf8'));
  for (const filename of ['images.zip', 'real_holdout_test.jsonl']) {
    if (officialChecksums.get(filename) !== DATASET.files[filename].sha256) {
      throw new Error(
        'Publisher checksums.txt differs from the reviewed pinned SHA-256 for ' + filename
      );
    }
  }
  await Promise.all([
    downloadVerified('images.zip', imageArchive),
    downloadVerified('real_holdout_test.jsonl', holdoutPath)
  ]);

  const records = parseJsonl(await readFile(holdoutPath, 'utf8'));
  if (records.length !== DATASET.expectedLines) {
    throw new Error(
      'Expected ' + DATASET.expectedLines + ' held-out lines, found ' + records.length
    );
  }
  const fileNames = records.map((record) => record.image);
  if (new Set(fileNames).size !== fileNames.length) {
    throw new Error('The held-out manifest contains duplicate image filenames');
  }

  execFileSync('unzip', ['-tq', imageArchive], { stdio: 'inherit' });
  const entries = execFileSync('unzip', ['-Z1', imageArchive], { encoding: 'utf8' })
    .split(/\r?\n/u)
    .filter(Boolean);
  const archivePaths = validateArchiveEntries(entries);
  for (const filename of fileNames) {
    if (!archivePaths.has(filename)) {
      throw new Error('Held-out image is missing from images.zip: ' + filename);
    }
  }

  const imageDirectory = join(outputDirectory, 'images');
  await mkdir(imageDirectory, { recursive: true });
  const selectedArchivePaths = fileNames.map((filename) => archivePaths.get(filename));
  execFileSync('unzip', ['-q', '-o', imageArchive, ...selectedArchivePaths, '-d', imageDirectory], {
    stdio: 'inherit'
  });
  for (const filename of fileNames) {
    const relativePath = archivePaths.get(filename);
    const imagePath = join(imageDirectory, ...relativePath.split('/'));
    const file = await stat(imagePath);
    if (!file.isFile() || file.size === 0) {
      throw new Error('Extracted held-out image is missing or empty: ' + filename);
    }
  }

  const manifest = {
    schemaVersion: 1,
    dataset: DATASET,
    attribution:
      'Moroccan Official Gazette (Bulletin Officiel) Arabic text-line corpus, Zenodo DOI 10.5281/zenodo.21702529',
    imagesArchiveSha256: await digestFile(imageArchive),
    holdoutSha256: await digestFile(holdoutPath),
    lineCount: records.length,
    imageCount: fileNames.length,
    publisherChecksumsMd5: DATASET.files['checksums.txt'].checksum,
    sha256Source: 'https://zenodo.org/api/records/21702529/files/checksums.txt/content',
    sourceTextOrder: 'Unicode logical (memory) order, unnormalized',
    trainingDataDownloaded: false,
    imagePathByFilename: Object.fromEntries(
      fileNames.map((filename) => [filename, archivePaths.get(filename)])
    ),
    outputFiles: {
      imagesDirectory: 'images/',
      holdout: 'real_holdout_test.jsonl',
      hashSource: 'Zenodo publisher checksums.txt; official values are pinned in the script'
    }
  };
  await writeFile(
    join(outputDirectory, 'corpus-manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );

  process.stdout.write(
    'Prepared ' +
      records.length +
      ' publisher-defined Arabic held-out lines. Training corpus was not downloaded.\n'
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error) + '\n');
    process.exitCode = 1;
  });
}

export { DATASET, digest, parseChecksums, parseJsonl, validateArchiveEntries };

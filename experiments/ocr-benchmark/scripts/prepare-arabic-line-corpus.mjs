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
    'images.zip': {
      url: 'https://zenodo.org/records/21702529/files/images.zip?download=1',
      sha256: 'e5836edf3bba4a4b49ed6cb2018cc08fcf0f026d48605fe14a329acf6fda3f75'
    },
    'real_holdout_test.jsonl': {
      url: 'https://zenodo.org/records/21702529/files/real_holdout_test.jsonl?download=1',
      sha256: 'c5cc4af3d9731d740ac54cec765c7ad17afa5fd1b6534013a056f51cd988119d'
    },
    'checksums.txt': {
      url: 'https://zenodo.org/records/21702529/files/checksums.txt?download=1'
    }
  },
  expectedLines: 1212
};

function digest(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function digestFile(path) {
  const content = await readFile(path);
  return digest(content);
}

async function downloadVerified(name, destination) {
  const metadata = DATASET.files[name];
  if (!metadata) throw new Error('Unpinned dataset file: ' + name);
  await mkdir(resolve(destination, '..'), { recursive: true });

  try {
    if (metadata.sha256 && (await digestFile(destination)) === metadata.sha256) {
      process.stdout.write('Reusing verified ' + name + '\n');
      return;
    }
  } catch {
    // Missing or incomplete file; download it again.
  }

  await rm(destination, { force: true });
  const response = await fetch(metadata.url, { redirect: 'follow' });
  if (!response.ok || !response.body) {
    throw new Error('Could not download ' + name + ': HTTP ' + response.status);
  }

  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination));
  const actual = await digestFile(destination);
  if (metadata.sha256 && actual !== metadata.sha256) {
    await rm(destination, { force: true });
    throw new Error(name + ' SHA-256 mismatch: expected ' + metadata.sha256 + ', got ' + actual);
  }
  process.stdout.write(
    'Downloaded ' +
      name +
      (metadata.sha256
        ? ' and verified SHA-256 ' + actual
        : '; file hashes will be checked against this list') +
      '\n'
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
  const holdoutPath = join(outputDirectory, 'real_holdout_test.jsonl');
  const checksumsPath = join(outputDirectory, 'checksums.txt');
  await downloadVerified('checksums.txt', checksumsPath);

  const checksumText = await readFile(checksumsPath, 'utf8');
  const checksumEntries = new Map();
  for (const line of checksumText.split(/\r?\n/u).filter(Boolean)) {
    const fields = line.trim().split(/\s+/u);
    if (fields.length !== 2 || !/^[a-f0-9]{64}$/u.test(fields[0])) {
      throw new Error('Official checksums.txt contains an invalid row');
    }
    checksumEntries.set(fields[1], fields[0]);
  }
  for (const [name, metadata] of Object.entries(DATASET.files)) {
    if (metadata.sha256 && checksumEntries.get(name) !== metadata.sha256) {
      throw new Error('Official checksums.txt does not match the pinned ' + name + ' digest');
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
    sourceTextOrder: 'Unicode logical (memory) order, unnormalized',
    trainingDataDownloaded: false,
    imagePathByFilename: Object.fromEntries(
      fileNames.map((filename) => [filename, archivePaths.get(filename)])
    ),
    outputFiles: {
      imagesDirectory: 'images/',
      holdout: 'real_holdout_test.jsonl',
      checksums: 'checksums.txt'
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

export { DATASET, digest, parseJsonl, validateArchiveEntries };

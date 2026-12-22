#!/usr/bin/env node
/**
 * Run qpdf --check and PDF.js text/geometry inspection against the seven
 * hash-pinned synthetic damaged-PDF candidates.
 *
 * Inputs are fetched from the exact upstream Git revision declared in the
 * manifest, verified by byte count, SHA-256 and Git blob SHA, written to a
 * temporary directory, parsed in bounded child processes, and deleted.
 * The output is JSON parser evidence only; PDF bytes are never uploaded.
 */

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const DEFAULT_MANIFEST = 'experiments/damaged-pdf-corpus/candidates.json';
const DEFAULT_OUTPUT = 'artifacts/damaged-pdf-corpus/reader-baseline.json';
const COMMAND_TIMEOUT_MS = 20_000;
const MAX_BUFFER_BYTES = 2 * 1024 * 1024;

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function gitBlobSha(bytes) {
  const header = Buffer.from('blob ' + bytes.length + '\0', 'utf8');
  return createHash('sha1').update(header).update(bytes).digest('hex');
}

function parseArgs(argv) {
  const result = { manifest: DEFAULT_MANIFEST, output: DEFAULT_OUTPUT, worker: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--manifest' && argv[index + 1]) {
      result.manifest = argv[++index];
    } else if (arg === '--output' && argv[index + 1]) {
      result.output = argv[++index];
    } else if (arg === '--pdfjs-worker' && argv[index + 1]) {
      result.worker = argv[++index];
    } else {
      throw new Error('Unknown or incomplete argument: ' + arg);
    }
  }
  return result;
}

function runBounded(command, args, extraEnv = {}, addressSpaceKiB = 1_048_576) {
  // Limits apply inside the child before exec; the parent timeout is a second
  // guard for hangs in native code or parsers that ignore CPU signals.
  const limitAndExec = [
    'ulimit -t 15',
    'ulimit -v ' + addressSpaceKiB,
    'ulimit -f 16384',
    'ulimit -n 64',
    'exec "$@"'
  ].join('; ');
  const result = spawnSync('bash', ['-c', limitAndExec, 'pdf-reader-baseline', command, ...args], {
    encoding: 'utf8',
    timeout: COMMAND_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER_BYTES,
    env: { ...process.env, ...extraEnv }
  });

  return {
    exitCode: result.status,
    signal: result.signal,
    timedOut: result.error?.code === 'ETIMEDOUT',
    spawnError: result.error
      ? String(result.error.code ?? 'ERROR') + ': ' + result.error.message
      : null,
    stdout: (result.stdout ?? '').slice(0, MAX_BUFFER_BYTES),
    stderr: (result.stderr ?? '').slice(0, MAX_BUFFER_BYTES)
  };
}

function lastJsonLine(stdout) {
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim());
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]);
    } catch {
      // Parser diagnostics may precede the final machine-readable record.
    }
  }
  return null;
}

async function runPdfJsWorker(pdfPath) {
  const warnings = [];
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = (...args) => warnings.push(args.map(String).join(' '));
  console.error = (...args) => warnings.push(args.map(String).join(' '));

  let pdfjs;
  try {
    try {
      pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    } catch (error) {
      process.stdout.write(
        JSON.stringify({
          status: 'runtime-error',
          error: 'Unable to load the pinned pdfjs-dist runtime: ' + error.message
        }) + '\n'
      );
      process.exitCode = 2;
      return;
    }

    let loadingTask;
    try {
      const bytes = await readFile(pdfPath);
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
        useSystemFonts: true,
        disableAutoFetch: true,
        disableStream: true,
        verbosity: pdfjs.VerbosityLevel.WARNINGS
      });
      const document = await loadingTask.promise;
      if (document.numPages > 100) {
        throw new Error(
          'Unexpected page count ' + document.numPages + '; refusing to enumerate over 100 pages.'
        );
      }

      const pageCount = document.numPages;
      const pages = [];
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const textContent = await page.getTextContent();
        const text = textContent.items
          .filter((item) => typeof item.str === 'string')
          .map((item) => item.str)
          .join('');
        pages.push({
          pageNumber,
          widthPoints: Number(viewport.width.toFixed(3)),
          heightPoints: Number(viewport.height.toFixed(3)),
          rotation: page.rotate,
          textCharacterCount: Array.from(text).length,
          textSha256: sha256(Buffer.from(text, 'utf8'))
        });
        page.cleanup();
      }

      await document.destroy();
      process.stdout.write(
        JSON.stringify({
          status: 'opened',
          pdfjsVersion: pdfjs.version,
          pageCount,
          pages,
          warnings
        }) + '\n'
      );
    } catch (error) {
      if (loadingTask) {
        await loadingTask.destroy().catch(() => {});
      }
      process.stdout.write(
        JSON.stringify({
          status: 'parser-rejected',
          pdfjsVersion: pdfjs?.version ?? null,
          error: error.message,
          warnings
        }) + '\n'
      );
    }
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
}

async function fetchPinnedPdf(source, fixture) {
  const repository = source.repository.replace('https://github.com/', '');
  const url =
    'https://raw.githubusercontent.com/' +
    repository +
    '/' +
    source.revision +
    '/static/' +
    fixture.id +
    '.pdf';
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    throw new Error(fixture.id + ': upstream fetch failed (' + response.status + ') from ' + url);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const observed = {
    byteCount: bytes.length,
    sha256: sha256(bytes),
    gitBlobSha: gitBlobSha(bytes)
  };
  if (observed.byteCount !== fixture.size_bytes) {
    throw new Error(
      fixture.id +
        ': byte-count mismatch; expected ' +
        fixture.size_bytes +
        ', got ' +
        observed.byteCount
    );
  }
  if (observed.sha256 !== fixture.sha256) {
    throw new Error(
      fixture.id + ': SHA-256 mismatch; expected ' + fixture.sha256 + ', got ' + observed.sha256
    );
  }
  if (observed.gitBlobSha !== fixture.source_blob_sha) {
    throw new Error(
      fixture.id +
        ': Git blob SHA mismatch; expected ' +
        fixture.source_blob_sha +
        ', got ' +
        observed.gitBlobSha
    );
  }
  return { bytes, url, observed };
}

async function runBaseline({ manifestPath, outputPath }) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.status !== 'integrity-verified-partially-baselined') {
    throw new Error('Unexpected manifest status: ' + manifest.status);
  }
  if (!Array.isArray(manifest.fixtures) || manifest.fixtures.length !== 7) {
    throw new Error('Expected exactly seven pinned pilot fixtures.');
  }

  const qpdfVersion = runBounded('qpdf', ['--version']);
  if (qpdfVersion.spawnError || qpdfVersion.timedOut || qpdfVersion.exitCode !== 0) {
    throw new Error(
      'qpdf is unavailable or failed to start: ' + (qpdfVersion.spawnError ?? qpdfVersion.stderr)
    );
  }

  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'pdf-damaged-baseline-'));
  const results = [];
  const runtimeFailures = [];
  try {
    for (const fixture of manifest.fixtures) {
      const { bytes, url, observed } = await fetchPinnedPdf(manifest.source, fixture);
      const pdfPath = path.join(temporaryDirectory, fixture.id + '.pdf');
      await writeFile(pdfPath, bytes, { flag: 'wx' });

      const qpdf = runBounded('qpdf', ['--check', pdfPath]);
      if (qpdf.spawnError || qpdf.timedOut) {
        throw new Error(
          fixture.id + ': qpdf process failed to run: ' + (qpdf.spawnError ?? 'timeout')
        );
      }

      // V8 uses virtual address space for its runtime and workers; keep the
      // JavaScript heap capped separately while allowing a larger address range.
      const pdfjsProcess = runBounded(
        process.execPath,
        [
          '--no-experimental-fetch',
          '--max-old-space-size=512',
          SCRIPT_PATH,
          '--pdfjs-worker',
          pdfPath
        ],
        {},
        8_388_608
      );
      const pdfjs = lastJsonLine(pdfjsProcess.stdout);
      const pdfjsRuntimeFailed =
        pdfjsProcess.spawnError ||
        pdfjsProcess.timedOut ||
        pdfjs?.status === 'runtime-error' ||
        !pdfjs;
      if (pdfjsRuntimeFailed) {
        runtimeFailures.push({
          fixtureId: fixture.id,
          exitCode: pdfjsProcess.exitCode,
          signal: pdfjsProcess.signal,
          timedOut: pdfjsProcess.timedOut,
          spawnError: pdfjsProcess.spawnError,
          stdout: pdfjsProcess.stdout,
          stderr: pdfjsProcess.stderr,
          result: pdfjs
        });
      }

      results.push({
        fixtureId: fixture.id,
        corruptionClass: fixture.corruption_class,
        source: {
          url,
          revision: manifest.source.revision,
          catalogBlobSha: manifest.source.catalog_blob_sha,
          sourceBlobSha: fixture.source_blob_sha,
          byteCount: observed.byteCount,
          sha256: observed.sha256,
          gitBlobSha: observed.gitBlobSha
        },
        qpdf: {
          command: 'qpdf --check',
          ...qpdf
        },
        pdfjs: pdfjs ?? { status: 'runtime-error', error: 'PDF.js worker produced no JSON result' },
        pdfjsProcess: {
          exitCode: pdfjsProcess.exitCode,
          signal: pdfjsProcess.signal,
          timedOut: pdfjsProcess.timedOut,
          stderr: pdfjsProcess.stderr
        }
      });
      await rm(pdfPath, { force: true });
    }
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }

  const report = {
    schemaVersion: 1,
    purpose: 'bounded-qpdf-and-pdfjs-parser-baseline',
    generatedAt: new Date().toISOString(),
    manifest: path.relative(process.cwd(), manifestPath),
    sourceRevision: manifest.source.revision,
    catalogBlobSha: manifest.source.catalog_blob_sha,
    parsers: {
      qpdf: qpdfVersion.stdout.trim(),
      pdfjs: 'pdfjs-dist from the repository lockfile'
    },
    runtimeFailures,
    limits: {
      cpuSeconds: 15,
      qpdfAddressSpaceBytes: 1_073_741_824,
      pdfjsAddressSpaceBytes: 4_294_967_296,
      outputFileBytes: 8_388_608,
      openFiles: 64,
      wallClockMs: COMMAND_TIMEOUT_MS,
      pdfjsHeapMiB: 512,
      network:
        'used only by the parent process to fetch pinned input bytes; parser child processes receive local files only'
    },
    results,
    limitations: [
      'qpdf --check and PDF.js parsing/text extraction are parser observations, not repair success.',
      'No PDF bytes or raster outputs are copied into the repository.',
      'Page text hashes and geometry do not replace pixel-preservation comparison.',
      'All seven files are synthetic mutations of a single generated base.',
      'No fixture is promoted to an accepted repair-success target by this run.'
    ]
  };

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  process.stdout.write('Wrote qpdf/PDF.js baseline JSON to ' + outputPath + '\n');
  if (runtimeFailures.length > 0) {
    process.stderr.write('PDF.js runtime failures were recorded in the JSON artifact.\n');
    process.exitCode = 1;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.worker) {
    await runPdfJsWorker(args.worker);
    return;
  }
  await runBaseline({ manifestPath: args.manifest, outputPath: args.output });
}

main().catch((error) => {
  process.stderr.write((error.stack ?? error.message) + '\n');
  process.exitCode = 1;
});

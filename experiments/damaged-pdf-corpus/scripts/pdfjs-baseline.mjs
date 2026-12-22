#!/usr/bin/env node
/**
 * PDF.js read-only baseline for one already hash-verified local PDF.
 * Reads page count, first-page geometry, and extracted text. It does not alter
 * the PDF or fetch anything; bytes are supplied from a local file.
 */

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

const input = process.argv[2];
if (!input) {
  process.stderr.write('Usage: node pdfjs-baseline.mjs <local-pdf-path>\n');
  process.exitCode = 2;
} else {
  let document;
  let loadingTask;
  try {
    const bytes = await readFile(input);
    loadingTask = getDocument({
      data: new Uint8Array(bytes),
      verbosity: VerbosityLevel.ERRORS,
      isEvalSupported: false,
      useSystemFonts: false
    });
    document = await loadingTask.promise;
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const text = content.items
      .filter((item) => typeof item.str === 'string')
      .map((item) => item.str)
      .join(' ');
    const result = {
      status: 'opened',
      numPages: document.numPages,
      firstPage: {
        widthPoints: viewport.width,
        heightPoints: viewport.height,
        textItemCount: content.items.length,
        textUtf8Bytes: Buffer.byteLength(text, 'utf8'),
        textSha256: createHash('sha256').update(text, 'utf8').digest('hex'),
        textPreview: text.slice(0, 250)
      }
    };
    process.stdout.write(JSON.stringify(result) + '\n');
    await page.cleanup();
  } catch (error) {
    process.stdout.write(
      JSON.stringify({
        status: 'rejected-or-failed',
        errorName: error?.name ?? 'Error',
        errorMessage: String(error?.message ?? error).slice(0, 2000)
      }) + '\n'
    );
  } finally {
    if (loadingTask) {
      await loadingTask.destroy();
    }
  }
}

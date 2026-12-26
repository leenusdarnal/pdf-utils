import { readFile } from 'node:fs/promises';
import * as prettier from 'prettier';
import { test } from '@playwright/test';

test('diagnostic: print Prettier output for PDF Studio files', async () => {
  for (const filePath of ['src/lib/components/PdfStudio.svelte', 'e2e/pdf-studio.spec.ts']) {
    const source = await readFile(filePath, 'utf8');
    const options = await prettier.resolveConfig(filePath);
    const output = await prettier.format(source, { ...options, filepath: filePath });
    console.log(`PRETTIER_OUTPUT_BEGIN:${filePath}\n${output}\nPRETTIER_OUTPUT_END:${filePath}`);
  }

  throw new Error('Diagnostic formatter output captured; remove this temporary test.');
});

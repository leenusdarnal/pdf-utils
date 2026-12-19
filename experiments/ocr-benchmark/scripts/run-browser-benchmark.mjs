#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';

const engine = process.argv[2];
if (!['paddleocr-js', 'tesseract-js'].includes(engine)) {
  throw new Error(
    'Usage: node experiments/ocr-benchmark/scripts/run-browser-benchmark.mjs paddleocr-js|tesseract-js'
  );
}

const root = process.cwd();
const port = 4179;
const url = `http://127.0.0.1:${port}`;
const vite = spawn(
  process.execPath,
  [
    resolve(root, 'node_modules/vite/bin/vite.js'),
    'preview',
    '--config',
    'experiments/ocr-benchmark/vite.config.ts',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort'
  ],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }
);
let serverOutput = '';
vite.stdout.on('data', (chunk) => (serverOutput += chunk.toString()));
vite.stderr.on('data', (chunk) => (serverOutput += chunk.toString()));

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (vite.exitCode !== null) {
      throw new Error(`Vite exited before becoming ready:\n${serverOutput}`);
    }
    try {
      const response = await fetch(url);
      ready = response.ok;
      if (ready) break;
    } catch {
      // The server is still starting.
    }
    await delay(1000);
  }
  if (!ready) throw new Error(`Vite did not become ready:\n${serverOutput}`);

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ acceptDownloads: true });
  page.on('console', (message) => {
    if (message.type() === 'error') process.stderr.write(`[browser] ${message.text()}\n`);
  });
  page.on('pageerror', (error) => process.stderr.write(`[pageerror] ${error.message}\n`));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('#engine').selectOption(engine);
  await page.locator('#run').click();

  await page.waitForFunction(
    () => {
      const status = document.querySelector('#status')?.textContent ?? '';
      const runButton = document.querySelector('#run');
      return (
        status.startsWith('Completed.') ||
        (!!status && runButton instanceof HTMLButtonElement && !runButton.disabled)
      );
    },
    null,
    { timeout: 45 * 60 * 1000, polling: 1000 }
  );

  const status = await page.locator('#status').textContent();
  if (!status?.startsWith('Completed.')) {
    const diagnostics = await page.locator('#results').textContent();
    throw new Error(`${engine} benchmark failed: ${status}\n${diagnostics}\n${serverOutput}`);
  }

  const destination = resolve(root, 'artifacts/ocr-benchmark');
  await mkdir(destination, { recursive: true });
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#download').click();
  const download = await downloadPromise;
  const outputPath = resolve(destination, `${engine}.jsonl`);
  await download.saveAs(outputPath);
  process.stdout.write(`Saved ${engine} benchmark results to ${outputPath}\n`);
  process.stdout.write((await page.locator('#results').textContent()) ?? '');
} finally {
  await browser?.close();
  vite.kill('SIGTERM');
}

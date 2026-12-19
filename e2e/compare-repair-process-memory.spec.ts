import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const PAGE_COUNT = 40;
const ROUNDS = 2;

async function makePdf(label: string, changedPage?: number): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= PAGE_COUNT; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText(
      label + ' memory profile page ' + pageNumber + (pageNumber === changedPage ? ' UPDATED' : ''),
      { x: 48, y: 720, size: 14, font }
    );
  }
  return Buffer.from(await document.save());
}

function readChromiumRssBytes(): number {
  const result = spawnSync('ps', ['-eo', 'pid,ppid,rss,args'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Unable to read Chromium process RSS: ' + result.stderr);
  const rows = result.stdout.split('\n').slice(1);
  const chromiumRows = rows.filter((row) => /chrome|chromium|headless_shell/u.test(row));
  const rssKb = chromiumRows.reduce((total, row) => {
    const columns = row.trim().split(/\s+/u);
    const value = Number(columns[2]);
    return Number.isFinite(value) ? total + value : total;
  }, 0);
  if (!chromiumRows.length || rssKb <= 0) {
    throw new Error('No Chromium browser/renderer process RSS was found.');
  }
  return rssKb * 1024;
}

async function readChromiumMemoryStats(): Promise<{
  rssBytes: number;
  pssBytes: number;
  privateBytes: number;
}> {
  const result = spawnSync('ps', ['-eo', 'pid,rss,args'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Unable to list Chromium processes: ' + result.stderr);
  const processes = result.stdout.split('\\n').slice(1).flatMap((row) => {
    const match = row.trim().match(/^(\\d+)\\s+(\\d+)\\s+(.+)$/u);
    return match && /chrome|chromium|headless_shell/u.test(match[3])
      ? [{ pid: Number(match[1]), rssBytes: Number(match[2]) * 1024 }]
      : [];
  });
  if (!processes.length) throw new Error('No Chromium processes found for PSS sampling.');

  let rssBytes = 0;
  let pssBytes = 0;
  let privateBytes = 0;
  let sampled = 0;
  for (const process of processes) {
    rssBytes += process.rssBytes;
    try {
      const rollup = await readFile('/proc/' + process.pid + '/smaps_rollup', 'utf8');
      const readKb = (name: string) => {
        const match = rollup.match(new RegExp('^' + name + ':\\\\s+(\\\\d+)\\\\s+kB

async function readJsHeapBytes(client: CdpSession): Promise<number> {
  await client.send('HeapProfiler.collectGarbage');
  const response = (await client.send('Performance.getMetrics')) as {
    metrics: Array<{ name: string; value: number }>;
  };
  const value = response.metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value;
  if (typeof value !== 'number') throw new Error('Chromium did not report JSHeapUsedSize.');
  return value;
}

test('profiles Chromium process RSS and JS heap across repeated Compare and Repair runs', async ({
  page,
  browserName
}) => {
  test.skip(
    process.platform !== 'linux' || browserName !== 'chromium',
    'Process RSS sampling targets Linux Chromium only.'
  );
  test.setTimeout(360_000);

  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  await client.send('HeapProfiler.enable');
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  const baselineRssBytes = readChromiumRssBytes();
  const baselineHeapBytes = await readJsHeapBytes(client);
  const samples: Array<{
    round: number;
    operation: 'compare' | 'repair';
    peakProcessRssBytes: number;
    postCleanupProcessRssBytes: number;
    postCleanupHeapBytes: number;
  }> = [];

  for (let round = 1; round <= ROUNDS; round += 1) {
    const [baseline, updated] = await Promise.all([
      makePdf('BASELINE ' + round),
      makePdf('BASELINE ' + round, 20)
    ]);

    await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
    await page.locator('#compare-baseline-input').setInputFiles({
      name: 'memory-baseline.pdf',
      mimeType: 'application/pdf',
      buffer: baseline
    });
    await page.locator('#compare-updated-input').setInputFiles({
      name: 'memory-updated.pdf',
      mimeType: 'application/pdf',
      buffer: updated
    });

    let peakRss = readChromiumRssBytes();
    const sampler = setInterval(() => {
      try {
        peakRss = Math.max(peakRss, readChromiumRssBytes());
      } catch {
        // A transient process-list failure should not hide the final measurement.
      }
    }, 250);
    try {
      await page.getByRole('button', { name: 'Compare PDFs' }).click();
      await expect(page.getByRole('status')).toContainText('Comparison complete.', {
        timeout: 120_000
      });
      peakRss = Math.max(peakRss, readChromiumRssBytes());
    } finally {
      clearInterval(sampler);
    }

    await page.goto('/');
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    samples.push({
      round,
      operation: 'compare',
      peakProcessRssBytes: peakRss,
      postCleanupProcessRssBytes: readChromiumRssBytes(),
      postCleanupHeapBytes: await readJsHeapBytes(client)
    });

    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'memory-repair.pdf',
      mimeType: 'application/pdf',
      buffer: baseline
    });
    peakRss = readChromiumRssBytes();
    const repairSampler = setInterval(() => {
      try {
        peakRss = Math.max(peakRss, readChromiumRssBytes());
      } catch {
        // Preserve the last valid RSS sample.
      }
    }, 250);
    try {
      await page.getByRole('button', { name: 'Repair & verify' }).click();
      await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
        timeout: 120_000
      });
      peakRss = Math.max(peakRss, readChromiumRssBytes());
    } finally {
      clearInterval(repairSampler);
    }

    await page.goto('/');
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    samples.push({
      round,
      operation: 'repair',
      peakProcessRssBytes: peakRss,
      postCleanupProcessRssBytes: readChromiumRssBytes(),
      postCleanupHeapBytes: await readJsHeapBytes(client)
    });
  }

  console.log(
    '[compare-repair-process-memory] ' +
      JSON.stringify({
        pageCount: PAGE_COUNT,
        rounds: ROUNDS,
        baselineProcessRssBytes: baselineRssBytes,
        baselineJsHeapBytes: baselineHeapBytes,
        samples
      })
  );
  expect(samples).toHaveLength(ROUNDS * 2);
  expect(samples.every((sample) => sample.peakProcessRssBytes > 0)).toBe(true);
  expect(samples.every((sample) => sample.postCleanupProcessRssBytes > 0)).toBe(true);
  await client.detach();
});

async function makeScannedPdf(pageCount: number): Promise<Buffer> {
  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const source = await PDFDocument.load(Buffer.from(encoded.replace(/\s+/gu, ''), 'base64'));
  const sourcePageIndices = source.getPageIndices();
  if (sourcePageIndices.length === 0) throw new Error('The scanned PDF fixture has no pages.');

  const output = await PDFDocument.create();
  for (let offset = 0; offset < pageCount; offset += sourcePageIndices.length) {
    const indices = sourcePageIndices.slice(
      0,
      Math.min(sourcePageIndices.length, pageCount - offset)
    );
    const pages = await output.copyPages(source, indices);
    pages.forEach((page) => output.addPage(page));
  }
  return Buffer.from(await output.save());
}

test('profiles scan-heavy Compare and Repair cancellation, worker cleanup, and repeat runs', async ({
  page,
  browserName
}) => {
  test.skip(
    process.platform !== 'linux' || browserName !== 'chromium',
    'Scan-heavy process and worker profiling targets Linux Chromium.'
  );
  test.setTimeout(360_000);

  await page.addInitScript(() => {
    const active = new Set<Worker>();
    Object.defineProperty(window, '__phase10WorkerCount', {
      configurable: true,
      get: () => active.size
    });
    const OriginalWorker = window.Worker;
    window.Worker = new Proxy(OriginalWorker, {
      construct(target, args) {
        const worker = Reflect.construct(target, args) as Worker;
        active.add(worker);
        const terminate = worker.terminate.bind(worker);
        worker.terminate = () => {
          active.delete(worker);
          terminate();
        };
        return worker;
      }
    });
  });

  const scanned = await makeScannedPdf(12);
  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  await client.send('HeapProfiler.enable');
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  const readWorkerCount = () =>
    page.evaluate(
      () => (window as Window & { __phase10WorkerCount?: number }).__phase10WorkerCount ?? 0
    );
  const waitForWorkerCleanup = async () => {
    await expect.poll(readWorkerCount, { timeout: 15_000 }).toBe(0);
  };
  const memorySamples: Array<{
    checkpoint: string;
    processRssBytes: number;
    jsHeapBytes: number;
    activeWorkers: number;
  }> = [];
  const sample = async (checkpoint: string) => {
    memorySamples.push({
      checkpoint,
      processRssBytes: readChromiumRssBytes(),
      jsHeapBytes: await readJsHeapBytes(client),
      activeWorkers: await readWorkerCount()
    });
  };

  await sample('scanned-baseline');

  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
  const comparisonInputs = [
    { name: 'scanned-baseline.pdf', mimeType: 'application/pdf', buffer: scanned },
    { name: 'scanned-updated.pdf', mimeType: 'application/pdf', buffer: scanned }
  ];
  await page.locator('#compare-baseline-input').setInputFiles(comparisonInputs[0]);
  await page.locator('#compare-updated-input').setInputFiles(comparisonInputs[1]);
  await page.getByRole('button', { name: 'Compare PDFs' }).click();
  await expect(page.getByRole('progressbar', { name: 'PDF comparison progress' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toContainText('Comparison cancelled.', {
    timeout: 30_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-compare-cancelled');

  await page.getByRole('button', { name: 'Compare PDFs' }).click();
  await expect(page.getByRole('status')).toContainText('Comparison complete.', {
    timeout: 120_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-compare-completed');

  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'scanned-repair.pdf',
    mimeType: 'application/pdf',
    buffer: scanned
  });
  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(
    page.getByRole('progressbar', { name: 'PDF repair verification progress' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toContainText('Repair cancelled.', {
    timeout: 30_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-repair-cancelled');

  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 120_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-repair-completed');

  await page.waitForTimeout(3000);\n  await waitForWorkerCleanup();\n  await sample('scanned-post-idle-3s');\n\n  expect(memorySamples).toHaveLength(6);
  expect(memorySamples.every((entry) => entry.processRssBytes > 0)).toBe(true);
  expect(memorySamples.every((entry) => entry.activeWorkers === 0)).toBe(true);
  expect(Math.max(...memorySamples.map((entry) => entry.jsHeapBytes))).toBeLessThan(
    512 * 1024 * 1024
  );

  console.log(
    '[compare-repair-scanned-memory-profile] ' +
      JSON.stringify({
        fixture: 'e2e/fixtures/external-cc0/sample-scanned.pdf.b64',
        sourcePageCount: 3,
        generatedPageCount: 12,
        fixtureBytes: scanned.byteLength,
        memorySamples
      })
  );
  await client.detach();
});
, 'mu'));
        return match ? Number(match[1]) * 1024 : 0;
      };
      const pss = readKb('Pss');
      if (pss <= 0) continue;
      pssBytes += pss;
      privateBytes += readKb('Private_Clean') + readKb('Private_Dirty');
      sampled += 1;
    } catch {
      // Chromium processes may exit between ps and smaps_rollup reads.
    }
  }
  if (!sampled) throw new Error('No readable Chromium smaps_rollup PSS samples were collected.');
  return { rssBytes, pssBytes, privateBytes };
}

type CdpSession = Awaited<ReturnType<BrowserContext['newCDPSession']>>;

async function readJsHeapBytes(client: CdpSession): Promise<number> {
  await client.send('HeapProfiler.collectGarbage');
  const response = (await client.send('Performance.getMetrics')) as {
    metrics: Array<{ name: string; value: number }>;
  };
  const value = response.metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value;
  if (typeof value !== 'number') throw new Error('Chromium did not report JSHeapUsedSize.');
  return value;
}

test('profiles Chromium process RSS and JS heap across repeated Compare and Repair runs', async ({
  page,
  browserName
}) => {
  test.skip(
    process.platform !== 'linux' || browserName !== 'chromium',
    'Process RSS sampling targets Linux Chromium only.'
  );
  test.setTimeout(360_000);

  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  await client.send('HeapProfiler.enable');
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  const baselineRssBytes = readChromiumRssBytes();
  const baselineHeapBytes = await readJsHeapBytes(client);
  const samples: Array<{
    round: number;
    operation: 'compare' | 'repair';
    peakProcessRssBytes: number;
    postCleanupProcessRssBytes: number;
    postCleanupHeapBytes: number;
  }> = [];

  for (let round = 1; round <= ROUNDS; round += 1) {
    const [baseline, updated] = await Promise.all([
      makePdf('BASELINE ' + round),
      makePdf('BASELINE ' + round, 20)
    ]);

    await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
    await page.locator('#compare-baseline-input').setInputFiles({
      name: 'memory-baseline.pdf',
      mimeType: 'application/pdf',
      buffer: baseline
    });
    await page.locator('#compare-updated-input').setInputFiles({
      name: 'memory-updated.pdf',
      mimeType: 'application/pdf',
      buffer: updated
    });

    let peakRss = readChromiumRssBytes();
    const sampler = setInterval(() => {
      try {
        peakRss = Math.max(peakRss, readChromiumRssBytes());
      } catch {
        // A transient process-list failure should not hide the final measurement.
      }
    }, 250);
    try {
      await page.getByRole('button', { name: 'Compare PDFs' }).click();
      await expect(page.getByRole('status')).toContainText('Comparison complete.', {
        timeout: 120_000
      });
      peakRss = Math.max(peakRss, readChromiumRssBytes());
    } finally {
      clearInterval(sampler);
    }

    await page.goto('/');
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    samples.push({
      round,
      operation: 'compare',
      peakProcessRssBytes: peakRss,
      postCleanupProcessRssBytes: readChromiumRssBytes(),
      postCleanupHeapBytes: await readJsHeapBytes(client)
    });

    await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
    await page.locator('#repair-pdf-input').setInputFiles({
      name: 'memory-repair.pdf',
      mimeType: 'application/pdf',
      buffer: baseline
    });
    peakRss = readChromiumRssBytes();
    const repairSampler = setInterval(() => {
      try {
        peakRss = Math.max(peakRss, readChromiumRssBytes());
      } catch {
        // Preserve the last valid RSS sample.
      }
    }, 250);
    try {
      await page.getByRole('button', { name: 'Repair & verify' }).click();
      await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
        timeout: 120_000
      });
      peakRss = Math.max(peakRss, readChromiumRssBytes());
    } finally {
      clearInterval(repairSampler);
    }

    await page.goto('/');
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    samples.push({
      round,
      operation: 'repair',
      peakProcessRssBytes: peakRss,
      postCleanupProcessRssBytes: readChromiumRssBytes(),
      postCleanupHeapBytes: await readJsHeapBytes(client)
    });
  }

  console.log(
    '[compare-repair-process-memory] ' +
      JSON.stringify({
        pageCount: PAGE_COUNT,
        rounds: ROUNDS,
        baselineProcessRssBytes: baselineRssBytes,
        baselineJsHeapBytes: baselineHeapBytes,
        samples
      })
  );
  expect(samples).toHaveLength(ROUNDS * 2);
  expect(samples.every((sample) => sample.peakProcessRssBytes > 0)).toBe(true);
  expect(samples.every((sample) => sample.postCleanupProcessRssBytes > 0)).toBe(true);
  await client.detach();
});

async function makeScannedPdf(pageCount: number): Promise<Buffer> {
  const encoded = await readFile(
    new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
    'utf8'
  );
  const source = await PDFDocument.load(Buffer.from(encoded.replace(/\s+/gu, ''), 'base64'));
  const sourcePageIndices = source.getPageIndices();
  if (sourcePageIndices.length === 0) throw new Error('The scanned PDF fixture has no pages.');

  const output = await PDFDocument.create();
  for (let offset = 0; offset < pageCount; offset += sourcePageIndices.length) {
    const indices = sourcePageIndices.slice(
      0,
      Math.min(sourcePageIndices.length, pageCount - offset)
    );
    const pages = await output.copyPages(source, indices);
    pages.forEach((page) => output.addPage(page));
  }
  return Buffer.from(await output.save());
}

test('profiles scan-heavy Compare and Repair cancellation, worker cleanup, and repeat runs', async ({
  page,
  browserName
}) => {
  test.skip(
    process.platform !== 'linux' || browserName !== 'chromium',
    'Scan-heavy process and worker profiling targets Linux Chromium.'
  );
  test.setTimeout(360_000);

  await page.addInitScript(() => {
    const active = new Set<Worker>();
    Object.defineProperty(window, '__phase10WorkerCount', {
      configurable: true,
      get: () => active.size
    });
    const OriginalWorker = window.Worker;
    window.Worker = new Proxy(OriginalWorker, {
      construct(target, args) {
        const worker = Reflect.construct(target, args) as Worker;
        active.add(worker);
        const terminate = worker.terminate.bind(worker);
        worker.terminate = () => {
          active.delete(worker);
          terminate();
        };
        return worker;
      }
    });
  });

  const scanned = await makeScannedPdf(12);
  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  await client.send('HeapProfiler.enable');
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  const readWorkerCount = () =>
    page.evaluate(
      () => (window as Window & { __phase10WorkerCount?: number }).__phase10WorkerCount ?? 0
    );
  const waitForWorkerCleanup = async () => {
    await expect.poll(readWorkerCount, { timeout: 15_000 }).toBe(0);
  };
  const memorySamples: Array<{
    checkpoint: string;
    processRssBytes: number;
    jsHeapBytes: number;
    activeWorkers: number;
  }> = [];
  const sample = async (checkpoint: string) => {
    memorySamples.push({
      checkpoint,
      processRssBytes: readChromiumRssBytes(),
      jsHeapBytes: await readJsHeapBytes(client),
      activeWorkers: await readWorkerCount()
    });
  };

  await sample('scanned-baseline');

  await page.getByRole('button', { name: 'Open PDF comparison tool' }).click();
  const comparisonInputs = [
    { name: 'scanned-baseline.pdf', mimeType: 'application/pdf', buffer: scanned },
    { name: 'scanned-updated.pdf', mimeType: 'application/pdf', buffer: scanned }
  ];
  await page.locator('#compare-baseline-input').setInputFiles(comparisonInputs[0]);
  await page.locator('#compare-updated-input').setInputFiles(comparisonInputs[1]);
  await page.getByRole('button', { name: 'Compare PDFs' }).click();
  await expect(page.getByRole('progressbar', { name: 'PDF comparison progress' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toContainText('Comparison cancelled.', {
    timeout: 30_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-compare-cancelled');

  await page.getByRole('button', { name: 'Compare PDFs' }).click();
  await expect(page.getByRole('status')).toContainText('Comparison complete.', {
    timeout: 120_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-compare-completed');

  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: 'Open PDF repair tool' }).click();
  await page.locator('#repair-pdf-input').setInputFiles({
    name: 'scanned-repair.pdf',
    mimeType: 'application/pdf',
    buffer: scanned
  });
  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(
    page.getByRole('progressbar', { name: 'PDF repair verification progress' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toContainText('Repair cancelled.', {
    timeout: 30_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-repair-cancelled');

  await page.getByRole('button', { name: 'Repair & verify' }).click();
  await expect(page.getByRole('heading', { name: 'Rebuilt copy verified' })).toBeVisible({
    timeout: 120_000
  });
  await waitForWorkerCleanup();
  await sample('scanned-repair-completed');

  expect(memorySamples).toHaveLength(5);
  expect(memorySamples.every((entry) => entry.processRssBytes > 0)).toBe(true);
  expect(memorySamples.every((entry) => entry.activeWorkers === 0)).toBe(true);
  expect(Math.max(...memorySamples.map((entry) => entry.jsHeapBytes))).toBeLessThan(
    512 * 1024 * 1024
  );

  console.log(
    '[compare-repair-scanned-memory-profile] ' +
      JSON.stringify({
        fixture: 'e2e/fixtures/external-cc0/sample-scanned.pdf.b64',
        sourcePageCount: 3,
        generatedPageCount: 12,
        fixtureBytes: scanned.byteLength,
        memorySamples
      })
  );
  await client.detach();
});

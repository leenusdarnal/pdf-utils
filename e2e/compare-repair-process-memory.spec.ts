import { spawnSync } from 'node:child_process';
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

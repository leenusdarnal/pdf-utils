import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext } from '@playwright/test';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';

const BATCH_SIZE = 10;
const BATCH_ROUNDS = 3;
const MAX_RETAINED_HEAP_GROWTH_BYTES = 24 * 1024 * 1024;

async function makePdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  return Buffer.from(await document.save());
}

type CdpSession = Awaited<ReturnType<BrowserContext['newCDPSession']>>;

async function readUsedHeapBytes(client: CdpSession): Promise<number> {
  await client.send('HeapProfiler.collectGarbage');
  const response = (await client.send('Performance.getMetrics')) as {
    metrics: Array<{ name: string; value: number }>;
  };
  const metric = response.metrics.find((entry) => entry.name === 'JSHeapUsedSize');
  if (!metric || typeof metric.value !== 'number') {
    throw new Error('Chromium did not report JSHeapUsedSize.');
  }
  return metric.value;
}

test(
  'keeps post-cleanup JavaScript heap bounded across repeated batch runs @deep',
  async ({ page }) => {
    test.setTimeout(240_000);
    const client = await page.context().newCDPSession(page);
    await client.send('Performance.enable');
    await client.send('HeapProfiler.enable');

    const bytes = await makePdf();
    await page.goto('/advanced');
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByLabel('Choose a tool').selectOption('batch');
    await page.getByLabel('Update metadata').check();
    await page.locator('#batch-meta-title').fill('Repeated memory profile');
    const baselineHeapBytes = await readUsedHeapBytes(client);
    const measurements: number[] = [];

    for (let round = 1; round <= BATCH_ROUNDS; round += 1) {
      await page.locator('#batch-files').setInputFiles(
        Array.from({ length: BATCH_SIZE }, (_, index) => ({
          name: `memory-round-${round}-${String(index + 1).padStart(2, '0')}.pdf`,
          mimeType: 'application/pdf',
          buffer: bytes
        }))
      );
      await expect(
        page.getByText(`${BATCH_SIZE} file(s) selected. Each output is processed independently.`)
      ).toBeVisible();

      await page.getByRole('button', { name: 'Run batch workflow' }).click();
      await expect(page.getByRole('status').last()).toContainText(
        `${BATCH_SIZE} succeeded, 0 failed`,
        { timeout: 90_000 }
      );
      await expect(
        page.locator('section[aria-labelledby="advanced-results-title"]').locator('a[download]')
      ).toHaveCount(BATCH_SIZE);

      await page.getByTestId('clear-batch-files').click();
      await expect(
        page.getByText('0 file(s) selected. Each output is processed independently.')
      ).toBeVisible();
      await expect(
        page.locator('section[aria-labelledby="advanced-results-title"]')
      ).toHaveCount(0);

      const usedHeapBytes = await readUsedHeapBytes(client);
      measurements.push(usedHeapBytes);
    }

    const finalHeapBytes = measurements.at(-1);
    if (finalHeapBytes === undefined)
      throw new Error('No post-cleanup heap measurements were captured.');
    const retainedGrowthBytes = finalHeapBytes - baselineHeapBytes;
    console.log(
      '[batch-memory-profile] ' +
        JSON.stringify({
          batchSize: BATCH_SIZE,
          rounds: BATCH_ROUNDS,
          baselineHeapBytes,
          postCleanupHeapBytes: measurements,
          retainedGrowthBytes,
          maximumAllowedGrowthBytes: MAX_RETAINED_HEAP_GROWTH_BYTES
        })
    );

    expect(
      retainedGrowthBytes,
      'Post-cleanup JavaScript heap should return near its pre-batch baseline.'
    ).toBeLessThanOrEqual(MAX_RETAINED_HEAP_GROWTH_BYTES);
    await client.detach();
  }
);

const realWorldBatchFixturePath = fileURLToPath(
  new URL('../.cache/real-world-fixtures/arxiv-rational-cherednik-torus-knots.pdf', import.meta.url)
);
const MAX_MIXED_BATCH_RETAINED_HEAP_GROWTH_BYTES = 64 * 1024 * 1024;

async function makeRotatedMixedBatchPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const firstPage = document.addPage([612, 792]);
  firstPage.drawText('MIXED BATCH PAGE ONE', { x: 48, y: 720, size: 18, font });
  const secondPage = document.addPage([420, 300]);
  secondPage.setCropBox(20, 20, 380, 260);
  secondPage.setRotation(degrees(90));
  secondPage.drawText('MIXED BATCH ROTATED PAGE TWO', { x: 48, y: 240, size: 14, font });
  return Buffer.from(await document.save());
}

function runPdfUtility(command: string, args: string[]): string {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  expect(result.status, `${command} ${args.join(' ')} failed: ${result.stderr}`).toBe(0);
  return result.stdout;
}

test(
  'processes mixed real-world, scanned and rotated PDFs across repeated batches @deep',
  async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Mixed batch profiling uses Chromium CDP metrics.');
    test.setTimeout(360_000);

    const realWorldBytes = await readFile(realWorldBatchFixturePath);
    const scanEncoded = await readFile(
      new URL('./fixtures/external-cc0/sample-scanned.pdf.b64', import.meta.url),
      'utf8'
    );
    const scannedBytes = Buffer.from(scanEncoded.replace(/\s+/gu, ''), 'base64');
    const mixedGeometryBytes = await makeRotatedMixedBatchPdf();

    const inputs = [
      {
        name: 'real-world-selectable-text.pdf',
        mimeType: 'application/pdf',
        buffer: realWorldBytes
      },
      {
        name: 'external-image-only-scan.pdf',
        mimeType: 'application/pdf',
        buffer: scannedBytes
      },
      {
        name: 'rotated-mixed-geometry.pdf',
        mimeType: 'application/pdf',
        buffer: mixedGeometryBytes
      }
    ] as const;
    const sourceSnapshots = inputs.map((input) => Buffer.from(input.buffer));
    const expected = [
      { pages: 28, containsText: 'Rational Cherednik' },
      { pages: 3, containsText: null },
      { pages: 2, containsText: 'MIXED BATCH PAGE ONE' }
    ] as const;

    const client = await page.context().newCDPSession(page);
    await client.send('Performance.enable');
    await client.send('HeapProfiler.enable');

    await page.goto('/advanced');
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByLabel('Choose a tool').selectOption('batch');
    await page.getByLabel('Update metadata').check();
    await page.locator('#batch-meta-title').fill('Mixed real-world batch profile');

    const baselineHeapBytes = await readUsedHeapBytes(client);
    const measurements: number[] = [];

    for (let round = 1; round <= 2; round += 1) {
      await page.locator('#batch-files').setInputFiles(
        inputs.map((input) => ({
          ...input,
          name: `round-${round}-${input.name}`
        }))
      );
      await expect(
        page.getByText('3 file(s) selected. Each output is processed independently.')
      ).toBeVisible();

      await page.getByRole('button', { name: 'Run batch workflow' }).click();
      await expect(page.getByRole('status').last()).toContainText('3 succeeded, 0 failed', {
        timeout: 150_000
      });

      const outputs = page
        .locator('section[aria-labelledby="advanced-results-title"]')
        .locator('a[download]');
      await expect(outputs).toHaveCount(3);

      for (let index = 0; index < inputs.length; index += 1) {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          outputs.nth(index).click()
        ]);
        const outputPath = await download.path();
        if (!outputPath) {
          throw new Error('A mixed-batch PDF download was not materialized.');
        }
        const info = runPdfUtility('pdfinfo', [outputPath]);
        expect(info).toMatch(new RegExp(`Pages:\\s+${expected[index].pages}\\b`));
        const extractedText = runPdfUtility('pdftotext', [outputPath, '-']);
        if (expected[index].containsText) {
          expect(extractedText).toContain(expected[index].containsText);
        } else {
          expect(extractedText.trim()).toBe('');
        }
        const reopened = await PDFDocument.load(new Uint8Array(await readFile(outputPath)));
        expect(reopened.getPageCount()).toBe(expected[index].pages);
      }

      for (let index = 0; index < inputs.length; index += 1) {
        expect(inputs[index].buffer).toEqual(sourceSnapshots[index]);
      }

      await page.getByTestId('clear-batch-files').click();
      await expect(
        page.getByText('0 file(s) selected. Each output is processed independently.')
      ).toBeVisible();
      await expect(
        page.locator('section[aria-labelledby="advanced-results-title"]')
      ).toHaveCount(0);
      measurements.push(await readUsedHeapBytes(client));
    }

    const finalHeapBytes = measurements.at(-1);
    if (finalHeapBytes === undefined) {
      throw new Error('No post-cleanup mixed-batch memory measurements were captured.');
    }
    const retainedGrowthBytes = finalHeapBytes - baselineHeapBytes;
    console.info(
      '[mixed-real-world-batch-profile] ' +
        JSON.stringify({
          documents: inputs.map((input, index) => ({
            name: input.name,
            inputBytes: input.buffer.byteLength,
            expectedPages: expected[index].pages
          })),
          rounds: 2,
          baselineHeapBytes,
          postCleanupHeapBytes: measurements,
          retainedGrowthBytes,
          maximumAllowedGrowthBytes: MAX_MIXED_BATCH_RETAINED_HEAP_GROWTH_BYTES
        })
    );

    expect(
      retainedGrowthBytes,
      'Mixed real-world batch should release temporary JavaScript objects after clearing results.'
    ).toBeLessThanOrEqual(MAX_MIXED_BATCH_RETAINED_HEAP_GROWTH_BYTES);
    await client.detach();
  }
);

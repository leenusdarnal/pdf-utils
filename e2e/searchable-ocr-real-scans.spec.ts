  return values.reduce((total, value) => total + value, 0) / values.length;
}

test('runs production English OCR on six pinned real scans and measures accuracy, order and performance @deep', async ({
  page
}) => {
  test.setTimeout(240_000);

  const source = await createRepresentativeScanPdf(page);
  const sourceDocument = await PDFDocument.load(source.bytes);
  expect(sourceDocument.getPageCount()).toBe(REAL_SCANS.length);

  const network = monitorExternalRequests(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');

  try {
    await page.goto(appUrl('/'), { waitUntil: 'networkidle' });
    await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
    await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
    await page.locator('#ocr-file-input').setInputFiles({
      name: 'representative-english-real-scans.pdf',
      mimeType: 'application/pdf',
      buffer: source.bytes
    });

    await expect(page.getByRole('button', { name: 'Make searchable' })).toBeEnabled();
    const beforeMetrics = await cdp.send('Performance.getMetrics');
    const beforeHeapBytes =
      beforeMetrics.metrics.find((metric: { name: string }) => metric.name === 'JSHeapUsedSize')
        ?.value ?? null;
    const operationStartedAt = await page.evaluate(() => performance.now());

    let sampling = true;
    const runnerRssSamples = [process.memoryUsage().rss];
    const chromiumHeapSamples: number[] = [];
    const memorySampler = (async () => {
      while (sampling) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (sampling) {
          runnerRssSamples.push(process.memoryUsage().rss);
          const metrics = await cdp.send('Performance.getMetrics');
          const heapBytes = metrics.metrics.find(
            (metric: { name: string }) => metric.name === 'JSHeapUsedSize'
          )?.value;
          if (typeof heapBytes === 'number') chromiumHeapSamples.push(heapBytes);
        }
      }
    })();

    await page.getByRole('button', { name: 'Make searchable' }).click();
    try {
      await expect(page.getByRole('heading', { name: 'Your searchable PDF is ready' })).toBeVisible(
        {
          timeout: 180_000
        }
      );
    } finally {
      sampling = false;
      await memorySampler;
    }

    const elapsedMs = await page.evaluate((start) => performance.now() - start, operationStartedAt);
    const afterMetrics = await cdp.send('Performance.getMetrics');
    const afterHeapBytes =
      afterMetrics.metrics.find((metric: { name: string }) => metric.name === 'JSHeapUsedSize')
        ?.value ?? null;

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PDF' }).click()
    ]);
    expect(download.suggestedFilename()).toBe('representative-english-real-scans-searchable.pdf');
    const outputPath = await download.path();
    expect(outputPath).toBeTruthy();

    const pdfInfo = spawnSync('pdfinfo', [outputPath!], { encoding: 'utf8' });
    expect(pdfInfo.status, pdfInfo.stderr).toBe(0);
    expect(pdfInfo.stdout).toMatch(/Pages:\s+6/);

    const rawExtraction = spawnSync('pdftotext', ['-raw', outputPath!, '-'], {
      encoding: 'utf8'
    });
    expect(rawExtraction.status, rawExtraction.stderr).toBe(0);
    const popplerPages = getPageTexts(rawExtraction.stdout);
    expect(popplerPages).toHaveLength(source.scans.length);

    const outputBytes = new Uint8Array(await readFile(outputPath!));
    const loadingTask = pdfjs.getDocument({ data: outputBytes });
    const parsedPdf = await loadingTask.promise;
    const pdfJsPages: string[] = [];
    try {
      expect(parsedPdf.numPages).toBe(source.scans.length);
      for (let pageNumber = 1; pageNumber <= parsedPdf.numPages; pageNumber += 1) {
        const pdfPage = await parsedPdf.getPage(pageNumber);
        const textContent = await pdfPage.getTextContent();
        pdfJsPages.push(
          textContent.items
            .flatMap((item) => ('str' in item && item.str ? [item.str] : []))
            .join('\n')
        );
        pdfPage.cleanup();
      }
    } finally {
      await loadingTask.destroy();
    }

    const pageMetrics = source.scans.map((scan, index) => {
      const poppler = measureOcrAccuracy(scan.expectedText, popplerPages[index]);
      const pdfJs = measureOcrAccuracy(scan.expectedText, pdfJsPages[index]);
      return {
        page: index + 1,
        scan: scan.name,
        poppler: {
          normalizedWer: poppler.normalized.wordErrorRate,
          normalizedCer: poppler.normalized.characterErrorRate,
          lineSequenceError: poppler.lineSequenceErrorRate,
          recognizedWords: poppler.normalized.recognizedWords
        },
        pdfJs: {
          normalizedWer: pdfJs.normalized.wordErrorRate,
          normalizedCer: pdfJs.normalized.characterErrorRate,
          lineSequenceError: pdfJs.lineSequenceErrorRate,
          recognizedWords: pdfJs.normalized.recognizedWords
        }
      };
    });

    const popplerWers = pageMetrics.map((result) => result.poppler.normalizedWer);
    const popplerCers = pageMetrics.map((result) => result.poppler.normalizedCer);
    const pdfJsWers = pageMetrics.map((result) => result.pdfJs.normalizedWer);
    const pdfJsCers = pageMetrics.map((result) => result.pdfJs.normalizedCer);
    const worstPopplerWer = pageMetrics.reduce((worst, current) =>
      current.poppler.normalizedWer > worst.poppler.normalizedWer ? current : worst
    );
    const worstPopplerCer = pageMetrics.reduce((worst, current) =>
      current.poppler.normalizedCer > worst.poppler.normalizedCer ? current : worst
    );
    const worstPdfJsWer = pageMetrics.reduce((worst, current) =>
      current.pdfJs.normalizedWer > worst.pdfJs.normalizedWer ? current : worst
    );
    const worstPdfJsCer = pageMetrics.reduce((worst, current) =>
      current.pdfJs.normalizedCer > worst.pdfJs.normalizedCer ? current : worst
    );
    const runnerRssPeakBytes = Math.max(...runnerRssSamples);
    const chromiumHeapPeakBytes = chromiumHeapSamples.length
      ? Math.max(...chromiumHeapSamples)
      : null;
    const benchmark = {
      corpus: {
        pages: source.scans.length,
        source: 'FineBooks BHL IMPACT Ground Truth',
        revision: DATASET_REVISION,
        transcriptionLicense: 'CC-BY-3.0',
        books: ['Birds of Great Britain and Ireland (1907)', 'Conchologia iconica (1849)']
      },
      engine: 'Tesseract.js 7 / eng 4.0.0_best_int / PSM.AUTO',
      elapsedMs: Math.round(elapsedMs),
      millisecondsPerPage: Math.round(elapsedMs / source.scans.length),
      throughputPagesPerMinute: Number((source.scans.length / (elapsedMs / 60_000)).toFixed(2)),
      runnerRssPeakMiB: Number((runnerRssPeakBytes / 1024 / 1024).toFixed(1)),
      runnerRssGrowthMiB: Number(
        ((runnerRssPeakBytes - runnerRssSamples[0]) / 1024 / 1024).toFixed(1)
      ),
      chromiumMainThreadHeapPeakMiB:
        chromiumHeapPeakBytes === null
          ? null
          : Number((chromiumHeapPeakBytes / 1024 / 1024).toFixed(1)),
      chromiumMainThreadHeapBeforeMiB:
        beforeHeapBytes === null ? null : Number((beforeHeapBytes / 1024 / 1024).toFixed(1)),
      chromiumMainThreadHeapAfterMiB:
        afterHeapBytes === null ? null : Number((afterHeapBytes / 1024 / 1024).toFixed(1)),
      pageMetrics,
      summary: {
        popplerMeanWer: average(popplerWers),
        popplerMeanCer: average(popplerCers),
        popplerWorstWer: worstPopplerWer.poppler.normalizedWer,
        popplerWorstWerPage: worstPopplerWer.scan,
        popplerWorstCer: worstPopplerCer.poppler.normalizedCer,
        popplerWorstCerPage: worstPopplerCer.scan,
        pdfJsMeanWer: average(pdfJsWers),
        pdfJsMeanCer: average(pdfJsCers),
        pdfJsWorstWer: worstPdfJsWer.pdfJs.normalizedWer,
        pdfJsWorstWerPage: worstPdfJsWer.scan,
        pdfJsWorstCer: worstPdfJsCer.pdfJs.normalizedCer,
        pdfJsWorstCerPage: worstPdfJsCer.scan,
        popplerWorstLineSequenceError: Math.max(
          ...pageMetrics.map((result) => result.poppler.lineSequenceError)
        ),
        pdfJsWorstLineSequenceError: Math.max(
          ...pageMetrics.map((result) => result.pdfJs.lineSequenceError)
        )
      }
    };
    console.log('[english-ocr-real-scan-acceptance] ' + JSON.stringify(benchmark));

    // These are deliberately looser than a production promise: the corpus is
    // six historical pages, not a broad modern-document acceptance sample.
    expect(average(popplerWers)).toBeLessThanOrEqual(0.15);
    expect(average(popplerCers)).toBeLessThanOrEqual(0.08);
    expect(worstPopplerWer.poppler.normalizedWer).toBeLessThanOrEqual(0.25);
    expect(worstPopplerCer.poppler.normalizedCer).toBeLessThanOrEqual(0.15);
    expect(average(pdfJsWers)).toBeLessThanOrEqual(0.15);
    expect(average(pdfJsCers)).toBeLessThanOrEqual(0.08);
    expect(worstPdfJsWer.pdfJs.normalizedWer).toBeLessThanOrEqual(0.25);
    expect(worstPdfJsCer.pdfJs.normalizedCer).toBeLessThanOrEqual(0.15);
    expect(elapsedMs).toBeLessThanOrEqual(240_000);
    if (chromiumHeapPeakBytes !== null) {
      expect(chromiumHeapPeakBytes).toBeLessThanOrEqual(768 * 1024 * 1024);
    }
    expect(network.externalRequests()).toEqual([]);
  } finally {
    await cdp.detach().catch(() => undefined);
    network.stop();
  }
});
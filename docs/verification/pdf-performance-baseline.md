# PDF Viewer Performance Baseline

## Repeatable browser fixture

The Playwright suite creates a synthetic 120-page PDF locally with `pdf-lib`. Each page uses a 612 × 792 point page box and one short selectable text line. The fixture is generated during the test and is not checked into the repository.

The test runs in Chromium at a 1365 × 900 viewport. It measures upload-to-first-page-render time, then scrolls to page 120 and measures the time until that distant page is rendered.

## Rendering and memory guardrails

- The viewer must mount all 120 page sections without eagerly rendering every page canvas.
- At both the first and final page positions, no more than six page canvases may have a non-zero rendered width.
- After scrolling to the final page, the first page canvas must be cleared to zero width.
- The test has a 15-second wait bound for the initial and distant page render. This is a failure timeout, not a performance target.

## Measurements

Each CI run prints one `[pdf-performance-baseline]` line containing fixture page count and byte size, upload-to-first-render milliseconds, rendered canvas count at the start, scroll-to-last-page render milliseconds, rendered canvas count at the end, repeated-sweep timings/median, and Chromium renderer memory samples. The memory samples include `JSHeapUsedSize`, DOM node count, document count, and JavaScript event-listener count at the initial render, final-page render, and after repeated distant-page sweeps. The test applies generous 512 MiB JS-heap and 50,000 DOM-node safety ceilings; these are regression guardrails, not device performance targets.

Timing is environment-dependent. Compare runs on the same GitHub-hosted runner class and keep the fixture, viewport, browser project, and code path constant. The measurements are a trend baseline, not a claim about performance on every user's device.

## First CI baseline

Recorded from [GitHub Actions run 45932075817](https://github.com/leenusdarnal/pdf-utils/actions/runs/45932075817) on the `ubuntu-latest` Chromium job at a 1365 × 900 viewport:

| Measurement                   |                  Result |
| ----------------------------- | ----------------------: |
| Fixture                       | 120 pages, 27,051 bytes |
| Upload to first-page render   |                1,096 ms |
| Active canvases at first page |                       2 |
| Scroll to final-page render   |                  139 ms |
| Active canvases at final page |                       2 |

This is the first recorded run, not a statistical performance guarantee. Use repeated runs on the same runner class to establish normal variance before setting tighter timing thresholds.

## Memory measurement scope and remaining verification

The Chromium DevTools Protocol measurements profile the page's renderer JavaScript heap and DOM counts. They do not capture all browser-process memory, GPU allocations, canvas backing stores, or native PDF.js/WASM allocations. The explicit six-active-canvas cap and zero-sized off-screen canvas assertions remain necessary complementary checks. The test records memory samples rather than asserting that garbage collection must reduce heap usage, which would be nondeterministic across runners.

This synthetic regression does not replace tests with real, image-heavy, encrypted, malformed, or unusually large PDFs. Repeated-run variance across CI runs, Firefox/Safari memory profiling, physical-device measurements, and large image-heavy fixture profiling remain open under QLT-02 and QLT-03.


## Image-heavy and authentic-document sweeps

The browser suite now profiles two complementary fixtures in addition to the synthetic 120-page text fixture above:

- The file e2e/fixtures/external-cc0/sample-scanned.pdf.b64 is a 432,160-byte, three-page, image-only PDF from the pinned tinytoolkit-org/pdf-sample-files repository (CC0 1.0). The test verifies that Poppler identifies embedded page images, opens the file in the application viewer, and repeatedly navigates pages 3, 1, 2 and 3. Each checkpoint records renderer JS heap, DOM nodes and JavaScript event listeners; canvas counts remain bounded at six.
- The authentic 28-page PDF by Xinchun Ma, Rational Cherednik Algebras and Torus Knot Invariants, arXiv:2402.18770v1 (CC BY 4.0), is also opened in the application viewer. Its browser test samples renderer memory initially and after repeated page sweeps 28, 1, 14 and 28, checks the six-canvas limit and confirms the first page canvas is released after navigating to the distant final page.

The image-only CC0 document is externally sourced but explicitly synthetic; it is not represented as a genuine scanned business or government document. The arXiv fixture supplies an authentic real-world counterpart. The Playwright log lines [pdf-image-memory-profile] and [pdf-real-world-memory-profile] contain fixture sizes, per-sweep timings, median sweep timing and memory checkpoints. Compare those values only across the same runner class/browser and treat them as trend data, not universal performance scores.

## Worker boundaries and cancellation

- PDF comparison keeps PDF.js page loading, text extraction and DOM canvas rendering on the main thread. The CPU-bound RGBA pixel-difference scan is transferred to a dedicated module worker; its input buffers are transferred rather than cloned.
- PDF repair moves pdf-lib parsing, conservative structural rewriting, output-size/page-count checks and page-geometry validation into a dedicated module worker. PDF.js reopening, text extraction and bounded canvas rendering remain on the main thread. Its per-page pixel-difference scan also runs in the pixel worker.
- Both workflows accept an AbortSignal. Their UI exposes a Cancel action; cancellation terminates the active worker, rejects the operation with a specific cancellation result and does not create an output. Unit and browser tests cover worker termination and user-visible cancellation.
- When module workers cannot be constructed, the services retain a same-algorithm main-thread fallback. A worker runtime error is surfaced rather than silently retried as a main-thread operation.

## Cleanup and shared UI

Continuous-page teardown disconnects both intersection observers, cancels rendering and text-layer tasks, clears canvas backing stores and waits for cancelled task promises to settle before calling PDFPage.cleanup(). This avoids racing PDF.js page cleanup against an in-flight render. Worker clients remove abort listeners and terminate workers on success, error, cancellation or failed startup. The comparison and repair workspaces now share PdfWorkspaceHeader and PdfOperationProgress, keeping the heading, status, accessible progress and cancellation controls consistent.

## Measurement limits

The new image-only and real-world browser profiles still use Chromium CDP renderer metrics; they do not measure all native PDF.js/WASM allocations, GPU memory, browser-process memory or device-level canvas backing-store use. The fixtures and tests improve repeatability but do not replace profiling on physical Android/iOS hardware or manual Firefox/Safari verification. Those compatibility checks remain in the later Phase 5 scope.

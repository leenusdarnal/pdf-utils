import { expect, test } from '@playwright/test';
import {
  createDeepPageTreePdf,
  createOversizedObjectGraphPdf
} from './fixtures/object-graph-fixtures';

const MAX_STRESS_FIXTURE_BYTES = 4 * 1024 * 1024;

async function openFixture(
  page: import('@playwright/test').Page,
  name: string,
  bytes: Buffer
): Promise<void> {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#file-input')).toHaveCount(1);
  await page.locator('#file-input').setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer: bytes
  });
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-pdf-continuous-page="1"] .textLayer')).toContainText(
    'OBJECT GRAPH STRESS FIXTURE',
    { timeout: 30_000 }
  );
}

function expectBoundedFixture(bytes: Buffer, expectedObjectCount: number): void {
  expect(bytes.byteLength).toBeGreaterThan(0);
  expect(bytes.byteLength).toBeLessThan(MAX_STRESS_FIXTURE_BYTES);
  expect(bytes.toString('ascii')).toContain(`/Size ${expectedObjectCount + 1}`);
}

test('opens a PDF with a large indirect-object table without stalling', async ({ page }) => {
  await openFixture(page, 'large-object-graph.pdf', createOversizedObjectGraphPdf());
});

test('opens a PDF with a deeply nested indirect page tree without stalling', async ({ page }) => {
  await openFixture(page, 'deep-page-tree.pdf', createDeepPageTreePdf());
});

test('opens a bounded 10,000-object graph and still renders its page', async ({ page }) => {
  const bytes = createOversizedObjectGraphPdf(10_000);
  expectBoundedFixture(bytes, 10_005);
  await openFixture(page, '10k-object-graph.pdf', bytes);
});

test('opens a 128-level page tree without exhausting the viewer', async ({ page }) => {
  const bytes = createDeepPageTreePdf(128);
  expectBoundedFixture(bytes, 132);
  await openFixture(page, '128-level-page-tree.pdf', bytes);
});

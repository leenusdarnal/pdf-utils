import { expect, test } from '@playwright/test';
import {
  createDeepPageTreePdf,
  createOversizedObjectGraphPdf
} from './fixtures/object-graph-fixtures';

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

test('opens a PDF with a large indirect-object table without stalling', async ({ page }) => {
  await openFixture(page, 'large-object-graph.pdf', createOversizedObjectGraphPdf());
});

test('opens a PDF with a deeply nested indirect page tree without stalling', async ({ page }) => {
  await openFixture(page, 'deep-page-tree.pdf', createDeepPageTreePdf());
});

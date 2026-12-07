import { expect, test } from '@playwright/test';

test('loads the OCR tool and keeps its recognition engine lazy', async ({ page }) => {
  const requestedUrls: string[] = [];
  page.on('request', (request) => requestedUrls.push(request.url()));

  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  const gallery = page.locator('#tools');
  await expect(gallery.getByRole('heading', { name: 'Merge PDFs' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Searchable OCR' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Advanced PDF workspace' })).toBeVisible();

  expect(requestedUrls.some((url) => url.includes('SearchableOcr.svelte'))).toBe(false);
  expect(requestedUrls.some((url) => url.includes('tesseract.js'))).toBe(false);

  await page.getByRole('button', { name: 'Open searchable OCR tool' }).click();
  await expect(page.locator('main')).toContainText('Choose a scanned PDF');
  await expect
    .poll(() => requestedUrls.some((url) => url.includes('SearchableOcr.svelte')))
    .toBe(true);

  expect(requestedUrls.some((url) => url.includes('tesseract.js'))).toBe(false);
});

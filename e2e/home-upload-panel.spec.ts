import { expect, test } from '@playwright/test';

test('homepage upload panel keeps file validation and accessible feedback in the route', async ({
  page
}) => {
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');

  const uploadRegion = page.getByRole('region', { name: 'Choose a PDF to open' });
  await expect(uploadRegion).toBeVisible();
  await expect(uploadRegion.getByText('Drop a PDF to get started')).toBeVisible();
  await expect(uploadRegion.getByText('Private by design')).toBeVisible();

  const fileInput = page.getByLabel('Choose a file to open');
  await fileInput.setInputFiles({
    name: 'invalid-upload.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('This is not a PDF document.')
  });

  await expect(page.getByRole('alert')).toContainText(
    'This file does not look like a valid PDF.'
  );
  await expect(fileInput).toHaveValue('');
  await expect(uploadRegion).toBeVisible();
});

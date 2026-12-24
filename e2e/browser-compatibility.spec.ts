import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function createCompatibilityPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);

  for (let pageNumber = 1; pageNumber <= 2; pageNumber += 1) {
    const page = document.addPage([612, 792]);
    page.drawText(`Compatibility fixture page ${pageNumber}`, {
      x: 72,
      y: 720,
      size: 20,
      font
    });
  }

  return Buffer.from(await document.save());
}

async function visitHome(page: import('@playwright/test').Page) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#file-input')).toHaveCount(1);
}

test('supports keyboard skip navigation and persistent theme selection @cross-browser', async ({
  page,
  browserName
}) => {
  await visitHome(page);

  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await page.keyboard.press('Tab');
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  const themeButton = page.locator('header button[aria-pressed]');
  await expect(themeButton).toHaveCount(1);
  const initialTheme = await themeButton.getAttribute('aria-pressed');
  const nextTheme = initialTheme === 'true' ? 'false' : 'true';

  await themeButton.click();
  await expect(themeButton).toHaveAttribute('aria-pressed', nextTheme);
  await page.reload();
  await expect(page.locator('header button[aria-pressed]')).toHaveAttribute(
    'aria-pressed',
    nextTheme
  );

  console.log(
    `[browser-compatibility] engine=${browserName} skip_navigation=passed theme_persistence=passed`
  );
});

test('imports a local two-page PDF and navigates selectable page text @cross-browser', async ({
  page,
  browserName
}) => {
  await visitHome(page);
  const fixture = await createCompatibilityPdf();

  await page.locator('#file-input').setInputFiles({
    name: 'browser-compatibility.pdf',
    mimeType: 'application/pdf',
    buffer: fixture
  });

  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible({ timeout: 20_000 });
  const firstPage = page.locator('[data-pdf-continuous-page="1"]');
  const secondPage = page.locator('[data-pdf-continuous-page="2"]');
  await expect(firstPage.locator('.textLayer')).toContainText('Compatibility fixture page 1', {
    timeout: 20_000
  });

  const viewport = page.getByRole('region', { name: 'Document page area' });
  await viewport.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });

  await expect(secondPage).toBeInViewport();
  await expect(secondPage.locator('.textLayer')).toContainText('Compatibility fixture page 2', {
    timeout: 20_000
  });

  console.log(`[browser-compatibility] engine=${browserName} two_page_local_pdf=passed`);
});

test('exports PDF pages as PNG and ZIP downloads across browser engines @cross-browser', async ({
  page,
  browserName
}) => {
  await visitHome(page);
  await page.getByRole('button', { name: 'Open PDF to images tool' }).click();
  await page.locator('#images-file-input').setInputFiles({
    name: 'browser-compatibility-export.pdf',
    mimeType: 'application/pdf',
    buffer: await createCompatibilityPdf()
  });

  await expect(page.getByRole('status')).toContainText('2 pages ready to export.');
  await page.getByLabel('Pages to export').fill('2');
  await page.getByRole('button', { name: 'Convert pages' }).click();
  await expect(page.locator('[data-image-output="2"]')).toBeVisible({ timeout: 20_000 });

  const [pngDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download page 2' }).click()
  ]);
  expect(pngDownload.suggestedFilename()).toBe('browser-compatibility-export-page-2.png');
  const pngPath = await pngDownload.path();
  if (!pngPath) throw new Error('The PNG export was not available to the test.');
  const png = await readFile(pngPath);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  expect(png.readUInt32BE(16)).toBeGreaterThan(0);
  expect(png.readUInt32BE(20)).toBeGreaterThan(0);

  const [zipDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download all as ZIP' }).click()
  ]);
  expect(zipDownload.suggestedFilename()).toBe('browser-compatibility-export-images.zip');
  const zipPath = await zipDownload.path();
  if (!zipPath) throw new Error('The ZIP export was not available to the test.');
  const zip = await readFile(zipPath);
  expect(zip.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));

  console.log(`[browser-compatibility] engine=${browserName} png_export=passed zip_export=passed`);
});

test('exposes accessible names for upload controls and tool actions', async ({ page }) => {
  await visitHome(page);

  await expect(page.getByLabel('Choose a file to open')).toHaveCount(1);
  await expect(page.getByLabel('Choose a PDF to organize', { exact: true })).toHaveCount(1);

  const mergeButton = page.getByRole('button', { name: 'Open merge tool' });
  const compareButton = page.getByRole('button', { name: 'Open PDF comparison tool' });
  await expect(mergeButton).toBeVisible();
  await expect(mergeButton).toHaveAccessibleName(/Open tool/);
  await expect(compareButton).toBeVisible();
  await expect(compareButton).toHaveAccessibleName(/Open tool/);
});

test('keeps muted and brand text above WCAG AA contrast in both themes', async ({ page }) => {
  await visitHome(page);

  const readContrast = () =>
    page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      const readColor = (token: string) => {
        const value = styles.getPropertyValue(token).trim();
        const channels = value.match(/[0-9a-f]{2}/gi);
        if (!channels || channels.length < 3) {
          throw new Error(`Expected a hex colour for ${token}, received ${value}`);
        }
        return channels.slice(0, 3).map((channel) => {
          const normalized = parseInt(channel, 16) / 255;
          return normalized <= 0.04045
            ? normalized / 12.92
            : Math.pow((normalized + 0.055) / 1.055, 2.4);
        });
      };
      const luminance = (channels: number[]) =>
        channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      const background = luminance(readColor('--color-canvas'));
      const ratio = (foreground: number[]) => {
        const light = Math.max(luminance(foreground), background);
        const dark = Math.min(luminance(foreground), background);
        return (light + 0.05) / (dark + 0.05);
      };
      return {
        muted: ratio(readColor('--color-muted')),
        brand: ratio(readColor('--color-brand-600'))
      };
    });

  let contrast = await readContrast();
  expect(contrast.muted).toBeGreaterThanOrEqual(4.5);
  expect(contrast.brand).toBeGreaterThanOrEqual(4.5);

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('header button[aria-pressed]')).toHaveAttribute('aria-pressed', 'true');

  contrast = await readContrast();
  expect(contrast.muted).toBeGreaterThanOrEqual(4.5);
  expect(contrast.brand).toBeGreaterThanOrEqual(4.5);
});

test('homepage uses the shared SVG icon sprite for all tool cards', async ({ page }) => {
  await page.goto('/');
  const icons = page.locator('#tools article svg use');
  const iconCount = await icons.count();
  expect(iconCount).toBeGreaterThanOrEqual(9);
  const references = await icons.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('href'))
  );
  expect(references.every((href) => typeof href === 'string')).toBe(true);

  const spriteUrls = references.map((reference) => new URL(reference!, page.url()));
  const spritePath = spriteUrls[0].pathname;
  expect(spritePath.endsWith('/icons.v2.svg')).toBe(true);
  expect(spriteUrls.every((url) => url.pathname === spritePath)).toBe(true);

  const spriteUrl = new URL(spriteUrls[0]);
  spriteUrl.hash = '';
  const sprite = await page.request.get(spriteUrl.toString());
  expect(sprite.ok()).toBe(true);

  const markup = await sprite.text();
  for (const spriteReference of spriteUrls) {
    const id = spriteReference.hash.slice(1);
    expect(id).toMatch(/^icon-[a-z-]+$/);
    expect(markup).toContain(`id="${id}"`);
  }
  await expect(page.locator('#tools article svg[aria-hidden="true"]')).toHaveCount(iconCount);
});

function relativeLuminance(color: string): number {
  const channels =
    color
      .match(/[\d.]+/g)
      ?.slice(0, 3)
      .map(Number) ?? [];
  if (channels.length !== 3) {
    throw new Error(`Expected an RGB colour, received ${color}`);
  }

  const [red, green, blue] = channels.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
  });

  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function contrastRatio(foreground: string, background: string): number {
  const values = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (first, second) => second - first
  );
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('tool icon and category chip colours meet WCAG contrast thresholds', async ({ page }) => {
  await visitHome(page);

  const measure = async () => {
    const badges = await page
      .locator('#tools article span[class*="size-[42px]"]')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const style = getComputedStyle(element);
          return {
            label: element.textContent?.trim() ?? '',
            foreground: style.color,
            background: style.backgroundColor
          };
        })
      );

    return badges.map((badge) => ({
      label: badge.label,
      contrast: contrastRatio(badge.foreground, badge.background)
    }));
  };

  const assertContrast = async () => {
    const results = await measure();
    for (const result of results) {
      expect(result.contrast).toBeGreaterThanOrEqual(result.label ? 4.5 : 3);
    }
  };

  await assertContrast();
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  const themeButton = page.locator('header button[aria-pressed]');
  await expect(themeButton).toHaveAttribute('aria-pressed', 'true');
  await assertContrast();
});

test('keeps keyboard focus visible and follows a logical homepage tab order', async ({ page }) => {
  await visitHome(page);

  const focused = async () =>
    page.evaluate(() => {
      const element = document.activeElement;
      if (!(element instanceof HTMLElement)) return null;
      const style = getComputedStyle(element);
      const outline = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
      const shadow = style.boxShadow !== 'none';
      return {
        tag: element.tagName,
        id: element.id,
        label: element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 80) ?? '',
        visible:
          element.getClientRects().length > 0 &&
          style.visibility !== 'hidden' &&
          style.display !== 'none',
        focusIndicator: outline || shadow
      };
    });

  const tabStops: Array<NonNullable<Awaited<ReturnType<typeof focused>>>> = [];
  for (let index = 0; index < 12; index += 1) {
    await page.keyboard.press('Tab');
    const target = await focused();
    if (!target?.visible) continue;
    tabStops.push(target);
    expect(
      target.focusIndicator,
      `Focused control should show a focus indicator: ${JSON.stringify(target)}`
    ).toBe(true);
  }

  expect(tabStops.length).toBeGreaterThan(4);
  expect(tabStops[0].tag).toBe('A');
  expect(tabStops[0].label).toContain('Skip to main content');
});

test('announces invalid PDF selection with an accessible alert', async ({ page }) => {
  await visitHome(page);
  await page.locator('#file-input').setInputFiles({
    name: 'not-a-pdf.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('This is deliberately not a PDF.')
  });

  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('does not look like a valid PDF');
  await expect(page.locator('[aria-label="PDF viewer"]')).toHaveCount(0);
});

test('keeps homepage tool cards within a narrow mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await visitHome(page);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth
  }));
  expect(dimensions.document, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.body, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.viewport);

  const themeButton = page.locator('#theme-toggle');
  await expect(themeButton).toBeVisible();
  const themeBounds = await themeButton.boundingBox();
  expect(themeBounds).not.toBeNull();
  expect(themeBounds!.x).toBeGreaterThanOrEqual(0);
  expect(themeBounds!.x + themeBounds!.width).toBeLessThanOrEqual(320);
});

test('supports Enter and Space activation for the theme control', async ({ page }) => {
  await visitHome(page);
  const button = page.locator('#theme-toggle');
  await button.focus();
  const before = await button.getAttribute('aria-pressed');
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
  await page.keyboard.press('Space');
  await expect(button).toHaveAttribute('aria-pressed', before);
});

test('keeps the local PDF viewer usable through mobile portrait and landscape rotation @cross-browser', async ({
  page,
  browserName
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visitHome(page);
  await page.locator('#file-input').setInputFiles({
    name: 'mobile-orientation.pdf',
    mimeType: 'application/pdf',
    buffer: await createCompatibilityPdf()
  });

  const viewer = page.locator('[aria-label="PDF viewer"]');
  await expect(viewer).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-pdf-continuous-page="1"]')).toBeVisible({
    timeout: 20_000
  });

  const assertNoHorizontalOverflow = async (width: number) => {
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));
    expect(dimensions.viewport).toBe(width);
    expect(dimensions.document, JSON.stringify(dimensions)).toBeLessThanOrEqual(width);
    expect(dimensions.body, JSON.stringify(dimensions)).toBeLessThanOrEqual(width);
  };

  await assertNoHorizontalOverflow(390);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(viewer).toBeVisible();
  await expect(page.locator('[data-pdf-continuous-page="1"]')).toBeVisible();
  await assertNoHorizontalOverflow(844);

  console.log(
    `[browser-compatibility] engine=${browserName} viewer_portrait_landscape_rotation=passed`
  );
});

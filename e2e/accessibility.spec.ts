import { expect, test, type Page } from '@playwright/test';
import axe from 'axe-core';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const TOOL_BUTTON_NAMES = [
  'Open merge tool — Open tool',
  'Open split tool — Open tool',
  'Open text and image overlay tool — Open tool',
  'Open PDF to images tool — Open tool',
  'Open images to PDF tool — Open tool',
  'Open compress PDF tool — Open tool',
  'Open extract embedded images tool — Open tool',
  'Open PDF text export tool — Open tool',
  'Open searchable OCR tool — Open tool',
  'Open watermark and page numbers tool — Open tool',
  'Open N-up layout tool — Open tool',
  'Open PDF comparison tool — Open tool',
  'Open PDF repair tool — Open tool'
] as const;

type AxeResult = {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{ target: string[]; failureSummary?: string; html?: string }>;
};

type AxeApi = {
  run: (context: Document) => Promise<{ violations: AxeResult[] }>;
};

async function injectAxe(page: Page) {
  const axeIsLoaded = await page.evaluate(() => Boolean((window as Window & { axe?: AxeApi }).axe));
  if (!axeIsLoaded) {
    await page.addScriptTag({ content: axe.source });
  }
}

async function auditCurrentScreen(page: Page, screen: string) {
  const runAudit = () =>
    page.evaluate(async () => {
      const axeApi = (window as Window & { axe?: AxeApi }).axe;
      if (!axeApi) throw new Error('axe-core did not load in the browser.');

      const result = await axeApi.run(document);
      return result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        targets: violation.nodes.slice(0, 12).map((node) => ({
          target: node.target,
          failureSummary: node.failureSummary,
          html: node.html
        }))
      }));
    });

  let violations: Awaited<ReturnType<typeof runAudit>> | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      // Include both script injection and the axe evaluation in the retry
      // boundary: either browser command can lose its execution context when
      // a lazy-loaded tool route finishes navigating.
      await injectAxe(page);
      violations = await runAudit();
      break;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (!message.includes('Execution context was destroyed') || attempt === 2) {
        throw cause;
      }

      console.warn(
        `[axe-core] retrying screen=${screen} after document navigation (attempt ${attempt + 1})`
      );
      await page.waitForLoadState('domcontentloaded').catch(() => undefined);
      await page.locator('body').waitFor({ state: 'visible' });
    }
  }

  if (!violations) throw new Error(`axe-core did not complete an audit for ${screen}.`);

  console.log(`[axe-core] screen=${screen} violations=${JSON.stringify(violations)}`);
  expect(violations, `${screen} should have no axe-core violations`).toEqual([]);
}

async function settleVisualTransitions(page: Page) {
  await page.evaluate(async () => {
    const transitions = document
      .getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.all(transitions.map((animation) => animation.finished.catch(() => undefined)));
  });
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  const button = page.locator('#theme-toggle');
  const expected = theme === 'dark' ? 'true' : 'false';
  await expect(button).toBeVisible();

  // Lazy-loaded workspaces can briefly be settling when the shared header is
  // first interacted with. Retry the real toggle interaction if the first
  // click does not change its accessible state.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if ((await button.getAttribute('aria-pressed')) === expected) break;
    await button.click();
    try {
      await expect(button).toHaveAttribute('aria-pressed', expected, { timeout: 2_000 });
      break;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }

  await expect(button).toHaveAttribute('aria-pressed', expected);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await settleVisualTransitions(page);
}

async function openToolWorkspace(page: Page, buttonName: string) {
  await page.goto('/');
  await expect(page.locator('#main-content')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  await expect(page.getByRole('button', { name: /Back to tools/ })).toBeVisible({
    timeout: 45_000
  });
}

test('the app favicon resolves to a local SVG asset', async ({ page }) => {
  await page.goto('/');
  const favicon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  await expect(favicon).toHaveAttribute('href', /favicon\.svg$/);

  const href = await favicon.getAttribute('href');
  expect(href).toBeTruthy();
  const response = await page.request.get(new URL(href!, page.url()).toString());
  expect(response.ok()).toBeTruthy();
  expect(response.headers()['content-type']).toContain('image/svg+xml');
  expect(await response.text()).toContain('viewBox="0 0 64 64"');
});

test('every tool card uses a local SVG sprite icon', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('#tools article');
  await expect(cards).toHaveCount(19);

  const firstIcon = cards.first().locator('svg use');
  const firstHref = await firstIcon.getAttribute('href');
  expect(firstHref).toMatch(/icons\.v2\.svg#icon-[a-z-]+$/);

  const spriteUrl = new URL(firstHref!.split('#')[0], page.url()).toString();
  const spriteResponse = await page.request.get(spriteUrl);
  expect(spriteResponse.ok()).toBeTruthy();
  const sprite = await spriteResponse.text();

  for (let index = 0; index < (await cards.count()); index += 1) {
    const icon = cards.nth(index).locator('svg use');
    await expect(icon).toHaveAttribute('href', /icons\.v2\.svg#icon-[a-z-]+$/);
    const href = await icon.getAttribute('href');
    const symbolId = href?.split('#')[1];
    expect(symbolId).toBeTruthy();
    expect(sprite).toContain(`id="${symbolId}"`);
  }
});

test('axe scans the homepage in light and dark themes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('#main-content')).toHaveAttribute('data-app-ready', 'true');

  await setTheme(page, 'light');
  await auditCurrentScreen(page, 'homepage-light');
  await setTheme(page, 'dark');
  await auditCurrentScreen(page, 'homepage-dark');
});

for (const buttonName of TOOL_BUTTON_NAMES) {
  const toolName = buttonName.replace(/^Open /, '').replace(/ — Open tool$/, '');

  test(`axe scans ${toolName} in light and dark themes`, async ({ page }) => {
    await openToolWorkspace(page, buttonName);
    await setTheme(page, 'light');
    await auditCurrentScreen(page, `${toolName}-light`);
    await setTheme(page, 'dark');
    await auditCurrentScreen(page, `${toolName}-dark`);
  });
}

test('axe scans the advanced PDF workspace in light and dark themes', async ({ page }) => {
  await page.goto('/advanced');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.getByRole('heading', { name: 'Advanced PDF workspace' })).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  await auditCurrentScreen(page, 'advanced-workspace-light');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await settleVisualTransitions(page);
  await auditCurrentScreen(page, 'advanced-workspace-dark');
});

test('organize pages opens a single-file chooser', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#main-content')).toHaveAttribute('data-app-ready', 'true');

  const organizerCard = page
    .locator('#tools article')
    .filter({ has: page.getByRole('heading', { name: 'Organize pages' }) });
  await expect(organizerCard).toBeVisible();
  const fileChooserPromise = page.waitForEvent('filechooser', { timeout: 5_000 });
  await organizerCard.getByRole('button', { name: 'Open tool', exact: true }).click();
  const fileChooser = await fileChooserPromise;
  expect(fileChooser.isMultiple()).toBe(false);
});

test('axe scans the protect PDF page in light and dark themes', async ({ page }) => {
  await page.goto('/protect-pdf');
  await expect(page.locator('main')).toHaveAttribute('data-app-ready', 'true');
  await auditCurrentScreen(page, 'protect-pdf-light');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await settleVisualTransitions(page);
  await auditCurrentScreen(page, 'protect-pdf-dark');
});

test('axe scans the unlock PDF page in light and dark themes', async ({ page }) => {
  await page.goto('/unlock-pdf');
  await expect(page.locator('body')).toBeVisible();
  await auditCurrentScreen(page, 'unlock-pdf-light');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await settleVisualTransitions(page);
  await auditCurrentScreen(page, 'unlock-pdf-dark');
});

test('axe scans the full PDF preview dialog in light and dark themes', async ({ page }) => {
  test.setTimeout(90_000);
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const label of ['PREVIEW ACCESSIBILITY PAGE ONE', 'PREVIEW ACCESSIBILITY PAGE TWO']) {
    const pdfPage = document.addPage([612, 792]);
    pdfPage.drawText(label, { x: 48, y: 720, size: 20, font });
  }

  await page.goto('/');
  await expect(page.locator('#main-content')).toHaveAttribute('data-app-ready', 'true');
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles({
      name: 'preview-accessibility.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await document.save())
    });

  await expect(page.getByRole('heading', { name: 'Organize pages' })).toBeVisible({
    timeout: 20_000
  });
  await expect(page.getByTestId('pdf-page-thumbnail').locator('img')).toHaveAttribute(
    'alt',
    'Exact first-page thumbnail of preview-accessibility.pdf',
    { timeout: 20_000 }
  );
  // Change themes while the modal is closed: its backdrop intentionally
  // blocks interaction with the page-level theme toggle.
  await setTheme(page, 'light');
  await page
    .getByRole('button', {
      name: 'View PDF — preview preview-accessibility.pdf'
    })
    .click();
  const previewDialog = page.getByTestId('pdf-preview-dialog');
  await expect(previewDialog).toBeVisible();
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();
  await expect(previewDialog).toBeFocused();
  const documentPageArea = previewDialog.getByRole('region', { name: 'Document page area' });
  await expect(documentPageArea).toHaveAttribute('tabindex', '0');

  const dialogControls = previewDialog.locator(
    'a[href]:visible, button:not([disabled]):visible, input:not([disabled]):visible, select:not([disabled]):visible, textarea:not([disabled]):visible, [tabindex]:not([tabindex="-1"]):visible'
  );
  const controlCount = await dialogControls.count();
  expect(controlCount).toBeGreaterThan(0);

  await page.keyboard.press('Shift+Tab');
  await expect(dialogControls.last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialogControls.first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialogControls.last()).toBeFocused();

  await auditCurrentScreen(page, 'pdf-preview-dialog-light');

  await page.keyboard.press('Escape');
  await expect(previewDialog).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'View PDF — preview preview-accessibility.pdf' })
  ).toBeFocused();

  await setTheme(page, 'dark');
  await page
    .getByRole('button', {
      name: 'View PDF — preview preview-accessibility.pdf'
    })
    .click();
  await expect(page.getByTestId('pdf-preview-dialog')).toBeVisible();
  await expect(page.locator('[aria-label="PDF viewer"]')).toBeVisible();
  await auditCurrentScreen(page, 'pdf-preview-dialog-dark');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pdf-preview-dialog')).toHaveCount(0);
});

import { expect, test, type Page } from '@playwright/test';

const AXE_CORE_URL = 'https://cdn.jsdelivr.net/npm/axe-core@4.14.1/axe.min.js';
const TOOL_BUTTONS = '#tools button[aria-label$="Open tool"]';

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
  await page.addScriptTag({ url: AXE_CORE_URL });
}

async function auditCurrentScreen(page: Page, screen: string) {
  const violations = await page.evaluate(async () => {
    const axe = (window as Window & { axe?: AxeApi }).axe;
    if (!axe) throw new Error('axe-core did not load in the browser.');

    const result = await axe.run(document);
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

  console.log(`[axe-core] screen=${screen} violations=${JSON.stringify(violations)}`);
  expect(violations, `${screen} should have no axe-core violations`).toEqual([]);
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  const button = page.locator('header button[aria-pressed]');
  const expected = theme === 'dark' ? 'true' : 'false';
  if ((await button.getAttribute('aria-pressed')) !== expected) {
    await button.click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
}

test('axe scans all PDF tools in light and dark themes', async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('#main-content')).toHaveAttribute('data-app-ready', 'true');
  await injectAxe(page);

  await setTheme(page, 'light');
  await auditCurrentScreen(page, 'homepage-light');
  await setTheme(page, 'dark');
  await auditCurrentScreen(page, 'homepage-dark');
  await setTheme(page, 'light');

  const toolNames = await page
    .locator(TOOL_BUTTONS)
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('aria-label') ?? 'Unnamed tool')
    );
  expect(toolNames.length).toBeGreaterThan(0);

  for (let index = 0; index < toolNames.length; index += 1) {
    const toolName = toolNames[index];
    await page.locator(TOOL_BUTTONS).nth(index).click();

    const backButton = page.getByRole('button', { name: /Back to tools/ });
    await expect(
      backButton,
      `${toolName} should open its workspace without a source file`
    ).toBeVisible({ timeout: 20_000 });

    await setTheme(page, 'light');
    await auditCurrentScreen(page, `${toolName}-light`);
    await setTheme(page, 'dark');
    await auditCurrentScreen(page, `${toolName}-dark`);
    await setTheme(page, 'light');

    await backButton.click();
    await expect(page.locator('#tools')).toBeVisible();
  }

  const organizerCard = page
    .locator('#tools article')
    .filter({ has: page.getByRole('heading', { name: 'Organize pages' }) });
  const fileChooserPromise = page.waitForEvent('filechooser');
  await organizerCard
    .getByRole('button', { name: 'Open tool — choose a PDF to organize pages' })
    .click();
  const fileChooser = await fileChooserPromise;
  expect(fileChooser.isMultiple()).toBe(false);

  await page.goto('/unlock-pdf');
  await injectAxe(page);
  await auditCurrentScreen(page, 'unlock-pdf-light');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
  await auditCurrentScreen(page, 'unlock-pdf-dark');
});

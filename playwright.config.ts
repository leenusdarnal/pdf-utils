import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: process.env.PDF_UTILS_PRODUCTION_URL ?? 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1365, height: 900 }
      }
    },
    {
      name: 'firefox',
      testMatch: '**/browser-compatibility.spec.ts',
      grep: /@cross-browser/,
      use: {
        browserName: 'firefox',
        viewport: { width: 1365, height: 900 }
      }
    },
    {
      name: 'webkit',
      testMatch: '**/browser-compatibility.spec.ts',
      grep: /@cross-browser/,
      use: {
        browserName: 'webkit',
        viewport: { width: 1365, height: 900 }
      }
    }
  ],
  webServer: process.env.PDF_UTILS_PRODUCTION_URL
    ? undefined
    : {
        command:
          process.env.PDF_UTILS_PREVIEW_SERVER === 'true'
            ? 'npm run preview -- --host 127.0.0.1 --port 4173'
            : 'npm run dev -- --host 127.0.0.1 --port 4173',
        url: 'http://127.0.0.1:4173/',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000
      }
});

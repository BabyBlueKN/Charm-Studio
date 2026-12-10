import { defineConfig, devices } from '@playwright/test';

// Runs against the Vite dev server. The default project uses the system Microsoft Edge (always
// present on Windows), so no browser download is needed. The browser matrix (Phase 10) adds
// Chrome, Firefox and WebKit: `PW_BROWSERS=all npx playwright test` (Firefox and WebKit need
// `npx playwright install firefox webkit` once). PW_CHANNEL overrides the default channel.
const all = process.env.PW_BROWSERS === 'all';
const common = { viewport: { width: 1600, height: 900 } };

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    acceptDownloads: true,
  },
  projects: [
    { name: 'edge', use: { ...devices['Desktop Edge'], ...common, channel: process.env.PW_CHANNEL ?? 'msedge' } },
    ...(all
      ? [
          { name: 'chrome', use: { ...devices['Desktop Chrome'], ...common, channel: 'chrome' } },
          { name: 'firefox', use: { ...devices['Desktop Firefox'], ...common } },
          { name: 'webkit', use: { ...devices['Desktop Safari'], ...common } },
        ]
      : []),
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

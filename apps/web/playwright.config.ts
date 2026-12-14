import { defineConfig, devices } from '@playwright/test';

// Runs against the Vite dev server. The default project uses the installed Google Chrome (the
// owner's browser, 2026-12-14; was Edge), so no browser download is needed. The browser matrix adds
// Edge, Firefox and WebKit: `PW_BROWSERS=all npx playwright test` (Firefox and WebKit need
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
    { name: 'chrome', use: { ...devices['Desktop Chrome'], ...common, channel: process.env.PW_CHANNEL ?? 'chrome' } },
    ...(all
      ? [
          { name: 'edge', use: { ...devices['Desktop Edge'], ...common, channel: 'msedge' } },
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

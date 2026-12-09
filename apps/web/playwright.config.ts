import { defineConfig } from '@playwright/test';

// Runs against the Vite dev server. Uses the system Microsoft Edge (always present on
// Windows) so no separate browser download is needed; set PW_CHANNEL to override.
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    channel: process.env.PW_CHANNEL ?? 'msedge',
    viewport: { width: 1600, height: 900 },
    acceptDownloads: true,
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

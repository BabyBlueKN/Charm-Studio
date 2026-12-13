import { defineConfig, devices } from '@playwright/test';

// Runs against the Vite dev server. The default project uses the system Microsoft Edge (always
// present on Windows), so no browser download is needed. The browser matrix (Phase 10) adds
// Chrome, Firefox and WebKit: `PW_BROWSERS=all npx playwright test` (Firefox and WebKit need
// `npx playwright install firefox webkit` once). PW_CHANNEL overrides the default channel.
const all = process.env.PW_BROWSERS === 'all';
const common = { viewport: { width: 1600, height: 900 } };
// Parallel worktrees (docs/collaboration/WORKTREE_SETUP.md): PW_PORT selects the checkout's dev port
// (5173 Codex, 5174 Claude, 5175 integration); PW_CHANNEL=bundled uses Playwright's own Chromium.
const port = Number(process.env.PW_PORT ?? 5173);
const channel = process.env.PW_CHANNEL === 'bundled' ? undefined : process.env.PW_CHANNEL ?? 'msedge';
// PW_EXECUTABLE: a preinstalled Chromium binary when the pinned Playwright's own browser is absent.
const launchOptions = process.env.PW_EXECUTABLE ? { launchOptions: { executablePath: process.env.PW_EXECUTABLE } } : {};

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    acceptDownloads: true,
  },
  projects: [
    { name: 'edge', use: { ...devices['Desktop Edge'], ...common, ...(channel ? { channel } : {}), ...launchOptions } },
    ...(all
      ? [
          { name: 'chrome', use: { ...devices['Desktop Chrome'], ...common, channel: 'chrome' } },
          { name: 'firefox', use: { ...devices['Desktop Firefox'], ...common } },
          { name: 'webkit', use: { ...devices['Desktop Safari'], ...common } },
        ]
      : []),
  ],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

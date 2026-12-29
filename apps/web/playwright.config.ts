import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Runs against the Vite dev server. The default project uses the installed Google Chrome (the
// owner's browser, 2026-12-14; was Edge), so no browser download is needed. The browser matrix adds
// Edge, Firefox and WebKit: `PW_BROWSERS=all npx playwright test` (Firefox and WebKit need
// `npx playwright install firefox webkit` once). PW_CHANNEL overrides the default channel.
const all = process.env.PW_BROWSERS === 'all';
// The dev server of this worktree, resolved exactly as vite.config.ts does (CHARM_DEV_PORT, else
// a tool-assigned PORT, else 5173), so the tests never run against another checkout's server.
const devUrl = `http://localhost:${Number(process.env.CHARM_DEV_PORT ?? process.env.PORT) || 5173}`;
// No test may reach a graphics computer that the owner has rented: the server looks for one in a file of the tests (generate.spec.ts).
process.env.CHARM_I23D_SETTINGS ??= join(tmpdir(), `charm-i23d-e2e-${new URL(devUrl).port}.json`);
const common = { viewport: { width: 1600, height: 900 } };

export default defineConfig({
  testDir: './e2e',
  // They need the built app and its own server (playwright.preview.config.ts).
  testIgnore: ['shared-folder.spec.ts', 'shared-lists.spec.ts'],
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: devUrl,
    acceptDownloads: true,
    // The app starts in simple mode; the tests use the whole modeller unless they say otherwise:
    // test.use({ storageState: { cookies: [], origins: [] } }) gives a first-time user.
    storageState: { cookies: [], origins: [{ origin: devUrl, localStorage: [{ name: 'charm-studio:mode', value: 'full' }] }] },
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
    url: devUrl,
    reuseExistingServer: !process.env.CHARM_CODEX,
    timeout: 120_000,
  },
});

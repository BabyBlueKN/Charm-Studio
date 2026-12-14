import { randomUUID } from 'node:crypto';
import { defineConfig } from '@playwright/test';

// Production build check: serves dist/ with `vite preview` (strict production CSP) and runs the
// release smoke test. Build first: `npm run build`.
// Ephemeral test-only bridge. Never use provider keys or a live companion session in tests.
const pairing = process.env.CHARM_TEST_PAIRING ??= randomUUID();
const token = process.env.CHARM_TEST_CLIENT ??= randomUUID();
// PW_CHANNEL=bundled with PW_EXECUTABLE: a preinstalled Chromium instead of Edge (see playwright.config.ts).
const channel = process.env.PW_CHANNEL === 'bundled' ? undefined : process.env.PW_CHANNEL ?? 'msedge';
const launchOptions = process.env.PW_EXECUTABLE ? { launchOptions: { executablePath: process.env.PW_EXECUTABLE } } : {};
export default defineConfig({
  testDir: './e2e',
  testMatch: ['smoke.spec.ts', 'assistant.spec.ts', 'labels.spec.ts'],
  timeout: 180_000,
  // Same as the development config: a cold production kernel takes longer than the 5 s default to report ready.
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', channel, ...launchOptions, viewport: { width: 1600, height: 900 }, acceptDownloads: true },
  webServer: { env: { CHARM_ASSISTANT: '1', CHARM_PAIRING_CODE: pairing, CHARM_MCP_TOKEN: token,
    OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '' }, command: 'npm run preview -- --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 120_000 },
});

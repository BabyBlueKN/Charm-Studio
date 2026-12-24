import { defineConfig } from '@playwright/test';

// Production build check: serves dist/ with `vite preview` (strict production CSP) and runs the
// release smoke test. Build first: `npm run build`.
export default defineConfig({
  testDir: './e2e',
  testMatch: ['smoke.spec.ts', 'assistant.spec.ts', 'model-split.spec.ts', 'shared-folder.spec.ts', 'shared-lists.spec.ts'],
  timeout: 180_000,
  // Same as the development config: a cold production kernel takes longer than the 5 s default to report ready.
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', channel: process.env.PW_CHANNEL ?? 'chrome', viewport: { width: 1600, height: 900 }, acceptDownloads: true,
    // These tests use the whole modeller; a first visit opens the simple Cookie Cutter tab.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'charm-studio:mode', value: 'full' }] }] },
    // A stuck click or fill fails with its call log instead of consuming the whole test timeout
    // (assistant.spec.ts:48 timed out twice in CI with no step named, 2026-12-14).
    actionTimeout: 30_000 },
  webServer: { command: 'npm run preview -- --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 120_000 },
});

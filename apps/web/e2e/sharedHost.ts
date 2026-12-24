/**
 * The server of docs/DEPLOYMENT.md on the built app, with a temporary folder, and browsers that stand for the phone and the computer.
 * The sign-in of Tailscale is written by the test. Never the owner's own server or folder.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const port = Number(process.env.CHARM_HOST_PORT) || 5190, site = `http://127.0.0.1:${port}`, login = 'owner@example.com';

/** Closed with the server: one that stays open would go on with the next server at the same address, and bring its lists there. */
const opened: BrowserContext[] = [];

export async function startHost(more: Record<string, string> = {}): Promise<{ folder: string; said: () => string; stop: () => Promise<void> }> {
  const root = mkdtempSync(join(tmpdir(), 'charm-shared-')), folder = join(root, 'Charm Studio');
  const server: ChildProcess = spawn(process.execPath, ['tools/host.mjs'], { cwd: fileURLToPath(new URL('../../..', import.meta.url)), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, CHARM_HOST_PORT: String(port), CHARM_DESIGNS_FOLDER: folder, CHARM_DESIGNS_LOGIN: login, CHARM_DESIGNS_SITE: site, CHARM_DESIGNS_LISTS: '', ...more } });
  let said = '';
  server.stdout!.on('data', (d) => { said += d; });
  await expect.poll(() => said).toContain('Designs are kept in the folder that was set');
  expect(said).not.toContain(root);
  return { folder, said: () => said, stop: async () => {
    for (const c of opened.splice(0)) await c.close();
    if (server.exitCode === null) await new Promise((done) => { server.once('exit', done); server.kill(); });
    rmSync(root, { recursive: true, force: true });
  } };
}

export interface Look { size?: { width: number; height: number }; dark?: boolean; /** What the browser had before. */ had?: Record<string, string> }
export async function openDevice(browser: Browser, phone: boolean, errors: string[], { size, dark, had }: Look = {}): Promise<Page> {
  const context = await browser.newContext({ baseURL: site, extraHTTPHeaders: { 'Tailscale-User-Login': login }, colorScheme: dark ? 'dark' : 'light',
    storageState: { cookies: [], origins: had ? [{ origin: site, localStorage: Object.entries(had).map(([name, value]) => ({ name, value })) }] : [] },
    ...(phone ? { viewport: size ?? { width: 375, height: 812 }, hasTouch: true, isMobile: true } : { viewport: size ?? { width: 1280, height: 800 } }) });
  opened.push(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  return page;
}

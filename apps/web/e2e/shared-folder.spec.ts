/**
 * The same designs on the phone and the computer (W-27): two browsers on the server of docs/DEPLOYMENT.md, with a temporary folder.
 * Emulated phone; the sign-in of Tailscale is written by the test. SHOTS=<folder> saves pictures.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';

const port = Number(process.env.CHARM_HOST_PORT) || 5190, site = `http://127.0.0.1:${port}`, login = 'owner@example.com';
let server: ChildProcess, root = '', folder = '';
test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'charm-shared-'));
  folder = join(root, 'Charm Studio');
  server = spawn(process.execPath, ['tools/host.mjs'], { cwd: fileURLToPath(new URL('../../..', import.meta.url)), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, CHARM_HOST_PORT: String(port), CHARM_DESIGNS_FOLDER: folder, CHARM_DESIGNS_LOGIN: login, CHARM_DESIGNS_SITE: site } });
  let said = '';
  server.stdout!.on('data', (d) => { said += d; });
  await expect.poll(() => said).toContain('Designs are kept in the folder that was set');
  expect(said).not.toContain(root);
});
test.afterAll(async () => {
  if (server.exitCode === null) await new Promise((done) => { server.once('exit', done); server.kill(); });
  rmSync(root, { recursive: true, force: true });
});

type Cs = { __charmStudio: { docStore: { project: { name: string; rootIds: string[] } }; commands: { addPrimitive(s: unknown, kind: string, o: object): string } } };
const errors: string[] = [];
async function device(browser: Browser, phone: boolean): Promise<Page> {
  const context = await browser.newContext({ baseURL: site, extraHTTPHeaders: { 'Tailscale-User-Login': login }, storageState: { cookies: [], origins: [] }, ...(phone ? { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }) });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  return page;
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const files = () => readdirSync(folder).filter((f) => f.endsWith('.wcad'));
const inFolder = () => files().map((f) => (JSON.parse(readFileSync(join(folder, f), 'utf8')) as { card: { name: string; about: string } }).card).map((c) => `${c.name}: ${c.about}`).sort();
const parts = (page: Page) => page.evaluate(() => (window as unknown as Cs).__charmStudio.docStore.project.rootIds.length);

async function make(page: Page, shape: string) {
  await page.getByRole('searchbox', { name: 'Find a shape' }).fill(shape);
  await page.getByTestId('phone-shapes').getByRole('button', { name: shape, exact: true }).tap();
  await in3D(page);
}
async function in3D(page: Page) {
  await expect(page.getByTestId('phone-next')).toBeEnabled({ timeout: 90_000 });
}
/** My designs on the phone, read again. */
async function mine(page: Page) {
  await page.getByTestId('phone-menu').tap();
  await page.getByRole('menuitem', { name: 'My designs' }).tap();
  await page.getByRole('button', { name: 'Pick a shape', exact: true }).tap();
  await page.getByRole('button', { name: 'My designs', exact: true }).tap();
  return page.getByTestId('phone-designs').getByRole('button');
}
async function openMenu(page: Page) {
  await expect(async () => {
    if (!(await page.getByTestId('open').isVisible())) await page.getByTestId('project-menu').click();
    await page.getByTestId('open').click({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  return page.getByTestId('design-card');
}

test('made on the phone, opened on the computer, changed on both: nothing is lost', async ({ browser }) => {
  test.setTimeout(300_000);
  const phone = await device(browser, true);
  await make(phone, 'Bunny');
  await expect.poll(inFolder, { timeout: 30_000 }).toEqual(['Bunny: 1 stamp and 1 cutter']);
  let tiles = await mine(phone);
  await expect(tiles).toHaveCount(1);
  await expect(tiles).not.toContainText('Only on this phone');
  await expect(phone.getByText('Your designs are the same here and on your computer.')).toBeVisible();
  await expect(phone.getByText('the phone may delete them')).toHaveCount(0);
  await shot(phone, 'shared-phone');

  // The computer has it on its first page, opens it and adds a part.
  const computer = await device(browser, false);
  await expect(computer.getByTestId('welcome-design')).toContainText('Bunny');
  await computer.getByTestId('welcome-design').click();
  await expect.poll(() => parts(computer)).toBe(2);
  await computer.evaluate(() => { const cs = (window as unknown as Cs).__charmStudio; cs.commands.addPrimitive(cs.docStore, 'box', { params: { width: 20 } }); });
  await expect.poll(inFolder, { timeout: 30_000 }).toEqual(['Bunny: 1 stamp, 1 cutter and 1 more']);

  // The phone still has the first one open, and makes it larger.
  await phone.getByRole('button', { name: /^Go on with/ }).tap();
  await phone.getByRole('button', { name: /Large/ }).tap();
  await in3D(phone);
  await expect.poll(inFolder, { timeout: 30_000 }).toEqual(['Bunny (from the phone): 1 stamp and 1 cutter', 'Bunny: 1 stamp, 1 cutter and 1 more']);
  await expect(phone.getByText('You also changed “Bunny” on your computer.')).toBeVisible();
  tiles = await mine(phone);
  await expect(tiles).toHaveCount(2);
  await expect(tiles.filter({ hasText: 'Open now' })).toContainText('Bunny (from the phone)');
  await shot(phone, 'shared-phone-both');
  // It goes on as that one: no third design.
  await tiles.filter({ hasNotText: 'from the phone' }).tap();
  await expect.poll(() => parts(phone)).toBe(3);

  let cards = await openMenu(computer);
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: 'from the phone' })).toHaveCount(1);
  await shot(computer, 'shared-computer');
  await cards.filter({ hasText: 'from the phone' }).locator('.design-open').click();
  await expect.poll(() => parts(computer)).toBe(2);
  expect(files()).toHaveLength(2);
  expect(errors).toEqual([]);

  // The computer cannot be reached: the phone goes on alone, says so, and copies later.
  await phone.route('**/__charm_designs**', (r) => r.abort());
  await mine(phone);
  await phone.getByRole('button', { name: 'Pick a shape', exact: true }).tap();
  await make(phone, 'Heart with arrow');
  tiles = await mine(phone);
  await expect(tiles).toHaveCount(3);
  await expect(tiles.filter({ hasText: 'Heart' })).toContainText('Only on this phone');
  await expect(phone.getByText('the phone may delete them')).toBeVisible();
  await shot(phone, 'shared-phone-away');
  expect(files()).toHaveLength(2);
  await phone.unroute('**/__charm_designs**');
  tiles = await mine(phone);
  await expect(tiles.filter({ hasText: 'Heart' })).not.toContainText('Only on this phone');
  await expect.poll(files).toHaveLength(3);

  // Deleted on the computer: gone from both lists, kept in the "deleted" folder.
  await computer.reload();
  await expect(computer.getByTestId('doc-tab')).toHaveCount(2);
  await computer.getByTestId('doc-tab').filter({ hasNotText: 'from the phone' }).getByTestId('doc-close').click();
  cards = await openMenu(computer);
  await expect(cards).toHaveCount(3);
  await computer.getByRole('button', { name: 'Delete Bunny', exact: true }).click();
  await expect(cards).toHaveCount(2);
  await expect.poll(files).toHaveLength(2);
  expect(readdirSync(join(folder, 'deleted'))).toHaveLength(1);
  tiles = await mine(phone);
  await expect(tiles).toHaveCount(2);
  await expect(tiles.filter({ hasText: 'from the phone' })).toHaveCount(1);

  // Deleted in a browser that cannot reach the folder now: the folder is told later.
  await computer.route('**/__charm_designs**', (r) => r.abort());
  await computer.getByRole('button', { name: 'Delete Heart with arrow', exact: true }).click();
  await expect(cards).toHaveCount(1);
  expect(files()).toHaveLength(2);
  await computer.unroute('**/__charm_designs**');
  await computer.reload();
  await expect.poll(files).toHaveLength(1);
  expect(inFolder()).toEqual(['Bunny (from the phone): 1 stamp and 1 cutter']);
  expect(errors).toEqual([]);
});

test('a cookie that was only looked at on the phone stays in the folder when another shape is picked', async ({ browser }) => {
  const phone = await device(browser, true);
  await make(phone, 'Pumpkin');
  await expect.poll(inFolder, { timeout: 30_000 }).toContain('Pumpkin: 1 stamp and 1 cutter');
  await phone.getByRole('button', { name: 'Back', exact: true }).tap();
  await make(phone, 'Snowman');
  await expect.poll(inFolder, { timeout: 30_000 }).toContain('Snowman: 1 stamp and 1 cutter');
  expect(inFolder()).toContain('Pumpkin: 1 stamp and 1 cutter');
});

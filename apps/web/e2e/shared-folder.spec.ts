/**
 * The same designs on the phone and the computer (W-27): two browsers on the server of docs/DEPLOYMENT.md, with a temporary folder.
 * Emulated phone; the sign-in of Tailscale is written by the test. SHOTS=<folder> saves pictures.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openDevice, startHost } from './sharedHost';

let folder = '', stop = async (): Promise<void> => undefined;
test.beforeAll(async () => { ({ folder, stop } = await startHost()); });
test.afterAll(() => stop());

type Cs = { __charmStudio: { docStore: { project: { name: string; rootIds: string[] } }; commands: { addPrimitive(s: unknown, kind: string, o: object): string } } };
const errors: string[] = [];
const device = (browser: Browser, phone: boolean): Promise<Page> => openDevice(browser, phone, errors);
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

test('a large design reaches the folder over a slow connection, which takes longer than a folder may be silent', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await device(browser, false), slow = await page.context().newCDPSession(page);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as Cs).__charmStudio)).toBe(true);
  // About 1 MB in one part. That it has no shape does not matter here.
  await page.evaluate(() => {
    const cs = (window as unknown as Cs).__charmStudio as unknown as { docStore: unknown; commands: { addImported(s: unknown, parts: object[]): string[] } };
    cs.commands.addImported(cs.docStore, [{ name: 'Large', shape: 'QUJD'.repeat(250_000), position: [0, 0, 0], source: { fileName: 'large.step', unit: 'inches' } }]);
  });
  let began = 0, took = 0, bytes = 0;
  page.on('request', (r) => { if (r.url().endsWith('/save')) { began ||= Date.now(); bytes = r.postDataBuffer()?.length ?? 0; } });
  await slow.send('Network.enable');
  await slow.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: 50_000 });
  await expect.poll(() => { const there = inFolder().some((d) => d.startsWith('Large')); if (there) took ||= Date.now() - began; return there; }, { timeout: 120_000 }).toBe(true);
  expect(bytes).toBeGreaterThan(700_000);
  // In one go: longer than the 10 seconds of silence, and not given up and begun again.
  expect(took).toBeGreaterThan(12_000);
  await expect(page.getByText(/cannot be reached/)).toHaveCount(0);
});

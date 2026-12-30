/**
 * My filaments, My shapes and what was learned, the same on the phone and the computer (W-27): two browsers on the server of docs/DEPLOYMENT.md, with a
 * temporary folder. All rolls and shapes are made up. SHOTS=<folder> saves pictures.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import AxeBuilder, { settle } from './axe';
import { fromList } from './inventoryUse';
import { scan, unusable } from './phoneUse';
import { openDevice, startHost, type Look } from './sharedHost';

test.setTimeout(300_000);
const errors: string[] = [];
let folder = '', said = () => '', stop = async (): Promise<void> => undefined;
test.beforeEach(async () => { errors.length = 0; ({ folder, said, stop } = await startHost({ CHARM_DESIGNS_LISTS: 'on' })); });
test.afterEach(() => stop());

const PLUM = { productId: 'GFA01', colour: 'Plum', rolls: 2 }, CHARCOAL = { productId: 'GFA01', colour: 'Charcoal', rolls: 1 };
const had = (...l: object[]) => ({ 'charm-studio:my-filaments': JSON.stringify(l) });
const PHONE = { width: 390, height: 844 }, PC = { width: 1024, height: 768 };
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settle(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const csv = () => join(folder, 'Filaments.csv');
/** Colour and rolls of each line of the CSV. */
const filaments = () => (existsSync(csv()) ? readFileSync(csv(), 'utf8').split('\r\n').slice(1).filter(Boolean).map((l) => l.split(',')).map((c) => `${c[3]} ${c[6]}`).sort() : []);
const shapes = () => (existsSync(join(folder, 'my-shapes.json')) ? (JSON.parse(readFileSync(join(folder, 'my-shapes.json'), 'utf8')) as { shapes: { name: string }[] }).shapes.map((s) => s.name).sort() : []);
const wide = (page: Page) => page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
const oneLine = async (page: Page, kind: string) => expect((await id(page, `shared-${kind}`).boundingBox())!.height).toBeLessThan(32);
const away = (page: Page, yes: boolean) => (yes ? page.route('**/__charm_designs/**', (r) => r.abort()) : page.unroute('**/__charm_designs/**'));
/** As when one comes back to the app. */
const look = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** The Inventory of a device, with what it had before. */
async function stock(browser: Browser, phone: boolean, l: Look = {}): Promise<Page> {
  const page = await openDevice(browser, phone, errors, { size: phone ? PHONE : PC, ...l });
  if (phone) { await id(page, 'phone-menu').tap(); await page.getByRole('menuitem', { name: /Inventory/ }).tap(); } else await id(page, 'tab-inventory').click();
  await expect(id(page, 'inventory')).toBeVisible();
  return page;
}
const sum = (page: Page) => id(page, 'stock-sum');
const row = (page: Page, text: string) => id(page, 'stock-row').filter({ hasText: text });
/** The phone with a cookie, on its last step, with the filaments of the stamp open. */
async function phoneList(browser: Browser, l: Look = {}): Promise<Page> {
  const page = await openDevice(browser, true, errors, { size: PHONE, ...l });
  await id(page, 'phone-shapes').getByRole('button', { name: 'Bunny', exact: true }).tap();
  await expect(id(page, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await id(page, 'phone-next').tap();
  await id(page, 'phone-filament').tap();
  await id(page, 'phone-spool').first().tap();
  return page;
}
const chips = (page: Page) => id(page, 'filament-groups').locator('.filament-colour-name');

test('two filled lists become one; added, removed and changed on either is on both, also after a time without the computer', async ({ browser }) => {
  expect(said()).toContain('My filaments and My shapes too.');
  const pc = await stock(browser, false, { had: had(PLUM, CHARCOAL) });
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Plum 2']);
  await expect(id(pc, 'shared-filaments')).toContainText('On phone and computer');
  const phone = await phoneList(browser, { had: had({ ...PLUM, rolls: 1 }, { productId: 'GFA06', colour: 'Pink', rolls: 1 }) });
  // In the picker, My filaments is first, with those of the computer.
  await expect(id(phone, 'filaments-mine')).toHaveAttribute('aria-pressed', 'true');
  await expect(chips(phone)).toHaveCount(3);
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Pink 1', 'Plum 2']);
  await expect(sum(pc)).toHaveText('3 filaments, 4 rolls, 4 kg left');
  await expect(chips(phone).filter({ hasText: 'Charcoal' })).toBeVisible();
  // "All brands" for one part is not kept for the next one.
  await id(phone, 'filaments-all').tap();
  await id(phone, 'phone-sheet').getByRole('button', { name: 'Back to the list' }).tap();
  await id(phone, 'phone-spool').first().tap();
  await expect(id(phone, 'filaments-mine')).toHaveAttribute('aria-pressed', 'true');
  await id(phone, 'mine-open').tap();
  await expect(sum(phone)).toHaveText('3 filaments, 4 rolls, 4 kg left');
  await shot(phone, 'A-phone-same'); await shot(pc, 'B-computer-same');

  // Taken off on the phone, added on the computer, while the phone has no connection.
  await away(phone, true);
  await row(phone, 'Charcoal').getByTestId('stock-open').tap();
  await id(phone, 'stock-remove').tap();
  await expect(id(phone, 'shared-filaments')).toContainText('Computer not reached');
  await shot(phone, 'C-phone-away');
  await fromList(pc, 'Bambu PLA Silk+ Pink x3');
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Pink 4', 'Plum 2']);
  await away(phone, false);
  await look(phone);
  await expect(sum(phone)).toHaveText('2 filaments, 6 rolls, 6 kg left');
  await expect.poll(filaments).toEqual(['Pink 4', 'Plum 2']);
  await expect(id(phone, 'shared-filaments')).toContainText('On phone and computer');
  await expect(sum(pc)).toHaveText('2 filaments, 6 rolls, 6 kg left');
  // And stays so after a reload of both.
  await pc.reload();
  await expect(sum(pc)).toHaveText('2 filaments, 6 rolls, 6 kg left');
  await phone.reload();
  await expect.poll(() => phone.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:my-filaments')!) as object[]).length)).toBe(2);
  expect(filaments()).toEqual(['Pink 4', 'Plum 2']);
  expect(errors).toEqual([]);
});

test('the file changed by hand is in the app within seconds; a line that cannot be read is named and left as it is', async ({ browser }) => {
  const pc = await stock(browser, false, { had: had(PLUM, CHARCOAL) });
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Plum 2']);
  const text = readFileSync(csv(), 'utf8').replace(/(Plum,[^,]*,[^,]*,)2/, '$15').replace(/.*Charcoal.*\r\n/, '');
  writeFileSync(csv(), `${text}Acme,PLA Glow,PLA,Seafoam,#5FD3B4,,1,750,300,,,,\r\nAcme,PLA Glow,PLA,Sky,,,many,,,,,,\r\n`);
  const from = Date.now();
  await expect(sum(pc)).toHaveText('2 filaments, 6 rolls, 5.3 kg left', { timeout: 15_000 });
  console.log(`by hand to screen: ${((Date.now() - from) / 1000).toFixed(1)} s`);
  await expect(id(pc, 'stock-bad')).toContainText('Line 4');
  await shot(pc, 'I-computer-by-hand');
  // A change in the app goes into the same file, and the line is still there.
  await row(pc, 'Seafoam').getByTestId('rolls-more').click();
  await expect.poll(filaments).toEqual(['Plum 5', 'Seafoam 2', 'Sky many']);
  expect(readFileSync(csv(), 'utf8')).toContain('Acme,PLA Glow,PLA,Sky,,,many,,,,,,\r\n');
  expect(errors).toEqual([]);
});

test('a file that is no list: a plain message, the list works, and the file is left alone', async ({ browser }) => {
  writeFileSync(csv(), 'milk\r\nbread\r\n');
  const pc = await stock(browser, false, { had: had(PLUM) });
  await expect(id(pc, 'shared-filaments')).toContainText('Filaments.csv cannot be read');
  await fromList(pc, 'Bambu PLA Silk+ Pink');
  await expect(sum(pc)).toHaveText('2 filaments, 3 rolls, 3 kg left');
  await id(pc, 'shared-filaments').getByRole('button').click();
  await expect(id(pc, 'help-text')).toContainText('Its first line has to name the columns');
  await shot(pc, 'D-computer-damaged');
  expect(readFileSync(csv(), 'utf8')).toBe('milk\r\nbread\r\n');
});

for (const dark of [false, true]) test(`it fits with wide letters and can be read, ${dark ? 'dark' : 'light'}`, async ({ browser }) => {
  const pc = await stock(browser, false, { dark, had: had(PLUM) });
  await wide(pc);
  await expect(id(pc, 'shared-filaments')).toContainText('On phone and computer');
  await oneLine(pc, 'filaments');
  await settle(pc);
  const r = await new AxeBuilder({ page: pc }).include('.inventory').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  await shot(pc, `E-computer-wide-${dark ? 'dark' : 'light'}`);
  const phone = await stock(browser, true, { dark });
  await expect(sum(phone)).toHaveText('1 filament, 2 rolls, 2 kg left');
  for (const letters of ['normal', 'wide']) {
    if (letters === 'wide') await wide(phone);
    await oneLine(phone, 'filaments');
    await scan(phone);
    expect(await unusable(phone)).toEqual([]);
    await shot(phone, `F-phone-${letters}-${dark ? 'dark' : 'light'}`);
  }
  await away(phone, true);
  await look(phone);
  await expect(id(phone, 'shared-filaments')).toContainText('Computer not reached');
  await oneLine(phone, 'filaments');
  await scan(phone);
  expect(errors).toEqual([]);
});

const ring = (w: number) => [{ outer: [[0, 0], [w, 0], [w, 20], [0, 20]], holes: [] }];
const file = (...names: [string, number][]) => ({ name: 'shapes.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'charm-studio-shapes', version: 1, shapes: names.map(([name, w]) => ({ name, kind: 'pieces', drawing: ring(w) })) })) });

test('my shapes: added on either is on both, with its picture; removed on one is gone on the other', async ({ browser }) => {
  const pc = await openDevice(browser, false, errors, { size: PC });
  await id(pc, 'welcome-empty').click();
  await id(pc, 'add-panel-open').click();
  const mine = id(pc, 'my-shapes');
  await mine.locator('input[type=file]').setInputFiles(file(['Door', 20], ['Wall', 40]));
  await expect.poll(shapes).toEqual(['Door', 'Wall']);
  await expect(id(pc, 'shared-shapes')).toContainText('On phone and computer');

  const phone = await openDevice(browser, true, errors, { size: PHONE });
  await phone.getByRole('button', { name: 'My designs', exact: true }).tap();
  const tiles = id(phone, 'phone-my-shapes').getByRole('button');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first().locator('svg')).toBeVisible();
  await expect(id(phone, 'shared-shapes')).toContainText('On phone and computer');
  await expect(phone.getByText('the phone may delete them')).toHaveCount(0);
  await scan(phone);
  expect(await unusable(phone)).toEqual([]);
  await oneLine(pc, 'shapes');
  await shot(phone, 'G-phone-shapes'); await shot(pc, 'H-computer-shapes');
  await wide(pc);
  await oneLine(pc, 'shapes');
  await settle(pc);
  const r = await new AxeBuilder({ page: pc }).include('[data-testid="my-shapes"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  // One with a name that is taken gets a number on both.
  await id(phone, 'phone-file').setInputFiles(file(['Door', 60]));
  await expect.poll(shapes).toEqual(['Door', 'Door 2', 'Wall']);
  await look(pc);
  await expect(id(pc, 'mine-tile')).toHaveCount(3);
  await pc.getByRole('button', { name: 'More for Wall' }).click();
  await id(pc, 'mine-delete').click();
  await expect.poll(shapes).toEqual(['Door', 'Door 2']);
  await look(phone);
  await expect(tiles).toHaveCount(2);
  await expect(tiles.filter({ hasText: 'Wall' })).toHaveCount(0);

  await away(phone, true);
  await look(phone);
  await expect(id(phone, 'shared-shapes')).toContainText('Computer not reached');
  await expect(phone.getByText('the phone may delete them')).toBeVisible();
  await tiles.filter({ hasText: 'Door 2' }).tap();
  await expect(id(phone, 'phone-next')).toBeEnabled({ timeout: 90_000 });
  expect(errors).toEqual([]);
});

test('a print saved on the phone waits on the computer too; Printed there takes it off once, in the file as well', async ({ browser }) => {
  const white = { productId: 'GFA10', colour: 'White', rolls: 1 }, pc = await stock(browser, false, { had: had(white) });
  await expect.poll(filaments).toEqual(['White 1']);
  const phone = await openDevice(browser, true, errors, { size: PHONE });
  await id(phone, 'phone-shapes').getByRole('button', { name: 'Bunny', exact: true }).tap();
  await expect(id(phone, 'phone-next')).toHaveAttribute('aria-disabled', 'false', { timeout: 90_000 });
  await id(phone, 'phone-next').tap();
  await id(phone, 'phone-save').tap();
  await look(pc);
  await expect(id(pc, 'waiting')).toContainText('Bunny', { timeout: 60_000 });
  await expect(id(pc, 'stock-planned')).toBeVisible();
  await id(pc, 'wait-printed').click();
  const left = async () => Number(await id(pc, 'stock-left').first().inputValue());
  await expect.poll(left).toBeLessThan(990);
  const grams = await left();
  expect(grams).toBeGreaterThan(950);
  await expect.poll(() => readFileSync(csv(), 'utf8').split('\r\n')[1]!.split(',')[8]).toBe(String(grams));
  // Nothing about it is left on the phone either.
  await phone.reload();
  // The menu closes when the design left behind opens, which is a moment after the page.
  await expect(async () => {
    if (!await phone.getByRole('menuitem', { name: /Inventory/ }).isVisible()) await id(phone, 'phone-menu').tap();
    await phone.getByRole('menuitem', { name: /Inventory/ }).tap({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
  await expect(row(phone, 'White').getByTestId('stock-left').first()).toHaveValue(String(grams), { timeout: 60_000 });
  await expect(id(phone, 'waiting')).toHaveCount(0);
});

test('phone and computer share what was learned: it is a file in the folder, and what is removed goes on both', async ({ browser }) => {
  const file = join(folder, 'what-i-learned.json');
  const kept = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:learning') ?? '{"decisions":[]}') as { decisions: { of: string }[] }).decisions.map((d) => d.of).sort());
  const record = (n: number) => JSON.stringify({ version: 2, on: true, shared: false, forgotten: {}, decisions: [{ about: 'held-on-plate', of: `p-${n}`, when: 1000 + n, app: '1.0.0', situation: { case: `p-${n}`, grip: 12 }, usual: 'held', proposed: 'held', kept: n === 1 ? 'came-loose' : 'held', from: 'print' }] });
  const there = () => (existsSync(file) ? ((JSON.parse(readFileSync(file, 'utf8')) as { decisions: { of: string }[] }).decisions.map((d) => d.of).sort()) : []);
  const pc = await openDevice(browser, false, errors, { had: { 'charm-studio:learning': record(1) } });
  await expect.poll(there, { timeout: 20_000 }).toEqual(['p-1']);
  const phone = await openDevice(browser, true, errors, { had: { 'charm-studio:learning': record(2) } });
  await expect.poll(there, { timeout: 20_000 }).toEqual(['p-1', 'p-2']);
  await expect.poll(() => kept(phone)).toEqual(['p-1', 'p-2']);
  await pc.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(async () => (await kept(pc)).length, { timeout: 20_000 }).toBe(2);
  await id(pc, 'open-settings').click();
  await pc.getByRole('dialog').getByRole('button', { name: 'What I learned' }).click();
  await expect(id(pc, 'shared-learned')).toContainText('On phone and computer');
  await id(pc, 'learned-each').click();
  await id(pc, 'learned-entries').getByRole('button', { name: /came loose/ }).click();
  await expect.poll(there, { timeout: 20_000 }).toEqual(['p-2']);
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => kept(phone), { timeout: 20_000 }).toEqual(['p-2']);
  expect(errors).toEqual([]);
});

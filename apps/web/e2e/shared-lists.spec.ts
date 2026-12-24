/**
 * My filaments and My shapes, the same on the phone and the computer (W-27): two browsers on the server of docs/DEPLOYMENT.md, with a
 * temporary folder. All rolls and shapes are made up. SHOTS=<folder> saves pictures.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import AxeBuilder, { settle } from './axe';
import { openCard } from './open';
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
const filaments = () => (existsSync(join(folder, 'my-filaments.json')) ? (JSON.parse(readFileSync(join(folder, 'my-filaments.json'), 'utf8')) as { filaments: { colour: string; rolls: number }[] }).filaments.map((r) => `${r.colour} ${r.rolls}`).sort() : []);
const shapes = () => (existsSync(join(folder, 'my-shapes.json')) ? (JSON.parse(readFileSync(join(folder, 'my-shapes.json'), 'utf8')) as { shapes: { name: string }[] }).shapes.map((s) => s.name).sort() : []);
const wide = (page: Page) => page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
const oneLine = async (page: Page, kind: string) => expect((await id(page, `shared-${kind}`).boundingBox())!.height).toBeLessThan(32);
const away = (page: Page, yes: boolean) => (yes ? page.route('**/__charm_designs/**', (r) => r.abort()) : page.unroute('**/__charm_designs/**'));
/** As when one comes back to the app. */
const look = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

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
/** The computer with a cookie, and the filaments of its stamp open. */
async function pcList(browser: Browser, l: Look = {}): Promise<Page> {
  const page = await openDevice(browser, false, errors, { size: PC, ...l });
  await page.waitForFunction(() => '__charmStudio' in window);
  const svg = readFileSync('../../fixtures/artwork/goat.svg', 'utf8');
  type W = { __charmStudio: { kernel: { whenIdle(): Promise<void> }; pages: { openImport(o: object): void }; docStore: { project: { nodes: Record<string, { id: string; kind: string }> } }; actions: { setSelection(ids: string[]): void } } };
  await page.evaluate((s) => (window as unknown as W).__charmStudio.pages.openImport({ file: new File([s], 'goat.svg', { type: 'image/svg+xml' }), autoAdd: true }), svg);
  await page.waitForFunction(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).some((n) => n.kind === 'cutter'), undefined, { timeout: 90_000 });
  await page.evaluate(async () => { const cs = (window as unknown as W).__charmStudio; await cs.kernel.whenIdle(); cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === 'stamp').map((n) => n.id)); });
  await openCard(page, 'simple-colour');
  await id(page, 'colour-filament').click();
  await id(page, 'filaments-mine').click();
  return page;
}
const chips = (page: Page) => id(page, 'filament-groups').locator('.filament-colour-name');
async function add(page: Page, line: string) {
  if (!(await id(page, 'mine-text').isVisible())) await id(page, 'mine-tools').locator('summary').click();
  await id(page, 'mine-text').fill(line);
  await id(page, 'mine-add').click();
}

test('two filled lists become one; added, removed and changed on either is on both, also after a time without the computer', async ({ browser }) => {
  expect(said()).toContain('My filaments and My shapes too.');
  const pc = await pcList(browser, { had: had(PLUM, CHARCOAL) });
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Plum 2']);
  await expect(id(pc, 'shared-filaments')).toContainText('On phone and computer');
  const phone = await phoneList(browser, { had: had({ ...PLUM, rolls: 1 }, { productId: 'GFA06', colour: 'Pink', rolls: 1 }) });
  // My filaments is first, with those of the computer.
  await expect(id(phone, 'filaments-mine')).toHaveAttribute('aria-pressed', 'true');
  await expect(chips(phone)).toHaveText(['Charcoal', 'Plum', 'Pink'], { useInnerText: true });
  await expect(id(phone, 'mine-count')).toHaveText('You have 3 colours, 4 rolls.');
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Pink 1', 'Plum 2']);
  await look(pc);
  await expect(id(pc, 'mine-count')).toHaveText('You have 3 colours, 4 rolls.');
  for (const page of [phone, pc]) await id(page, 'shared-filaments').scrollIntoViewIfNeeded();
  await shot(phone, 'A-phone-same'); await shot(pc, 'B-computer-same');

  // "All brands" for one part is not kept for the next one.
  await id(phone, 'filaments-all').tap();
  await id(phone, 'phone-sheet').getByRole('button', { name: 'Back to the list' }).tap();
  await id(phone, 'phone-spool').first().tap();
  await expect(id(phone, 'filaments-mine')).toHaveAttribute('aria-pressed', 'true');

  // Taken off on the phone, added on the computer, while the phone has no connection.
  await away(phone, true);
  await phone.getByRole('button', { name: /Charcoal/ }).tap();
  await id(phone, 'phone-spool').first().tap();
  await id(phone, 'filament-have').uncheck();
  await expect(id(phone, 'shared-filaments')).toContainText('Computer not reached');
  await id(phone, 'shared-filaments').scrollIntoViewIfNeeded();
  await shot(phone, 'C-phone-away');
  await add(pc, 'Bambu PLA Silk+ Pink x3');
  await expect.poll(filaments).toEqual(['Charcoal 1', 'Pink 4', 'Plum 2']);
  await away(phone, false);
  await look(phone);
  await expect(id(phone, 'mine-count')).toHaveText('You have 2 colours, 6 rolls.');
  await expect.poll(filaments).toEqual(['Pink 4', 'Plum 2']);
  await expect(id(phone, 'shared-filaments')).toContainText('On phone and computer');
  await look(pc);
  await expect(id(pc, 'mine-count')).toHaveText('You have 2 colours, 6 rolls.');
  // And stays so after a reload of both.
  for (const page of [pc, phone]) { await page.reload(); await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:my-filaments')!) as object[]).length)).toBe(2); }
  expect(filaments()).toEqual(['Pink 4', 'Plum 2']);
  expect(errors).toEqual([]);
});

test('a damaged file on the computer: a plain message, the list works, and the file is left alone', async ({ browser }) => {
  writeFileSync(join(folder, 'my-filaments.json'), '{"format":"charm-');
  const pc = await pcList(browser, { had: had(PLUM) });
  await expect(id(pc, 'shared-filaments')).toContainText('Damaged on computer');
  await add(pc, 'Bambu PLA Silk+ Pink');
  await expect(id(pc, 'mine-count')).toHaveText('You have 2 colours, 3 rolls.');
  await id(pc, 'shared-filaments').getByRole('button').click();
  await expect(id(pc, 'help-text')).toContainText('my-filaments.json');
  await shot(pc, 'D-computer-damaged');
  expect(readFileSync(join(folder, 'my-filaments.json'), 'utf8')).toBe('{"format":"charm-');
});

for (const dark of [false, true]) test(`it fits with wide letters and can be read, ${dark ? 'dark' : 'light'}`, async ({ browser }) => {
  const pc = await pcList(browser, { dark, had: had(PLUM) });
  await wide(pc);
  await expect(id(pc, 'shared-filaments')).toBeVisible();
  await expect(id(pc, 'mine-count')).toHaveText('You have 1 colour, 2 rolls.');
  await id(pc, 'shared-filaments').scrollIntoViewIfNeeded();
  await oneLine(pc, 'filaments');
  await settle(pc);
  const r = await new AxeBuilder({ page: pc }).include('[data-testid="filament-choice"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  await shot(pc, `E-computer-wide-${dark ? 'dark' : 'light'}`);
  const phone = await phoneList(browser, { dark });
  await expect(id(phone, 'filaments-mine')).toHaveAttribute('aria-pressed', 'true');
  for (const letters of ['normal', 'wide']) {
    if (letters === 'wide') await wide(phone);
    await id(phone, 'shared-filaments').scrollIntoViewIfNeeded();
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
  await pc.getByRole('button', { name: /^See all/ }).click();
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

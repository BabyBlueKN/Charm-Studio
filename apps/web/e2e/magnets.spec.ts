/**
 * Magnets between the parts of a figure in the 3D Splitter (CX-47): chosen for one joint and for all, refused where there is no room, taken
 * back, kept, and in everything that is saved: never as a part, always with what to buy and the warning. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { side } from './side';
import { unzipSync } from 'fflate';
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import { reloadForLibrary, exportAs, toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(240_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/magnets-${name}.png` }); };

let engine: ManifoldToplevel;
test.beforeAll(async () => {
  engine = await Module();
  engine.setup();
});
/** OBJ has y up: z of the figure goes to y. */
function objOf(solid: Manifold): string {
  const m = solid.getMesh(), v: string[] = [], f: string[] = [], p = m.vertProperties;
  for (let i = 0; i < p.length; i += m.numProp) v.push(`v ${p[i]} ${p[i + 2]} ${-p[i + 1]!}`);
  for (let t = 0; t < m.triVerts.length; t += 3) f.push(`f ${m.triVerts[t]! + 1} ${m.triVerts[t + 1]! + 1} ${m.triVerts[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}
/** Volume of a binary STL, mm3. */
function stlVolume(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), p = (t: number, c: number) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true)) as [number, number, number];
  let sum = 0;
  for (let t = 0; t < v.getUint32(80, true); t++) {
    const [a, d, e] = [p(t, 0), p(t, 1), p(t, 2)];
    sum += (a[0] * (d[1] * e[2] - d[2] * e[1]) + a[1] * (d[2] * e[0] - d[0] * e[2]) + a[2] * (d[0] * e[1] - d[1] * e[0])) / 6;
  }
  return sum;
}
async function fits(page: Page) {
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
/** A rounded block, 60 mm high, in three parts: the foot, and the top cut in two. All three meet each other. */
async function threeParts(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await toSplit(page);
  const block = engine.Manifold.cylinder(60, 20, 16, 48, true);
  await page.getByTestId('model-input').setInputFiles({ name: 'block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(objOf(block)) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-height')).toBeVisible();
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  for (const [way, parts] of [['flat', 2], ['side', 3]] as const) {
    if (parts === 3) await page.getByTestId('model-part').first().click();
    await side(page, 'cut', 'model-cut');
    await page.getByTestId(`model-cut-${way}`).click();
    await page.getByTestId('model-cut-go').click();
    await expect(page.getByTestId('model-part')).toHaveCount(parts);
    await expect(page.getByTestId('model-busy')).toHaveCount(0);
  }
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-all-peg').click();
  await expect(page.getByTestId('pegs-found')).toContainText(/^\d loose pegs?, saved/, { timeout: 60_000 });
}
const joint = (page: Page, n: number) => page.getByTestId('peg-joint').nth(n);
/** The pegs and pockets are made for what is chosen now. */
const made = (page: Page) => expect(page.getByTestId('peg-joints')).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 });
const save = async (page: Page): Promise<Record<string, Uint8Array>> => {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), exportAs(page)]);
  return unzipSync(readFileSync(await file.path()));
};
const parts = (files: Record<string, Uint8Array>): string[] => Object.keys(files).filter((n) => !n.startsWith('Pegs')), volume = (files: Record<string, Uint8Array>): number => parts(files).reduce((s, n) => s + stlVolume(files[n]!), 0);

for (const [theme, width, height] of [['light', 1440, 900], ['dark', 1024, 768]] as const) {
  test(`magnets for one joint: sizes with what fits, no room, back, and kept (${theme}, ${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await threeParts(page, theme);
    const plain = await save(page);
    await joint(page, 0).click();
    await side(page, 'join', 'model-pegs');
    await expect(page.getByTestId('join-one-peg')).toHaveAttribute('aria-checked', 'true');
    // The third press since the cut: the joint, its magnets.
    await page.getByTestId('join-one-magnet').click();
    await expect(page.getByTestId('join-one-magnet')).toHaveAttribute('aria-checked', 'true');
    // What it got, the danger, and that it is not tested, all in the panel; the list tells it too.
    await expect(page.getByTestId('magnet-found')).toContainText(/Two magnets in each part.*Worked out, not measured.*Not print-tested yet/, { timeout: 60_000 });
    await expect(page.getByTestId('peg-panel').getByTestId('magnet-safety')).toHaveText(/Not for children: swallowed magnets can kill/);
    await expect(joint(page, 0)).toContainText('Two magnets in each part, 5 × 2 mm · set for this joint');
    // How many there are can be read in full, without opening the list.
    expect(await page.getByTestId('magnet-hold').evaluate((s) => { const c = document.createElement('canvas').getContext('2d')!; c.font = getComputedStyle(s).font; return s.clientWidth - 30 - Math.max(...[...(s as HTMLSelectElement).options].map((o) => c.measureText(o.text).width)); })).toBeGreaterThan(0);
    // Each of the eight sizes says whether it fits here.
    await expect(page.getByTestId('magnet-size')).toHaveCount(8);
    await expect(page.locator('[data-testid=magnet-size][data-fit]')).toHaveCount(8, { timeout: 60_000 });
    await expect(page.locator('[data-testid=magnet-size][data-size="3x1"]')).toHaveText(/3 × 1\s*3.2 bit\s*two fit/);
    await expect(page.getByTestId('magnet-size-bit')).toContainText('Hole: 5.2 mm across, 2.3 mm deep. Clean it only by hand, with a 5.2 mm drill or Forstner bit, and no deeper: the bottom stays flat.');
    await expect(page.getByTestId('magnet-thin')).toHaveCount(0);
    await page.getByTestId('apart').fill('100');
    await page.getByTestId('peg-panel').scrollIntoViewIfNeeded();
    await shot(page, `joint-${theme}`);
    await fits(page);

    // One that has no room: why, the largest that has, and a glued peg instead.
    await page.getByTestId('magnet-size-own').click();
    await page.getByTestId('magnet-size-across').fill('30');
    await page.getByTestId('magnet-size-across').press('Enter');
    await expect(page.getByTestId('magnet-found')).toContainText(/So this joint has a glued peg instead\./, { timeout: 60_000 });
    await expect(joint(page, 0)).toContainText('No room for a 30 × 2 mm magnet: it has a glued peg instead');
    await expect(page.getByTestId('magnet-none')).toBeVisible();
    await page.getByTestId('peg-panel').scrollIntoViewIfNeeded();
    await shot(page, `no-room-${theme}`);
    await fits(page);
    await page.getByTestId('magnet-largest').click();
    await expect(page.getByTestId('magnet-found')).toContainText(/magnets? in each part/, { timeout: 60_000 });
    const line = await joint(page, 0).innerText();

    // Undo and redo go through the choices, and leave the parts alone.
    await page.keyboard.press('Control+z');
    await expect(joint(page, 0)).toContainText('No room for a 30 × 2 mm magnet', { timeout: 60_000 });
    await page.keyboard.press('Control+z');
    await expect(joint(page, 0)).toContainText('Two magnets in each part, 5 × 2 mm', { timeout: 60_000 });
    await page.keyboard.press('Control+z');
    await expect(joint(page, 0)).toContainText(/peg, .* wide(?!.*set for this joint)/, { timeout: 60_000 }); // as it was: nothing chosen
    await expect(page.getByTestId('model-part')).toHaveCount(3);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+y');
    await expect.poll(() => joint(page, 0).innerText(), { timeout: 60_000 }).toBe(line);

    // Saved: the same three parts with pockets, and no magnet among them.
    const files = await save(page);
    expect(parts(files).sort()).toEqual(parts(plain).sort());
    expect(Object.keys(files).join()).not.toMatch(/magnet/i);
    await expect(page.locator('.toasts')).toContainText(/The magnets are not in it.*Not for children/);
    // Found again another day.
    await page.waitForTimeout(500);
    await reloadForLibrary(page);
    await toSplit(page);
    await page.getByTestId('kept-model').click();
    await side(page, 'join', 'model-pegs');
    await expect.poll(() => joint(page, 0).innerText().catch(() => ''), { timeout: 90_000 }).toBe(line);
    expect(volume(await save(page))).toBeCloseTo(volume(files), 0);
    // And back to a glued peg: the parts as they were.
    await joint(page, 0).click();
    await page.getByTestId('join-one-peg').click();
    await expect(joint(page, 0)).toContainText(/peg, .* wide.* · set for this joint$/, { timeout: 60_000 });
    await expect(page.getByTestId('join-one-peg')).toHaveAttribute('aria-checked', 'true');
    expect(volume(await save(page))).toBeCloseTo(volume(plain), 0);
    await side(page, 'save', 'model-magnets');
    await expect(page.getByTestId('magnets-buy')).toHaveCount(0);
  });
}

test('magnets stay in a joint when one of its parts is cut again, and undo gives all of it back', async ({ page }) => {
  await threeParts(page);
  // The two halves of the top, and the magnets between them.
  const row = page.getByTestId('peg-joint').filter({ hasText: 'Part 1 and Part 3' }).or(page.getByTestId('peg-joint').filter({ hasText: 'Part 3 and Part 4' })).first();
  await row.click();
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-one-magnet').click();
  await expect(row).toContainText('5 × 2 mm · set for this joint', { timeout: 60_000 });
  const line = await row.innerText(), files = await save(page);
  await row.click();
  await page.getByTestId('model-part').last().click();
  await side(page, 'cut', 'model-cut');
  await page.getByTestId('model-cut-flat').click();
  await page.getByTestId('model-cut-go').click();
  await expect(page.getByTestId('model-part')).toHaveCount(4);
  await made(page);
  // Every piece that still meets the other half has its magnets, or says why not; none went back to a glued peg unsaid.
  await side(page, 'join', 'model-pegs');
  const now = await page.getByTestId('peg-joint').allInnerTexts(), kept = now.filter((t) => /set for this joint/.test(t));
  expect(kept.length, now.join('\n')).toBeGreaterThan(0);
  expect(kept.every((t) => /in each part, 5 × 2 mm|No room for a 5 × 2 mm magnet/.test(t)), kept.join('\n')).toBe(true);
  await side(page, 'save', 'model-magnets');
  await expect(page.getByTestId('magnets-buy')).toContainText('round magnets of 5 × 2 mm');
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('model-part')).toHaveCount(3);
  await expect(row).toHaveText(line.replace(/\n/g, ''), { timeout: 60_000 });
  expect(volume(await save(page))).toBeCloseTo(volume(files), 1);
});

test('a hollow part whose wall is too thin round a magnet says so in one line, until the wall is thicker', async ({ page }) => {
  await threeParts(page);
  await joint(page, 0).click();
  await side(page, 'join', 'model-pegs');
  await page.getByTestId('join-one-magnet').click();
  await expect(page.getByTestId('magnet-found')).toContainText(/magnets? in each part/, { timeout: 60_000 });
  await expect(page.getByTestId('magnet-thin')).toHaveCount(0);
  const wall = async (mm: string) => {
    for (const part of await page.getByTestId('model-part').all()) {
      await part.click();
      await side(page, 'cut', 'model-hollow');
      await page.getByTestId('hollow-on').check();
      await page.getByTestId('hollow-wall').fill(mm);
      await page.getByTestId('hollow-wall').press('Enter');
    }
    await made(page);
    await side(page, 'join', 'model-pegs');
  };
  await wall('0.8');
  await expect(joint(page, 0)).toContainText('5 × 2 mm. The wall round it is thin · set for this joint', { timeout: 60_000 });
  await expect(page.getByTestId('magnet-thin')).toHaveText(/Only [01]\.\d mm of wall is left at one place round the magnet in .+; it needs 1\.2 mm to print well\. Try a thicker wall under Hollow\./);
  await page.getByTestId('magnet-thin').scrollIntoViewIfNeeded();
  await shot(page, 'thin-wall');
  await fits(page);
  await wall('2');
  await expect(joint(page, 0)).toContainText('5 × 2 mm · set for this joint', { timeout: 60_000 });
  await expect(page.getByTestId('magnet-thin')).toHaveCount(0);
});

test('magnets in all joints at once: what to buy, the danger, the test piece, and a warning where glue holds all the same', async ({ page }) => {
  await threeParts(page);
  await side(page, 'join', 'model-pegs');
  // One of the kinds, in the same row as the others; its sizes come under it.
  await expect(page.getByTestId('join-all').getByRole('radio')).toHaveText(['Slides in', 'Peg', 'Round pin', 'Magnet', 'None']);
  await page.getByTestId('join-all-magnet').click();
  await expect(page.getByTestId('magnets-said')).toContainText(/Magnets in \d joints?: 5 × 2 mm\./, { timeout: 60_000 });
  await expect(page.getByTestId('join-all-magnet')).toHaveAttribute('aria-checked', 'true');
  // Print unmounts the splitter: what was open under Join is closed when it returns.
  const openMagnets = async () => {
    const summary = page.getByTestId('magnets-more');
    if (!(await summary.evaluate((el) => el.closest('details')!.open))) await summary.click();
  };
  await page.locator('[data-testid=magnets-size][data-size="4x2"]').click();
  await expect(page.getByTestId('magnets-said')).toContainText(/Magnets in \d joints?: 4 × 2 mm\./, { timeout: 60_000 });
  await page.getByTestId('magnets-panel').evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await shot(page, 'all-panel');
  await fits(page);
  await side(page, 'save', 'model-magnets');
  await expect(page.getByTestId('magnets-buy')).toContainText(/\d+ round magnets of 4 × 2 mm \(4 mm across, 2 mm thick\)/, { timeout: 60_000 });
  await expect(page.getByTestId('magnets-warning')).toContainText(/dangerous if swallowed.*can kill.*medical help at once/);
  await side(page, 'join', 'model-pegs');
  await expect(page.getByTestId('pegs-found')).toContainText(/^Magnets in \d joints?\.$|Magnets in \d joints?\./);
  await page.getByTestId('apart').fill('100');
  await side(page, 'save', 'model-magnets');
  await page.getByTestId('magnets-buy').scrollIntoViewIfNeeded();
  await shot(page, 'all');
  await fits(page);
  // No room more than asked for: the pockets follow the room round a magnet.
  const before = volume(await save(page));
  await side(page, 'join', 'model-pegs');
  await openMagnets();
  await page.getByTestId('magnets-room').fill('0.3');
  await page.getByTestId('magnets-room').press('Enter');
  await side(page, 'save', 'model-magnets');
  await expect(page.getByTestId('magnets-buy')).toBeVisible({ timeout: 60_000 });
  expect(volume(await save(page))).toBeLessThan(before);
  await side(page, 'join', 'model-pegs');
  await openMagnets();
  const [piece] = await Promise.all([page.waitForEvent('download'), page.getByTestId('magnets-test').click()]);
  expect(piece.suggestedFilename()).toBe('Magnet test piece 4 x 2 mm.stl');
  expect(stlVolume(readFileSync(await piece.path()))).toBeGreaterThan(1000);

  // Glued pegs in the other two joints: the two parts with magnets will not come apart, and the way there is one click.
  await expect(page.getByTestId('magnet-glued')).toHaveCount(0);
  for (const n of [1, 2]) {
    await made(page);
    await joint(page, n).click();
    await side(page, 'join', 'model-pegs');
    await page.getByTestId('join-one-peg').click();
    await expect(joint(page, n)).toContainText(/peg, .* wide/, { timeout: 60_000 });
    await joint(page, n).click();
  }
  await side(page, 'join', 'model-pegs');
  await expect(page.getByTestId('magnet-glued').first()).toContainText(/will not come apart: .* is glued between them\./, { timeout: 60_000 });
  await page.getByTestId('magnet-glued').first().scrollIntoViewIfNeeded();
  await shot(page, 'glued');
  await fits(page);
  await page.getByTestId('magnet-glued-go').first().click();
  await expect(page.getByTestId('peg-panel')).toBeVisible();
  // All back to glued pegs, in one step that Undo takes back.
  await page.getByTestId('join-all-peg').click();
  await side(page, 'save', 'model-magnets');
  await expect(page.getByTestId('magnets-buy')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('magnets-buy')).toBeVisible({ timeout: 60_000 });
});

test('magnets on the assembly sheet, in the check before printing, and for an assistant', async ({ page, context }, info) => {
  // The companion, played by this test.
  let asking: ((job: object) => void) | null = null, answered: ((a: { ok: boolean; text: string }) => void) | null = null, n = 0;
  await page.route('**/__charm_status', (r) => r.fulfill({ json: { mcp: true } }));
  await page.route('**/__charm_splitter', async (r) => {
    const body = r.request().postDataJSON() as { wait?: true; answer: { ok: boolean; text: string } };
    if (!body.wait) { answered!(body.answer); return r.fulfill({ json: {} }); }
    const job = await new Promise<object>((ok) => { asking = ok; });
    await r.fulfill({ json: job }).catch(() => undefined);
  });
  const step = async (args: object): Promise<{ ok: boolean; text: string }> => {
    await expect.poll(() => !!asking).toBe(true);
    const said = new Promise<{ ok: boolean; text: string }>((ok) => { answered = ok; }), go = asking!;
    asking = null;
    go({ id: `${++n}`, name: 'splitter_step', args });
    return said;
  };
  await page.addInitScript(() => localStorage.setItem('charm.mcp.pairing', 'p'.repeat(40)));
  await threeParts(page);
  await side(page, 'cut', 'model-assistant');
  await page.getByTestId('link-on').click();
  await expect(page.getByTestId('link-state')).toContainText('Connected');
  expect(await step({ step: 'join', connector: 'plug' })).toMatchObject({ ok: false, text: expect.stringContaining('peg, dowel, pin, taper, filament, magnet, none or auto') });
  expect(await step({ step: 'join', part: '0.1', to: '7', connector: 'magnet' })).toMatchObject({ ok: false, text: expect.stringContaining('There is no such part') });
  expect(await step({ step: 'join', connector: 'magnet', acrossMm: 99 })).toMatchObject({ ok: false, text: expect.stringContaining('acrossMm must be from 2 to 30') });
  type State = { stepsToUndo: number; pegs: { magnets?: { joints: { between: string[]; got: string }[]; buy: { count: number }[]; warning: string } } };
  const all = JSON.parse((await step({ step: 'join', connector: 'magnet', acrossMm: 6, thickMm: 2 })).text) as State;
  expect(all.pegs.magnets!.joints.length).toBeGreaterThan(0);
  expect(all.pegs.magnets!.warning).toContain('can kill');
  const [a, b] = all.pegs.magnets!.joints[0]!.between, none = JSON.parse((await step({ step: 'join', part: a, to: b, connector: 'none' })).text) as State;
  expect(none.pegs.magnets?.joints.length ?? 0).toBe(all.pegs.magnets!.joints.length - 1);
  expect((JSON.parse((await step({ step: 'undo' })).text) as State).pegs.magnets!.joints).toHaveLength(all.pegs.magnets!.joints.length);
  await expect(page.getByTestId('link-done')).toContainText('Chose magnets for all joints');
  await page.getByTestId('link-on').click();

  // The check knows the pockets, and finds nothing wrong with these.
  await side(page, 'save', 'model-before-print');
  await page.getByTestId('before-print-go').click();
  await expect(page.getByTestId('before-print-verdict')).toHaveText('Nothing found in 3 parts', { timeout: 60_000 });
  await expect(page.getByTestId('before-print-none')).toContainText('pockets for magnets');

  await side(page, 'save');
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByTestId('save-sheet').click()]), path = info.outputPath('sheet.html');
  await file.saveAs(path);
  const sheet = await context.newPage(), asked: string[] = [], url = pathToFileURL(path).href;
  sheet.on('request', (r) => { if (r.url() !== url && !r.url().startsWith('data:')) asked.push(r.url()); });
  await sheet.setViewportSize({ width: 390, height: 844 });
  await sheet.goto(url);
  await expect(sheet.locator('[data-warning]')).toHaveCount(1);
  await expect(sheet.locator('[data-warning]')).toContainText('can kill');
  await expect(sheet.locator('[data-magnet]')).toContainText(`How many: ${all.pegs.magnets!.buy[0]!.count}`);
  await expect(sheet.locator('[data-magnets]')).toHaveCount(all.pegs.magnets!.joints.length);
  expect((await sheet.locator('[data-step]').allInnerTexts()).join(' ')).toMatch(/magnets? in each part, 6 × 2 mm/);
  // Which way round each magnet goes: a red pen mark is plain to see on every face that is said to show one, also on those that look down.
  const red = await sheet.evaluate(() => Promise.all([...document.querySelectorAll('[data-magnets] figure')].map(async (f) => {
    const i = f.querySelector('img')!;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }).getContext('2d')!;
    c.drawImage(i, 0, 0);
    const { data } = c.getImageData(0, 0, i.naturalWidth, i.naturalHeight);
    let n = 0;
    for (let k = 0; k < data.length; k += 4) if (data[k]! > 160 && data[k]! > 2 * data[k + 1]! && data[k]! > 2 * data[k + 2]!) n++;
    return { says: f.querySelector('figcaption')!.textContent!, n };
  })));
  expect(red).toHaveLength(2 * all.pegs.magnets!.joints.length);
  for (const { says, n } of red) if (/seen/.test(says)) expect(n, says).toBeGreaterThan(20); else expect(n, says).toBeLessThan(20);
  expect(await sheet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  if (process.env.SHOTS) for (const width of [390, 1024, 1440]) {
    await sheet.setViewportSize({ width, height: 844 });
    await sheet.screenshot({ path: `${process.env.SHOTS}/magnets-sheet-${width}.png`, fullPage: true });
  }
  await sheet.setViewportSize({ width: 390, height: 844 });
  expect((await new AxeBuilder({ page: sheet }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await sheet.emulateMedia({ media: 'print' });
  await sheet.setViewportSize({ width: 703, height: 1000 });
  expect(Math.max(...await sheet.locator('[data-step], [data-part], [data-magnets], [data-warning]').evaluateAll((e) => e.map((x) => x.getBoundingClientRect().height)))).toBeLessThan(940);
  expect(asked).toEqual([]);
  await sheet.close();
});

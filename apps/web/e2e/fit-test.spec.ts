/**
 * "Test how tight it fits" (W-70b): the piece as a file, tapping what fits, and the gap offered for connectors, never put in by itself. What
 * was asked is measured on the saved parts. SHOTS=<folder> saves pictures.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from './axe';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { side } from './side';
import { openToy } from './toy';
import { toSplit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 720 } });
test.setTimeout(400_000);
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'console errors').toEqual([]); });
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const KEPT = 'charm-studio:fit-tests';
const kept = (page: Page, key = KEPT) => page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '{"tests":[]}') as { tests: { printerId: string; nozzleMm: number; productId: string; gaps: object }[] }).tests, key);
const testOf = (gaps: object, productId = 'GFA10', printerId = 'N2S') => JSON.stringify({ format: 'charm-studio-fit-tests', version: 1, tests: [{ printerId, nozzleMm: 0.4, productId, gaps, at: 1 }], removed: [] });
const start = (page: Page, items: Record<string, string>) => page.addInitScript((o) => { if (!sessionStorage.getItem('begun')) { sessionStorage.setItem('begun', '1'); for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); } }, items);
const BLOCK = `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 30 : 0} ${i & 4 ? 50 : 0} ${i & 2 ? 0 : 20} ${i & 4 ? '1 0.5 0' : '0 0.5 1'}`).join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
const quiet = (page: Page) => expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false');
/** A block cut in two, with the panel of its joint open. */
async function two(page: Page) {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'Block.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(BLOCK) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible();
  await expect(id(page, 'model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
  await side(page, 'join', 'model-pegs');
  await id(page, 'join-all-pin').click();
  await quiet(page);
  await id(page, 'peg-joint').click();
}

/** The outlines of a file at a height: from x to x and from y to y. */
function outlines(b: Uint8Array, z: number): [number, number, number, number][] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), up = new Map<string, string>(), box = new Map<string, [number, number, number, number]>();
  const top = (k: string): string => { let r = k; while (up.get(r) !== r) r = up.get(r)!; return r; }, add = (q: number[]): string => { const k = q.map((n) => n.toFixed(3)).join(); if (!up.has(k)) { up.set(k, k); box.set(k, [q[0]!, q[0]!, q[1]!, q[1]!]); } return k; };
  for (let t = 0; t < v.getUint32(80, true); t++) {
    const p = [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true))), ends: string[] = [];
    for (let c = 0; c < 3; c++) { const a = p[c]!, d = p[(c + 1) % 3]!; if ((a[2]! - z) * (d[2]! - z) < 0) { const s = (z - a[2]!) / (d[2]! - a[2]!); ends.push(add([a[0]! + s * (d[0]! - a[0]!), a[1]! + s * (d[1]! - a[1]!)])); } }
    if (ends.length === 2) up.set(top(ends[0]!), top(ends[1]!));
  }
  const out = new Map<string, [number, number, number, number]>();
  for (const [k, q] of box) { const r = top(k), o = out.get(r); out.set(r, o ? [Math.min(o[0], q[0]), Math.max(o[1], q[1]), Math.min(o[2], q[2]), Math.max(o[3], q[3])] : q); }
  return [...out.values()].filter((q) => q[1] - q[0] < 29 && q[1] - q[0] > 0.5);
}
const heights = (b: Uint8Array): [number, number] => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength), z = Array.from({ length: 3 * v.getUint32(80, true) }, (_, i) => v.getFloat32(84 + 50 * Math.floor(i / 3) + 12 + 12 * (i % 3) + 8, true)); return z.reduce(([a, c], n) => [Math.min(a, n), Math.max(c, n)], [Infinity, -Infinity]); };
/** Half of what the hole is wider than what goes in, `deep` mm behind the cut face, on the saved parts. */
async function room(page: Page, deep: number): Promise<number[]> {
  const [file] = await Promise.all([page.waitForEvent('download'), id(page, 'save-parts').click()]);
  const parts = Object.values(unzipSync(readFileSync(await file.path()))).map((b) => ({ b, z: heights(b) })).sort((p, q) => (q.z[1] - q.z[0]) - (p.z[1] - p.z[0])), [plug, hole] = [parts[0]!, parts[1]!];
  expect(parts).toHaveLength(2);
  expect(hole.z[1] - hole.z[0]).toBeCloseTo(25, 3);
  const long = plug.z[1] - plug.z[0] - 25, sticks = [plug.z[1] - long + deep, plug.z[0] + long - deep].map((z) => outlines(plug.b, z)).find((l) => l.length)!, holes = [hole.z[0] + deep, hole.z[1] - deep].map((z) => outlines(hole.b, z)).find((l) => l.length)!;
  const wide = (l: typeof holes) => l.map((q) => [q[1] - q[0], q[3] - q[2]] as const).sort((a, b) => a[0] - b[0])[0]!, [a, b] = [wide(sticks), wide(holes)];
  return [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2];
}

test('one piece to print, a tap keeps what fits, and it is offered and never put in by itself', async ({ page }) => {
  await two(page);
  await expect(id(page, 'gap-test')).toHaveCount(0);
  await id(page, 'fit-open').click();
  const box = id(page, 'fit-test');
  await expect(box).toBeVisible();
  await id(page, 'fit-printer').selectOption('N2S');
  await id(page, 'fit-filament').selectOption({ label: 'Bambu PLA Tough+' });
  const [file] = await Promise.all([page.waitForEvent('download'), id(page, 'fit-save').click()]);
  expect(file.suggestedFilename()).toBe('Fit test PLA Tough+ 0.4 mm.3mf');
  const inside = unzipSync(readFileSync(await file.path())), words = Object.entries(inside).filter(([n]) => /\.(config|model)$/.test(n)).map(([, b]) => new TextDecoder().decode(b)).join('\n');
  for (const name of ['Holes', 'Peg', 'Round pin', 'Taper']) expect(words).toContain(`"${name}"`);
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 20_000 });
  await id(page, 'fit-pin-0.20').click();
  await expect(id(page, 'fit-pin-0.20')).toHaveAttribute('aria-pressed', 'true');
  await id(page, 'fit-pin-mm').fill('0.18');
  await id(page, 'fit-pin-mm').press('Enter');
  // No hole has that number: the nearest is marked lightly, and none is chosen.
  await expect(id(page, 'fit-pin-0.20')).toHaveClass('near');
  await expect(id(page, 'fit-pin-0.20')).toHaveAttribute('aria-pressed', 'false');
  await expect(id(page, 'fit-pin')).toContainText('your number');
  await id(page, 'fit-taper-0.25').click();
  await id(page, 'fit-peg-0.10').click();
  await id(page, 'fit-peg-0.10').click();
  expect(await kept(page)).toEqual([{ printerId: 'N2S', nozzleMm: 0.4, productId: 'GFA10', gaps: { pin: 0.18, taper: 0.25 }, at: expect.any(Number) }]);
  await expect(id(page, 'fit-kept')).toContainText('PLA Tough+ on A1, 0.4 mm nozzle');
  await shot(page, 'dialog');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);

  // Offered, with what it is for; nothing changed.
  const gap = () => id(page, 'joint-pin-gapMm').inputValue().then(Number);
  await expect(id(page, 'gap-test')).toHaveText('Your test: 0.18 mm');
  await expect(id(page, 'gap-usual')).toHaveAttribute('aria-pressed', 'true');
  await expect(id(page, 'gap-which')).toContainText('PLA Tough+ on A1');
  expect(await gap()).toBe(0.15);
  for (const r of await room(page, 1.5)) expect(r).toBeCloseTo(0.15, 2);
  await id(page, 'gap-test').click();
  await quiet(page);
  await expect(id(page, 'gap-test')).toHaveAttribute('aria-pressed', 'true');
  expect(await gap()).toBe(0.18);
  await shot(page, 'offered');
  // The parts have it: round pins, to the tenth of a hundredth or so that their flat sides allow.
  for (const r of await room(page, 1.5)) expect(r).toBeCloseTo(0.18, 2);
  await id(page, 'gap-usual').click();
  await quiet(page);
  expect(await gap()).toBe(0.15);

  // A taper has its own.
  await id(page, 'join-one-taper').click();
  await quiet(page);
  await expect(id(page, 'gap-test')).toHaveText('Your test: 0.25 mm');
  for (const r of await room(page, 1.5)) expect(r).toBeCloseTo(0.15 / Math.cos((8 * Math.PI) / 180), 1);
  await id(page, 'gap-test').click();
  await quiet(page);
  for (const r of await room(page, 1.5)) { expect(r).toBeGreaterThan(0.24); expect(r).toBeLessThan(0.27); }

  // Another printer has no test: the usual one, and one line about the other.
  await page.evaluate(() => localStorage.setItem('charm-studio:splitter-printer', 'N6'));
  await expect(id(page, 'model-kept')).toBeVisible();
  await page.reload();
  await id(page, 'kept-model').click();
  await side(page, 'join', 'model-pegs');
  await quiet(page);
  await id(page, 'peg-joint').click();
  await expect(id(page, 'gap-which')).toContainText('There is a test for PLA Tough+ on A1');
  await expect(id(page, 'gap-test')).toHaveCount(0);
  // The design keeps what it was given.
  await expect.poll(() => id(page, 'joint-taper-gapMm').inputValue().then(Number)).toBe(0.25);
});

test('two prints that came out too tight offer a wider gap, one press takes it and one goes back', async ({ page }) => {
  // How the connector lies is not what this is about, so both are known.
  const one = (n: number) => ({ about: 'connector-fit', of: `p-x${n}`, when: 1000 + n, app: '1.0.0', from: 'print', situation: { case: `p-x${n}`, printer: 'bambu-lab-a1', material: 'bambu-pla-tough', nozzle: 0.4, connector: 'pin', gapMm: 0.15, lying: n % 2 ? 'yes' : 'no' }, usual: 'fits', proposed: 'fits', kept: 'too-tight' });
  await start(page, { 'charm-studio:splitter-printer': 'N2S', [KEPT]: testOf({ taper: 0.25 }), 'charm-studio:learning': JSON.stringify({ version: 2, on: true, shared: false, forgotten: {}, decisions: [1, 2, 3, 4].map(one) }) });
  await two(page);
  const gap = () => id(page, 'joint-pin-gapMm').inputValue().then(Number);
  // In which filament it is printed has to be known first.
  const mine = id(page, 'fit-mine');
  if (await mine.count()) { await expect(id(page, 'gap-prints')).toHaveCount(0); await mine.click(); }
  await expect(id(page, 'gap-prints')).toContainText('Too tight in 2 of your prints');
  expect(await gap()).toBe(0.15);
  await id(page, 'gap-prints-set').click();
  await quiet(page);
  await expect.poll(gap).toBe(0.2);
  await expect(id(page, 'gap-prints')).toContainText('from 2 of your prints');
  await id(page, 'gap-prints-set').click();
  await quiet(page);
  await expect.poll(gap).toBe(0.15);
});

test('the second piece, for joints that lie on their side, is saved and kept beside the first', async ({ page }) => {
  await two(page);
  await id(page, 'fit-open').click();
  await id(page, 'fit-printer').selectOption('N2S');
  await id(page, 'fit-filament').selectOption({ label: 'Bambu PLA Tough+' });
  await id(page, 'fit-peg-0.10').click();
  await id(page, 'fit-lying').selectOption('side');
  // A taper does not lie on its side, and what the first piece gave is not shown as given by this one.
  await expect(id(page, 'fit-taper')).toHaveCount(0);
  await expect(id(page, 'fit-peg-0.10')).toHaveAttribute('aria-pressed', 'false');
  const [file] = await Promise.all([page.waitForEvent('download'), id(page, 'fit-save').click()]);
  expect(file.suggestedFilename()).toBe('Fit test lying PLA Tough+ 0.4 mm.3mf');
  if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/lying.3mf`);
  await id(page, 'fit-peg-0.20').click();
  await id(page, 'fit-pin-0.15').click();
  expect(await kept(page)).toEqual([{ printerId: 'N2S', nozzleMm: 0.4, productId: 'GFA10', gaps: { peg: 0.1 }, at: expect.any(Number) }]);
  expect(await kept(page, KEPT + '-side')).toMatchObject([{ gaps: { lying: { peg: 0.2, pin: 0.15 } } }]);
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 20_000 });
  await shot(page, 'lying');
  await id(page, 'fit-lying').selectOption('standing');
  await expect(id(page, 'fit-peg-0.10')).toHaveAttribute('aria-pressed', 'true');
});

for (const [patch, name] of (['Right arm', 'Tail'] as const).entries()) {
  test(`a plan takes the gaps of the test for all its connectors, and gives them back (${name})`, async ({ page }) => {
    await start(page, { [KEPT]: testOf({ peg: 0.18, pin: 0.2, taper: 0.25 }), 'charm-studio:splitter-printer': 'N2S' });
    await openToy(page);
    await side(page, 'cut', 'model-auto');
    await id(page, 'auto-plan').click();
    await expect(id(page, 'plan-list')).toBeVisible({ timeout: 90_000 });
    const gaps = id(page, 'plan-gaps');
    // In which filament is not known yet: nothing is offered before it is said.
    await expect(gaps.getByTestId('gap-test')).toHaveCount(0);
    await gaps.getByTestId('fit-mine').click();
    await expect(gaps.getByTestId('gap-usual')).toHaveAttribute('aria-pressed', 'true');
    await gaps.getByTestId('gap-test').click();
    await expect(gaps.getByTestId('gap-test')).toHaveAttribute('aria-pressed', 'true');
    // Each plan combines one of the first two patches with one limb.
    const boxes = id(page, 'plan-item').getByRole('checkbox');
    for (let i = 0; i < 6; i++) await boxes.nth(i).setChecked(i === patch);
    await page.getByRole('checkbox', { name: `Cut off ${name}` }).check();
    await expect(gaps.getByTestId('gap-test')).toHaveText('Your test');
    await page.getByRole('button', { name: `Connector for ${name}: Peg` }).click();
    await expect.poll(() => id(page, 'plan-peg-gapMm').inputValue().then(Number)).toBe(0.18);
    if (name === 'Tail') {
      await id(page, 'plan-kind-pin').click();
      await expect.poll(() => id(page, 'plan-pin-gapMm').inputValue().then(Number)).toBe(0.2);
      await shot(page, 'plan');
    }
    await id(page, 'plan-cut').click();
    await expect(id(page, 'plan-list')).toHaveCount(0, { timeout: 200_000 });
    await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 200_000 });
    const made = () => page.evaluate(async () => {
      const { useModel } = await import(/* @vite-ignore */ `${location.origin}/src/split/model.ts`) as { useModel: { getState(): { joined: { joints: { why: string | null; made?: { ask: { kind: string; gapMm?: number; shape?: { gapMm: number } } } }[] } | null; now: { cuts: { connector?: { kind: string; gapMm: number } }[] } } } }, s = useModel.getState();
      return { ready: !!s.joined, joints: (s.joined?.joints ?? []).filter((j) => j.made && j.why !== 'seated').map((j) => `${j.made!.ask.kind} ${j.made!.ask.gapMm ?? j.made!.ask.shape?.gapMm ?? ''}`.trim()), seats: s.now.cuts.flatMap((c) => (c.connector && c.connector.kind !== 'none' ? [c.connector.gapMm] : [])) };
    });
    await expect.poll(async () => (await made()).ready, { timeout: 60_000 }).toBe(true);
    const m = await made();
    expect([...new Set(m.joints)].filter((j) => j !== 'none')).toEqual([name === 'Tail' ? 'pin 0.2' : 'peg 0.18']);
    expect(m.seats.length).toBeGreaterThan(0);
    expect(new Set(m.seats)).toEqual(new Set([0.25]));
  });
}

test('on the Print page: the test, and a word about pins that stand up in a filament that is weak across its layers', async ({ page }) => {
  await start(page, { [KEPT]: testOf({ pin: 0.18 }), 'charm-studio:splitter-printer': 'N2S' });
  await two(page);
  await id(page, 'tab-print').click();
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  const note = id(page, 'print-filament-note'), rows = id(page, 'print-filament');
  for (let k = 0; k < (await rows.count()); k++) {
    await rows.nth(k).click();
    await id(page, 'choice-search').fill('matte dark blue');
    await id(page, 'filament-groups').getByRole('button', { name: 'Bambu PLA Matte Dark Blue' }).first().click();
    if (await id(page, 'choice-search').count()) await rows.nth(k).click();
  }
  // On a flat side the pin lies, and holds; as the part stood it stands up.
  await expect(note).toHaveText([/^PLA Matte: weak across the layers(?!, its pegs)/], { timeout: 60_000 });
  await id(page, 'print-flat').uncheck();
  await expect(note).toHaveText([/^PLA Matte: weak across the layers, its pegs that stand up can snap/], { timeout: 60_000 });
  await id(page, 'print-fit').scrollIntoViewIfNeeded();
  await shot(page, 'print');
  await id(page, 'print-fit').click();
  // The filament of the design is the one that is tested.
  await expect(id(page, 'fit-filament').locator('option:checked')).toHaveText('Bambu PLA Matte');
  await expect(id(page, 'fit-save')).toBeEnabled();
  // The test there is, is for another filament: not offered, and the gap is the usual one.
  await page.keyboard.press('Escape');
  await id(page, 'tab-editor').click();
  await expect(id(page, 'gap-which')).toContainText('There is a test for PLA Tough+ on A1');
  await expect(id(page, 'gap-test')).toHaveCount(0);
  await expect(id(page, 'fit-mine')).toHaveCount(0);
  expect(Number(await id(page, 'joint-pin-gapMm').inputValue())).toBe(0.15);
});

for (const [name, look] of Object.entries({ light: { width: 1024, height: 640 }, dark: { width: 1440, height: 800 }, phone: { width: 375, height: 760 } })) {
  test(`it can be read and used with the keyboard, in wide letters (${name})`, async ({ page }) => {
    await start(page, { [KEPT]: testOf({ peg: 0.18 }, 'GFA00'), 'charm-studio:splitter-printer': 'N2S', 'charm-studio:computer-layout': 'yes', 'charm-studio:workspace': JSON.stringify({ theme: name === 'dark' ? 'dark' : 'light' }) });
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '* { font-family: Verdana !important; }'; document.head.append(s); }));
    await two(page);
    // 125 %: the same window with fewer pixels to it.
    const at125 = { width: Math.round(look.width / (name === 'phone' ? 1 : 1.25)), height: Math.round(look.height / (name === 'phone' ? 1 : 1.25)) };
    const open = id(page, 'fit-open');
    await open.focus();
    await page.keyboard.press('Enter');
    const box = id(page, 'fit-test');
    await expect(id(page, 'fit-save')).toBeEnabled();
    // Keys stay inside, and a hole is chosen by them.
    await id(page, 'fit-taper-0.30').focus();
    await page.keyboard.press('Space');
    await expect(id(page, 'fit-taper-0.30')).toHaveAttribute('aria-pressed', 'true');
    for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); expect(await box.evaluate((e) => e.contains(document.activeElement))).toBe(true); }
    for (const size of [look, at125]) {
      await page.setViewportSize(size);
      const off = await box.evaluate((e) => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll<HTMLElement>('button, select, input, h2, h3, p, span, small')].filter((x) => x.getClientRects().length && !x.matches('.help-text, .help-text *, .visually-hidden, .sr-only') && (x.getBoundingClientRect().right > r.right + 1 || (x.matches('button, h2, h3') && x.scrollWidth > x.clientWidth + 1))).map((x) => `${x.tagName} ${x.textContent}`); });
      expect(off, `${size.width}`).toEqual([]);
      expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      await shot(page, `look-${name}-${size.width}`);
    }
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(open).toBeFocused();
  });
}

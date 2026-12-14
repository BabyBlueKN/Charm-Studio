/**
 * Owner reference benchmarks (fixtures/artwork/BENCHMARKS.md): baby goat and teddy jumpsuit through the
 * offline conversion and the experimental relief editor (?relief). Colours are matched to reference
 * colours by distance, not exact hex values, so decoder differences between browsers do not matter.
 * Nothing here is benchmark-specific in the application code: the test drives generic controls.
 */
import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fixture = (n: string) => n === 'benchmark-baby-goat.webp' && process.env.OWNER_GOAT_PNG
  ? process.env.OWNER_GOAT_PNG : fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
type E = { id: string; locked?: boolean; glyphId?: string; excluded?: boolean; text?: { runId: string; originMm: [number, number]; spec: { content: string; letterSpacingMm?: number } }; treatmentId: string; holes: { segments: { start: [number, number] }[] }[]; source?: { colour?: string; origin?: string; label?: string }; outer: { segments: { start: [number, number] }[] } };
type Relief = { entities: E[]; treatments: { id: string; mode: string; transfer?: { colour: string } }[] };
/** Fondant fill colour of a feature's transfer treatment, if it has one. */
const fillOf = (r: Relief, e: E) => r.treatments.find((t) => t.id === e.treatmentId)?.transfer?.colour.toLowerCase();
const isHollow = (r: Relief, e: E) => r.treatments.find((t) => t.id === e.treatmentId)?.mode === 'hollow';
const relief = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { relief?: Relief } } } }).__charmStudio.docStore.project.relief!);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));
const net = (e: E) => area(e) - e.holes.reduce((t, h) => t + area({ ...e, outer: h }), 0);
const area = (e: E) => { const p = e.outer.segments.map((s) => s.start); let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j]![0] - p[i]![0]) * (p[j]![1] + p[i]![1]); return Math.abs(a / 2); };
const centre = (e: E) => { const p = e.outer.segments.map((s) => s.start); return [p.reduce((t, q) => t + q[0], 0) / p.length, p.reduce((t, q) => t + q[1], 0) / p.length]; };

// Documentation screenshots are read by people: render them at 2×.
if (process.env.BENCH_SHOTS) test.use({ deviceScaleFactor: 2 });

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?relief');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});
test.afterEach(() => expect(errors, 'console errors').toEqual([]));

/** Load, segment, give each palette colour the role of its nearest reference colour, and create the draft. */
async function convert(page: Page, file: string, background: 'alpha' | 'border', refs: [number[], string][]) {
  await page.getByTestId('relief-file').setInputFiles(fixture(file));
  await expect(page.getByLabel(/^Role of #/).first()).toBeVisible({ timeout: 60_000 });
  if (background !== 'border') {
    await page.getByLabel('Background').selectOption(background);
    await page.getByRole('button', { name: 'Segment' }).click();
    await expect(page.getByTestId('relief-panel').getByRole('status')).toHaveCount(0, { timeout: 60_000 });
  }
  const roles = page.getByLabel(/^Role of #/);
  const n = await roles.count();
  for (let i = 0; i < n; i++) {
    const hex = (await roles.nth(i).getAttribute('aria-label'))!.slice('Role of '.length);
    const [c, role] = refs.reduce((best, r) => (dist(rgb(hex), r[0]) < dist(rgb(hex), best[0]) ? r : best));
    await roles.nth(i).selectOption(dist(rgb(hex), c) < 40 ? role : 'skip');
  }
  await page.getByTestId('relief-convert').click();
  await expect.poll(async () => (await relief(page))?.entities.length ?? 0, { timeout: 60_000 }).toBeGreaterThan(0);
  return { panel: page.getByTestId('relief-panel'), palette: n };
}

/** BENCH_SHOTS=<dir>: save the readable draft view for the benchmark documentation. */
async function shot(page: Page, name: string) {
  if (!process.env.BENCH_SHOTS) return;
  await page.getByTestId('relief-panel').getByRole('tree').getByRole('button').first().focus();
  await page.keyboard.press('Escape'); // clear the selection so the picture shows treatments only
  await expect(page.getByTestId('relief-panel')).toContainText('0 selected');
  const panel = page.getByTestId('relief-panel');
  await panel.getByRole('img', { name: 'Relief artwork, readable side' }).screenshot({ path: `${process.env.BENCH_SHOTS}/${name}.png` });
  // The Fondant Transfer Map of the same draft, with its legend.
  await panel.getByRole('radio', { name: 'Fondant' }).check();
  await panel.getByRole('img', { name: /Fondant Transfer Map/ }).screenshot({ path: `${process.env.BENCH_SHOTS}/${name.replace('-draft', '-fondant-map')}.png` });
  await panel.getByRole('radio', { name: 'Treatment' }).check();
}

/** Wait for the kernel pressing check to settle and record its verdict; the engine's limits are not asserted here. */
async function recordPreview(page: Page) {
  const panel = page.getByTestId('relief-panel');
  await expect(panel.getByText('Checking geometry…')).toHaveCount(0, { timeout: 120_000 });
  await expect(panel.locator('.relief-issues, .relief-contacts').or(panel.getByText(/Relief solid valid|Solid for review only/)).first()).toBeVisible({ timeout: 120_000 });
  const issues = await panel.locator('.relief-issues li').allInnerTexts();
  if (issues.some(message => message.includes('Draft conflicts'))) {
    await expect(panel.getByTestId('draft-conflicts')).toHaveAttribute('d', /^M[-.0-9]+ [-.0-9]+a/);
  }
  const verdict = issues.length ? `rejected: ${[...new Set(issues.map((t) => t.replace(/^.*?(?=[A-Z][a-z]+ [a-z])/, '')))].join(' | ')}` : (await panel.getByText(/Relief solid valid|Solid for review only/).first().innerText());
  const marks = panel.getByTestId('draft-conflicts');
  const corners = (await marks.count()) ? ((await marks.getAttribute('d')) ?? '').split('M').length - 1 : 0;
  test.info().annotations.push({ type: 'kernel preview', description: `${verdict}${corners ? ` (${corners} marked corners)` : ''}` });
  // BENCH_DUMP=<dir>: save the draft for offline engine diagnosis (never committed).
  if (process.env.BENCH_DUMP && !(await relief(page)).entities.some(e=>e.locked)) writeFileSync(`${process.env.BENCH_DUMP}/${test.info().title.split(':')[0]!.replace(/ /g, '-')}.json`, JSON.stringify(await relief(page)));
  console.log(`[${test.info().title.split(':')[0]}] kernel preview ${verdict}${corners ? ` (${corners} marked corners)` : ''}`);
  return verdict;
}

/**
 * Clean the outlines of the given features (default: every included feature) through the reviewed
 * proposal: nothing changes until Apply, the summary and the engine check of the proposal are read
 * first, and Apply is one undoable edit. Returns the changed area and the proposal's verdict.
 */
async function cleanOutlines(page: Page, only?: E[]) {
  const panel = page.getByTestId('relief-panel');
  const r = await relief(page);
  await select(page, only ?? r.entities.filter((e) => !e.excluded));
  // Observe the first render synchronously so a fast kernel cannot hide an enabled Apply.
  const initial = await panel.evaluateHandle((root) => {
    const state = { blocked: false };
    const observer = new MutationObserver(() => {
      const review = root.querySelector('[data-testid="clean-proposal"]');
      const apply = review?.querySelector<HTMLButtonElement>('[data-testid="apply-clean"]');
      if (!apply) return;
      state.blocked = apply.disabled && !review?.querySelector('[data-testid="clean-verdict"]');
      observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
    return state;
  });
  await press(page, 'Clean outlines…');
  const review = panel.getByTestId('clean-proposal');
  await expect(review).toBeVisible({ timeout: 60_000 });
  expect(await initial.evaluate((state) => state.blocked)).toBe(true);
  await initial.dispose();
  expect(await relief(page)).toEqual(r); // a proposal only
  const summary = await review.getByTestId('clean-summary').innerText();
  const changed = Number(summary.match(/([\d.]+) mm² changed/)![1]);
  await expect(review.getByTestId('clean-verdict')).toBeVisible({ timeout: 120_000 });
  const verdict = (await review.getByTestId('clean-verdict').innerText()).replace(/^Engine check of the proposal: /, '');
  await review.getByRole('button', { name: 'Apply clean-up' }).click();
  await expect(page.getByText(/Outlines cleaned:/)).toBeVisible({ timeout: 60_000 });
  const q = await relief(page);
  // Only the cleaned features change; excluded ones stay as they were.
  expect(q.entities.filter((e) => e.excluded)).toEqual(r.entities.filter((e) => e.excluded));
  expect(q.entities.length).toBeGreaterThanOrEqual(r.entities.length);
  test.info().annotations.push({ type: 'clean-up proposal', description: `${summary} ${verdict}` });
  return changed;
}

/** Manufacturing warning: select features thinner than the minimum crown everywhere, and exclude them. */
async function excludeTooThin(page: Page) {
  await page.getByTestId('relief-panel').getByRole('button', { name: 'Too thin', exact: true }).click();
  const before = await relief(page);
  const n = Number((await page.getByTestId('relief-panel').getByText(/\d+ selected/).innerText()).match(/(\d+) selected/)![1]);
  if (n) {
    await press(page, 'Exclude');
    await expect.poll(async () => (await relief(page)).entities.filter((e) => e.excluded).length).toBe(before.entities.filter((e) => e.excluded).length + n);
  }
  return n;
}

const pick = (page: Page, id: string) => page.getByTestId('relief-panel').getByRole('tree').locator(`[data-entity="${id}"]`).click();
const press = (page: Page, name: string) => page.getByTestId('relief-panel').getByRole('button', { name, exact: true }).click();
/** Undo relief edits one revision at a time until the draft equals `target` again. */
async function undoTo(page: Page, target: unknown) {
  const goal = JSON.stringify(target);
  for (let i = 0; i < 12 && JSON.stringify(await relief(page)) !== goal; i++) {
    const before = JSON.stringify(await relief(page));
    await page.getByTestId('relief-panel').getByRole('tree').getByRole('button').first().focus();
    await page.keyboard.press('Control+z');
    await expect.poll(async () => JSON.stringify(await relief(page)) !== before).toBe(true);
  }
  expect(JSON.stringify(await relief(page))).toBe(goal);
}

async function reviewChanges(page: Page) {
  const before = await relief(page);
  await press(page, 'Review size and clearance');
  const panel = page.getByTestId('trace-proposal');
  await expect(panel).toBeVisible({timeout:30000});
  await expect(panel.getByTestId('proposed-solid').or(panel.getByRole('alert'))).toBeVisible({timeout:120000});
  expect(await panel.getByRole('alert').allTextContents()).toEqual([]);
  await expect(panel.getByTestId('proposed-solid')).toContainText(before.entities.filter(e => !e.excluded).length + ' features', {timeout:120000});
  await expect(panel.getByTestId('draft-review')).toContainText('Closest gap');
  // Changed facets are grouped into runs with kind, cause and local gap; runs below the review
  // threshold are flagged for a design decision (R23.5 §2.4-2.5).
  await expect(panel.getByTestId('draft-review')).toContainText(/reduced-draft runs? \(\d+ facets?/);
  const decisions = panel.getByTestId('draft-decisions');
  test.info().annotations.push({ type: 'draft runs', description: (await panel.getByTestId('draft-review').getByRole('status').innerText())
    + ((await decisions.count()) ? ' ' + (await decisions.innerText()).split(':')[0] : '') });
  console.log(await panel.getByTestId('proposed-solid').innerText(), (await panel.getByTestId('draft-review').innerText()).slice(0,175));
  expect(await relief(page)).toEqual(before);
  await press(page,'Apply to draft');
  await expect(panel).toHaveCount(0);
  const after = await relief(page);
  expect(after.entities.map(e=>e.id)).toEqual(before.entities.map(e=>e.id));
  expect(after).not.toEqual(before);
  await page.getByTestId('relief-panel').getByRole('tree').getByRole('button').first().focus();
  await page.keyboard.press('Control+z');
  await expect.poll(() => relief(page)).toEqual(before);
  // Composition replays the approved, cleaned master in strict mode.
  await page.getByLabel('Inspect local draft changes').uncheck();
  expect(after).toMatchObject({sizing:{basis:'stamp',longestMm:65,explicit:false}});
}
async function inspectFeature(page: Page, id: string, transfer: boolean) {
  const panel = page.getByTestId('relief-panel');
  const before = await relief(page);
  await pick(page, id);
  await press(page, 'Check feature alone');
  await expect(panel).toContainText('Individual feature valid', { timeout: 30000 });
  await expect(panel.locator('.relief-contacts tbody tr')).toHaveCount(1);
  if (transfer) await expect(panel).toContainText('Capacity');
  await press(page, 'Check whole design');
  await expect(panel).not.toContainText('Individual feature valid');
  expect(await relief(page)).toEqual(before);
}

const select = async (page: Page, es: E[]) => {
  await pick(page, es[0]!.id);
  for (const e of es.slice(1)) await page.getByTestId('relief-panel').getByRole('tree').locator(`[data-entity="${e.id}"]`).click({ modifiers: ['Control'] });
};

/**
 * Universal composition on an approved draft: lock the existing artwork, add Vietnamese text and a
 * heart through the shared typography and shape engines, select one letter with Whole glyph and
 * move it. The locked artwork must not change. Returns the kernel verdict (recorded, not asserted).
 */
/** Run Inspect & Repair on the fresh conversion and record what it finds (no edit is applied). */
async function inspectFindings(page: Page) {
  const box = page.getByTestId('inspect-repair');
  await box.locator('summary').click();
  await box.getByRole('button', { name: 'Inspect design' }).click();
  await expect(box.getByRole('status')).toBeVisible();
  const kinds = await box.locator('li[data-kind]').evaluateAll((ls) => ls.map((l) => l.getAttribute('data-kind')));
  const count = (k: string) => kinds.filter((x) => x === k).length;
  const summary = ['fragment', 'thin', 'hollowHoles', 'geometry', 'slit', 'decision'].map((k) => `${k} ${count(k)}`).join(', ');
  test.info().annotations.push({ type: 'inspect after conversion', description: `${await box.getByRole('status').innerText()} (${summary})` });
  await box.locator('summary').click();
  return kinds;
}

async function composeDemo(page: Page, o: { text: string; textAt: [number, number]; heartAt: [number, number]; heartMm: number; clear: boolean }) {
  const panel = page.getByTestId('relief-panel');
  const before = await relief(page);
  const kept = before.entities.filter((e) => !e.excluded);
  await select(page, kept);
  await press(page, 'Lock');
  await expect.poll(async () => (await relief(page)).entities.filter((e) => e.locked).length).toBe(kept.length);
  const locked = (await relief(page)).entities;
  const compose = panel.getByTestId('compose');
  await compose.locator('summary').click();
  await compose.getByLabel('Text to add').fill(o.text);
  await compose.getByLabel('Font', { exact: true }).selectOption('dejavu-sans');
  await compose.getByLabel('Letter spacing (mm)').fill('0.8');
  await compose.getByLabel('Offset X (mm)').fill(String(o.textAt[0]));
  await compose.getByLabel('Offset Y (mm)').fill(String(o.textAt[1]));
  // At 5 mm the accent sits closer to its letter than two drafted walls allow: warned before adding.
  await compose.getByLabel('Capital letter height (mm)').fill('5');
  await expect(compose.getByRole('status')).toContainText(/× [\d.]+ mm, \d+ pieces\.$/, { timeout: 60_000 });
  await expect(compose.getByTestId('compose-warnings')).toContainText(/closer to each other than the 0\.75 mm the drafted walls need|Overlaps existing artwork/);
  await compose.getByLabel('Capital letter height (mm)').fill('10');
  await expect(compose.getByRole('status')).toContainText(/× [\d.]+ mm, \d+ pieces\.$/, { timeout: 60_000 });
  const warnings = await compose.getByTestId('compose-warnings').innerText();
  test.info().annotations.push({ type: 'text pre-check at 10 mm', description: warnings });
  if (o.clear) expect(warnings).toMatch(/No spacing or stroke warnings/);
  await compose.getByRole('button', { name: 'Add text' }).click();
  await expect(page.getByText(new RegExp(`Added "${o.text}"`))).toBeVisible();
  let r = await relief(page);
  const text = r.entities.filter((e) => e.source?.origin === 'text');
  expect(text.length).toBeGreaterThanOrEqual([...o.text.replace(/\s/g, '')].length);
  // Whole glyph: the accented letter and its marks are one glyph.
  const accented = text.find((e) => [...(e.source?.label ?? '')].some((c) => c.codePointAt(0)! > 127))!;
  await pick(page, accented.id);
  await panel.getByRole('button', { name: 'Whole glyph' }).click();
  const glyph = text.filter((e) => e.glyphId === accented.glyphId);
  expect(glyph.length).toBeGreaterThanOrEqual(2);
  await expect(panel).toContainText(`${glyph.length} selected`);
  // Moving one letter of editable text is refused (it would break the run); the whole text moves and stays editable.
  await panel.getByLabel('Move Y (mm)').fill('0.5');
  await press(page, 'Transform');
  await expect(page.getByText(/is editable text; moving only part of it/)).toBeVisible();
  const runId = accented.text!.runId;
  expect(text.every((e) => e.text?.runId === runId)).toBe(true);
  await select(page, text);
  await press(page, 'Transform');
  await expect.poll(async () => (await relief(page)).entities.find((e) => e.id === accented.id)!.outer.segments[0]!.start[1]).toBeCloseTo(accented.outer.segments[0]!.start[1] + 0.5, 6);
  expect((await relief(page)).entities.find((e) => e.id === accented.id)!.text!.originMm[1]).toBeCloseTo(accented.text!.originMm[1] + 0.5, 6);
  // One undo puts the text back where the pre-check passed it.
  await panel.getByRole('tree').locator(`[data-entity="${accented.id}"]`).focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await relief(page)).entities.find((e) => e.id === accented.id)!.outer.segments[0]!.start[1]).toBeCloseTo(accented.outer.segments[0]!.start[1], 6);
  await panel.getByLabel('Move Y (mm)').fill('0');
  // Edit the text in place: the form opens with its stored settings; Update rebuilds the whole run as one edit.
  const added = await relief(page);
  await select(page, text);
  await expect(compose.getByTestId('text-edit-mode')).toContainText('Editing the selected text');
  await expect(compose.getByLabel('Text to add')).toHaveValue(o.text);
  await expect(compose.getByLabel('Capital letter height (mm)')).toHaveValue('10');
  await compose.getByLabel('Letter spacing (mm)').fill('1');
  await expect(compose.getByRole('status')).toContainText(/× [\d.]+ mm, \d+ pieces\.$/, { timeout: 60_000 });
  await compose.getByRole('button', { name: 'Update text' }).click();
  await expect(page.getByText(new RegExp(`Updated the text to "${o.text}"`))).toBeVisible();
  const updated = (await relief(page)).entities.filter((e) => e.text?.runId === runId);
  expect(updated[0]!.text).toMatchObject({ originMm: accented.text!.originMm, spec: { letterSpacingMm: 1, content: o.text } });
  expect(updated.some((e) => text.some((t) => t.id === e.id))).toBe(false);
  await panel.getByRole('tree').locator(`[data-entity="${updated[0]!.id}"]`).focus();
  await page.keyboard.press('Control+z');
  await expect.poll(() => relief(page)).toEqual(added);
  // Deselect so the form goes back to adding new artwork.
  await page.keyboard.press('Escape');
  await expect(compose.getByTestId('text-edit-mode')).toHaveCount(0);
  // A filled heart from the shared shapes.
  await compose.getByRole('radio', { name: 'Shape' }).check();
  await compose.getByLabel('Shape type').selectOption('heart');
  await compose.getByLabel('Shape width (mm)').fill(String(o.heartMm));
  await compose.getByLabel('Offset X (mm)').fill(String(o.heartAt[0]));
  await compose.getByLabel('Offset Y (mm)').fill(String(o.heartAt[1]));
  if (o.clear) await expect(compose.getByTestId('compose-warnings')).toContainText(/No spacing or stroke warnings/);
  await compose.getByRole('button', { name: 'Add shape' }).click();
  await expect(page.getByText(/Added heart/)).toBeVisible();
  r = await relief(page);
  const hearts = r.entities.filter((e) => e.source?.origin === 'shape');
  expect(hearts.length).toBe(1);
  // The shared heart's top notch is too sharp for the drafted wall (kernel R12, recorded); cleaning
  // the heart's outline rounds it, as one reported edit.
  test.info().annotations.push({ type: 'with raw heart', description: await recordPreview(page) });
  await cleanOutlines(page, hearts);
  r = await relief(page);
  // The approved, locked artwork is unchanged.
  expect(r.entities.filter((e) => e.locked)).toEqual(locked.filter((e) => e.locked));
  const verdict = await recordPreview(page);
  if (process.env.BENCH_DUMP && o.clear && verdict.includes('Relief solid valid'))
    writeFileSync(process.env.BENCH_DUMP + '/composed-jumpsuit.json', JSON.stringify(await relief(page)));
  await shot(page, `${test.info().title.split(':')[0]!.replace(/ /g, '-').replace('teddy-', 'benchmark-teddy-').replace('baby-', 'benchmark-baby-')}-composed-draft`);
  return verdict;
}

const near = (e: E, ref: number[]) => !!e.source?.colour && dist(rgb(e.source.colour), ref) < 40;

test('teddy jumpsuit: outlines primary, bear face and buttons transfer, crosses removed, tiny snaps excluded', async ({ page }) => {
  test.setTimeout(300_000);
  const OUTLINE = [110, 116, 92], TAN = [247, 214, 178], BROWN = [117, 88, 57], INK = [24, 24, 23];
  const { palette } = await convert(page, 'benchmark-teddy-jumpsuit.png', 'border', [[OUTLINE, 'primary'], [TAN, 'transfer'], [BROWN, 'excluded'], [INK, 'skip']]);
  await inspectFindings(page);
  expect(palette).toBeGreaterThanOrEqual(4);
  let r = await relief(page);
  // Buttons: transfer features with holes (the crosses), smaller than the bear face. Multi-select, fill.
  const withHoles = r.entities.filter((e) => isHollow(r, e) && e.holes.length > 0).sort((a, b) => area(a) - area(b));
  const face = withHoles.at(-1)!;
  const buttons = withHoles.filter((e) => area(e) < area(face) / 4);
  expect(buttons.length).toBeGreaterThanOrEqual(6);
  await pick(page, buttons[0]!.id);
  for (const b of buttons.slice(1)) await page.getByTestId('relief-panel').getByRole('tree').locator(`[data-entity="${b.id}"]`).click({ modifiers: ['Control'] });
  // The bear face too: its holes are the eyes and nose (excluded brown details); a transfer cavity is one solid outline.
  await page.getByTestId('relief-panel').getByRole('tree').locator(`[data-entity="${face.id}"]`).click({ modifiers: ['Control'] });
  await expect(page.getByTestId('relief-panel')).toContainText(`${buttons.length + 1} selected`);
  await press(page, 'Fill holes');
  await expect.poll(async () => (await relief(page)).entities.filter((e) => [face, ...buttons].some((b) => b.id === e.id) && e.holes.length === 0).length).toBe(buttons.length + 1);
  // Tiny crotch snaps: small outline rings (a hole each), below the pocket. Select one, extend to similar sizes, exclude.
  r = await relief(page);
  const snaps = r.entities.filter((e) => near(e, OUTLINE) && e.holes.length === 1 && area(e) < 4);
  expect(snaps.length).toBeGreaterThanOrEqual(4);
  await pick(page, snaps[0]!.id);
  await press(page, 'Similar size');
  // Similar size keeps to the snap colour; a stray thin line of that colour and size is Ctrl-clicked away.
  const strays = r.entities.filter((e) => near(e, OUTLINE) && !e.excluded && !snaps.includes(e) && Math.abs(Math.log(net(e) / net(snaps[0]!))) <= Math.log1p(0.25));
  for (const e of strays) await page.getByTestId('relief-panel').getByRole('tree').locator(`[data-entity="${e.id}"]`).click({ modifiers: ['Control'] });
  await expect(page.getByTestId('relief-panel')).toContainText(`${snaps.length} selected`);
  await press(page, 'Exclude');
  await expect.poll(async () => (await relief(page)).entities.filter((e) => e.excluded && snaps.some((x) => x.id === e.id)).length).toBe(snaps.length);
  // At this size every outline is thinner than the minimum crown: reinforce them (thin parts only).
  // Too thin then finds only true hairlines (the faint neckline stitch), which are excluded.
  r = await relief(page);
  const outlines = r.entities.filter((e) => near(e, OUTLINE) && !e.excluded);
  await select(page, outlines);
  await press(page, 'Reinforce');
  await expect(page.getByText(/Reinforced to 0.5 mm crowns/)).toBeVisible({ timeout: 120_000 });
  expect(await excludeTooThin(page)).toBeLessThan(outlines.length);
  // Unnecessary stitching: short outline-colour stitch fragments (under 2 mm²) are removed.
  r = await relief(page);
  const stitches = r.entities.filter((e) => near(e, OUTLINE) && !e.excluded && net(e) < 2);
  if (stitches.length) {
    await select(page, stitches);
    await press(page, 'Exclude');
    await expect.poll(async () => (await relief(page)).entities.filter((e) => stitches.some((x) => x.id === e.id) && e.excluded).length).toBe(stitches.length);
  }
  // The garment outline is still primary and included.
  r = await relief(page);
  const garment = r.entities.filter((e) => near(e, OUTLINE)).sort((a, b) => area(b) - area(a))[0]!;
  expect(garment.excluded).toBeFalsy();
  expect(isHollow(r, garment)).toBe(false);
  const q = await relief(page);
  expect(q.entities.filter((e) => !e.excluded && isHollow(q, e) && e.holes.length).map((e) => e.id), 'transfer cavities with holes').toEqual([]);
  // Traced outlines carry sub-0.1 mm specks and slits narrower than two drafted walls; clean them, then the engine builds the solid.
  if (process.env.BENCH_DUMP) writeFileSync(process.env.BENCH_DUMP + '/raw-teddy-jumpsuit.json', JSON.stringify(q));
  const raw = await relief(page);
  const changed = await cleanOutlines(page);
  test.info().annotations.push({ type: 'outline clean-up', description: `${changed} mm² changed` });
  expect(await recordPreview(page)).toMatch(/Relief solid valid/);
  await shot(page, 'benchmark-teddy-jumpsuit-draft');
  const pocket = r.entities.filter(e => near(e, OUTLINE) && !e.excluded && e.holes.length === 1).sort((a,b) => area(b)-area(a))[0]!;
  await inspectFeature(page, pocket.id, false);
  await inspectFeature(page, buttons[0]!.id, true);
  const composed = await composeDemo(page, { text: 'Bé', textAt: [0, -6], heartAt: [-11, -21], heartMm: 5, clear: true });
  test.info().annotations.push({ type: 'composed preview', description: composed });
  expect(composed).toMatch(/Relief solid valid/);
  // Codex's reviewed trace clean-up is an alternative path from the raw trace: undo back to it first.
  await undoTo(page, raw);
  await reviewChanges(page);
  test.info().annotations.push({ type: 'reviewed trace path', description: await recordPreview(page) });
});

test('baby goat: outlines kept, horns, hooves, eyes and nose transfer, cheeks and inner ears excluded', async ({ page }) => {
  test.setTimeout(300_000);
  const OUTLINE = [63, 28, 2], HORN = [170, 92, 42], HOOF = [122, 71, 37], PINK = [252, 156, 145];
  await convert(page, 'benchmark-baby-goat.webp', 'alpha', [[OUTLINE, 'primary'], [HORN, 'transfer'], [HOOF, 'transfer'], [PINK, 'excluded']]);
  await inspectFindings(page);
  let r = await relief(page);
  expect(r.entities.filter((e) => near(e, HORN) && isHollow(r, e)).length).toBeGreaterThanOrEqual(2);
  expect(r.entities.filter((e) => near(e, HOOF) && isHollow(r, e)).length).toBeGreaterThanOrEqual(4);
  // Each transfer colour carries its own fill colour.
  expect(r.treatments.filter((t) => t.transfer).length).toBe(2);
  expect(r.entities.filter((e) => near(e, PINK)).every((e) => e.excluded)).toBe(true); // cheeks, inner ears (and nose, for now)
  // Eyes: dark features with a highlight hole, the largest after the outline. Make both one solid transfer cavity.
  const dark = r.entities.filter((e) => near(e, OUTLINE)).sort((a, b) => area(b) - area(a));
  const eyes = dark.slice(1).filter((e) => e.holes.length > 0).slice(0, 2);
  expect(eyes).toHaveLength(2);
  await pick(page, eyes[0]!.id);
  await page.getByTestId('relief-panel').getByRole('tree').locator(`[data-entity="${eyes[1]!.id}"]`).click({ modifiers: ['Control'] });
  await press(page, 'Fill holes');
  // Make transfer uses each eye's own traced colour as its fondant fill.
  await press(page, 'Make transfer');
  await expect.poll(async () => { const q = await relief(page); return q.entities.filter((e) => eyes.some((x) => x.id === e.id) && fillOf(q, e) === e.source!.colour!.toLowerCase() && !e.holes.length).length; }).toBe(2);
  // Nose: the excluded pink feature nearest the centre line, above the mouth. Restore it as a transfer region.
  r = await relief(page);
  const nose = r.entities.filter((e) => near(e, PINK)).sort((a, b) => Math.abs(centre(a)[0]!) - Math.abs(centre(b)[0]!))[0]!;
  await pick(page, nose.id);
  await press(page, 'Restore');
  await expect.poll(async () => (await relief(page)).entities.find((e) => e.id === nose.id)!.excluded).toBeFalsy();
  if (nose.holes.length) { await press(page, 'Fill holes'); await expect.poll(async () => (await relief(page)).entities.find((e) => e.id === nose.id)!.holes.length).toBe(0); }
  await press(page, 'Make transfer');
  await expect.poll(async () => { const q = await relief(page); return fillOf(q, q.entities.find((e) => e.id === nose.id)!); }).toBe(nose.source!.colour!.toLowerCase());
  // Horns: each horn is traced as bands split by its stripe lines. Select one horn's bands (upper side
  // pieces of the horn colour) and merge them into one transfer region, bridging the stripe gaps.
  r = await relief(page);
  const top = Math.max(...r.entities.flatMap((e) => e.outer.segments.map((g) => g.start[1])));
  const hornPieces = (side: number) => r.entities.filter((e) => near(e, HORN) && Math.sign(centre(e)[0]!) === side && centre(e)[1]! > top * 0.55 && Math.abs(centre(e)[0]!) > top * 0.15);
  const horns: string[] = [];
  for (const side of [-1, 1]) {
    const pieces = hornPieces(side);
    expect(pieces.length, `horn pieces on side ${side}`).toBeGreaterThanOrEqual(1);
    if (pieces.length > 1) {
      await select(page, pieces);
      await page.getByTestId('relief-panel').getByLabel('Merge bridges gaps up to (mm)').fill('1');
      // The button names the piece whose identity the merged horn keeps (the selection anchor).
      await page.getByTestId('relief-panel').getByRole('button', { name: /^Merge into / }).click();
      await expect.poll(async () => (await relief(page)).entities.filter((e) => pieces.some((p) => p.id === e.id)).length).toBe(1);
    }
    horns.push((await relief(page)).entities.find((e) => pieces.some((p) => p.id === e.id))!.id);
  }
  // Simplify shading: the four largest hoof pieces are the hooves; every other fragment of the horn or
  // hoof colours is shading, so exclude it. Fill any holes so each transfer region is one cavity.
  r = await relief(page);
  const hooves = r.entities.filter((e) => near(e, HOOF)).sort((a, b) => area(b) - area(a)).slice(0, 4).map((e) => e.id);
  const keep = [...horns, ...hooves];
  const fragments = r.entities.filter((e) => (near(e, HORN) || near(e, HOOF)) && !keep.includes(e.id) && !e.excluded);
  if (fragments.length) {
    await select(page, fragments);
    await press(page, 'Exclude');
    await expect.poll(async () => (await relief(page)).entities.filter((e) => fragments.some((f) => f.id === e.id) && e.excluded).length).toBe(fragments.length);
  }
  r = await relief(page);
  const holed = r.entities.filter((e) => keep.includes(e.id) && e.holes.length);
  if (holed.length) { await select(page, holed); await press(page, 'Fill holes'); }
  await expect.poll(async () => { const q = await relief(page); return q.entities.filter((e) => keep.includes(e.id) && !e.holes.length && isHollow(q, e) && !e.excluded).length; }).toBe(6);
  await excludeTooThin(page);
  // The cheeks and inner ears stay excluded.
  expect((await relief(page)).entities.filter((e) => near(e, PINK) && e.id !== nose.id).every((e) => e.excluded)).toBe(true);
  const q = await relief(page);
  expect(q.entities.filter((e) => !e.excluded && isHollow(q, e) && e.holes.length).map((e) => e.id), 'transfer cavities with holes').toEqual([]);
  if (process.env.BENCH_DUMP) writeFileSync(process.env.BENCH_DUMP + '/raw-baby-goat.json', JSON.stringify(q));
  // Same outline clean-up; the verdict is recorded, not asserted: hooves and horns touching the outline need the shared-wall decision.
  const raw = await relief(page);
  test.info().annotations.push({ type: 'outline clean-up', description: `${await cleanOutlines(page)} mm² changed` });
  await recordPreview(page);
  await shot(page, 'benchmark-baby-goat-draft');
  for (const id of horns) await inspectFeature(page, id, true);
  test.info().annotations.push({ type: 'composed preview', description: await composeDemo(page, { text: 'Dê', textAt: [0, -12], heartAt: [0, -20], heartMm: 5, clear: false }) });
  await undoTo(page, raw);
  await reviewChanges(page);
  test.info().annotations.push({ type: 'reviewed trace path', description: await recordPreview(page) });
});

import fs from 'node:fs';
/**
 * Owner's acceptance scenario (cookie directive §5): the jumpsuit picture becomes a cookie set and
 * is edited without leaving the editor. Each step is checked on the document and the exact solids,
 * pieces the step does not touch must stay unchanged, and every step is timed.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const fixture = (n: string) => fileURLToPath(new URL(`../../../fixtures/artwork/${n}`, import.meta.url));
const errors: string[] = [];
const times: [string, number][] = [];

// Every click or fill fails with its call log after a minute instead of waiting for the test timeout.
test.use({ actionTimeout: 60_000 });

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

interface Piece { id: string; i: number; holes: number; cx: number; cy: number; w: number; h: number; height: number; geom: string }
interface Part { kind: string; error?: string; bounds: { min: number[]; max: number[] } | null; info?: Record<string, number> }

async function mark(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: unknown } }; __marked?: unknown };
    w.__marked = w.__charmStudio.docStore.project;
  });
}

/** Wait until the edit reached the document and every part was evaluated for it. */
async function parts(page: Page): Promise<Part[]> {
  return page.evaluate(async () => {
    const w = window as unknown as { __marked?: unknown; __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { kind: string; visible: boolean }> } }; kernel: { whenIdle: () => Promise<void> }; useApp: { getState: () => { results: Map<string, { error?: string; bounds?: unknown; info?: unknown }>; resultsProject: unknown; project: unknown } } } };
    // Up to 30 s: a slow CI runner can take longer than 10 s to add a part.
    for (let k = 0; k < 600 && w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked; k++) await new Promise((r) => setTimeout(r, 50));
    if (w.__marked !== undefined && w.__charmStudio.docStore.project === w.__marked) throw new Error('The edit never reached the document.');
    w.__marked = undefined;
    for (let k = 0; k < 1800; k++) {
      await w.__charmStudio.kernel.whenIdle();
      const st = w.__charmStudio.useApp.getState();
      const p = w.__charmStudio.docStore.project;
      if (st.resultsProject === st.project && p.rootIds.every((id) => !p.nodes[id]!.visible || st.results.has(id))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const p = w.__charmStudio.docStore.project;
    return p.rootIds.map((id) => {
      const r = w.__charmStudio.useApp.getState().results.get(id);
      return { kind: p.nodes[id]!.kind, error: r?.error, bounds: (r?.bounds ?? null) as Part['bounds'], info: r?.info as Part['info'] };
    });
  });
}

async function pieces(page: Page): Promise<Piece[]> {
  return page.evaluate(() => {
    type C = { segments: { start: [number, number] }[] };
    type E = { id: string; kind?: string; treatmentId: string; outer: C; holes: C[]; path?: { points: { at: [number, number] }[] } };
    const p = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; artwork?: { design?: { entities: E[]; treatments: { id: string; heightMm: number }[] } } }> } } } }).__charmStudio.docStore.project;
    const d = Object.values(p.nodes).find((x) => x.kind === 'stamp')!.artwork!.design!;
    return d.entities.map((e, i) => {
      const pts = e.kind === 'stroke' ? e.path!.points.map((q) => q.at) : e.outer.segments.map((s) => s.start);
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const geom = JSON.stringify(e.kind === 'stroke' ? e.path : [e.outer.segments.map((s) => s.start), e.holes.map((h) => h.segments.map((s) => s.start))]);
      return { id: e.id, i, holes: e.kind === 'stroke' ? 0 : e.holes.length, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, height: d.treatments.find((t) => t.id === e.treatmentId)!.heightMm, geom };
    });
  });
}

async function designJson(page: Page): Promise<string> {
  return page.evaluate(() => {
    const p = (window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; artwork?: { design?: unknown } }> } } } }).__charmStudio.docStore.project;
    return JSON.stringify(Object.values(p.nodes).find((x) => x.kind === 'stamp')!.artwork!.design);
  });
}

/** Clear the shared selection before Shift-clicking the requested tree rows. */
async function clearSelection(page: Page) {
  if (await page.getByTestId('design-select-none').isVisible()) await page.getByTestId('design-select-none').click();
}

async function select(page: Page, ids: string[]) {
  await clearSelection(page);
  const ps = await pieces(page);
  const toggle = page.getByTestId(/^tree-pieces-toggle-/).first();
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  for (const id of ids) await page.getByTestId(`tree-piece-${ps.find((p) => p.id === id)!.i}`).locator('.tree-name').click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('design-sel-size')).toContainText(`${ids.length} selected`);
}

async function setField(page: Page, testId: string, v: string) {
  const f = page.getByTestId(testId);
  await f.click();
  await f.fill(v);
  await f.press('Enter');
}

/** Run one edit, wait for the rebuilt solids, and check none failed. */
async function step(page: Page, name: string, edit: () => Promise<void>): Promise<Part[]> {
  const t0 = Date.now();
  await mark(page);
  await edit();
  const ps = await parts(page);
  times.push([name, Date.now() - t0]);
  if (ps.some((p) => p.error)) {
    // Keep the design for diagnosis (test-results/jumpsuit-failed-design.json).
    const d = await page.evaluate(() => { const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; artwork?: { design?: unknown } }> } } } }; return Object.values(w.__charmStudio.docStore.project.nodes).find((n) => n.kind === 'stamp')?.artwork?.design ?? null; });
    fs.mkdirSync('test-results', { recursive: true });
    fs.writeFileSync('test-results/jumpsuit-failed-design.json', JSON.stringify(d));
  }
  for (const p of ps) expect(p.error, `${name}: ${p.kind}`).toBeUndefined();
  await expect(page.getByRole('alert').filter({ hasText: /overlap|could not|invalid/i })).toHaveCount(0);
  return ps;
}

/** Pieces other than `changed` keep exactly the same geometry. */
function unchanged(before: Piece[], after: Piece[], changed: string[]) {
  for (const b of before) {
    if (changed.includes(b.id)) continue;
    const a = after.find((x) => x.id === b.id);
    expect(a, `piece ${b.i} still exists`).toBeDefined();
    expect(a!.geom, `piece ${b.i} geometry unchanged`).toBe(b.geom);
  }
}

const inside = (p: Piece, q: Piece) => Math.abs(p.cx - q.cx) <= q.w / 2 && Math.abs(p.cy - q.cy) <= q.h / 2;
const height = (p: Part) => p.bounds!.max[2] - p.bounds!.min[2];

test('jumpsuit acceptance: replace the bear face, edit buttons, add text and a heart, set heights and size, export', async ({ page }) => {
  test.setTimeout(30 * 60_000);
  times.length = 0;

  // Import at the standard 65 mm stamp footprint and build the set.
  let t0 = Date.now();
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fixture('jumpsuit.jpg'));
  await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 120_000 });
  await expect(page.getByTestId('import-add')).toBeEnabled();
  times.push(['import and trace', Date.now() - t0]);
  let ps = await step(page, 'build cookie set', () => page.getByTestId('import-add').click());
  expect(ps.map((p) => p.kind)).toEqual(['stamp', 'cutter']);
  ps = await step(page, 'make pieces editable', () => page.getByTestId('design-make-pieces').click());
  expect(height(ps[0]!)).toBeCloseTo(7, 4);

  let all = await pieces(page);
  // Bear face: the face outline (an 11 × 9 mm ring inside the pocket) and everything inside it.
  const face = all.find((p) => p.holes === 1 && p.w > 9 && p.w < 13 && p.h > 7 && p.h < 11)!;
  expect(face, 'bear face outline').toBeDefined();
  const faceIds = all.filter((p) => p.id === face.id || (p.w < face.w && inside(p, face))).map((p) => p.id);
  expect(faceIds.length).toBeGreaterThanOrEqual(3);
  // Hollow buttons (rings about 3 mm across, away from the centre line) and the crosses inside them.
  const buttons = all.filter((p) => p.holes === 1 && p.w > 2.4 && p.w < 3.6 && p.h > 2.4 && p.h < 3.6 && Math.abs(p.cx) > 5);
  expect(buttons).toHaveLength(6);
  const crossOf = (b: Piece) => all.find((p) => p.holes === 0 && p.w < 1.4 && inside(p, b));

  // 1. Delete the bear face (its outline and everything inside it).
  let before = all;
  await select(page, faceIds);
  await step(page, '1 delete bear face', () => page.getByTestId('design-delete-selected').click());
  all = await pieces(page);
  expect(all.length).toBe(before.length - faceIds.length);
  unchanged(before, all, faceIds);

  // 2–4. Import a cow face, place it where the face was, and size it to the face's width.
  before = all;
  await step(page, '2 add cow face picture', () => page.getByTestId('design-add-picture').setInputFiles(fixture('cow-face.svg')));
  await expect(page.getByTestId('design-busy')).toHaveCount(0, { timeout: 60_000 });
  all = await pieces(page);
  const cowIds = all.filter((p) => !before.some((b) => b.id === p.id)).map((p) => p.id);
  expect(cowIds.length).toBeGreaterThan(2);
  await expect(page.getByTestId('design-sel-size')).toContainText(`${cowIds.length} selected`);
  await step(page, '3 position cow face', async () => {
    await setField(page, 'design-sel-x', String(face.cx));
  });
  await step(page, '3 position cow face (y)', () => setField(page, 'design-sel-y', String(face.cy)));
  await step(page, '4 resize cow face', () => setField(page, 'design-sel-width', String(face.w)));
  all = await pieces(page);
  const cow = all.filter((p) => cowIds.includes(p.id));
  const cx0 = Math.min(...cow.map((p) => p.cx - p.w / 2)), cx1 = Math.max(...cow.map((p) => p.cx + p.w / 2));
  const cy0 = Math.min(...cow.map((p) => p.cy - p.h / 2)), cy1 = Math.max(...cow.map((p) => p.cy + p.h / 2));
  expect(cx1 - cx0).toBeCloseTo(face.w, 2);
  expect((cx0 + cx1) / 2).toBeCloseTo(face.cx, 2);
  expect((cy0 + cy1) / 2).toBeCloseTo(face.cy, 2);
  unchanged(before, all, cowIds);

  // 5. Make the hollow buttons solid.
  before = all;
  await select(page, buttons.map((b) => b.id));
  await step(page, '5 make buttons solid', () => page.getByTestId('design-fill-selected').click());
  all = await pieces(page);
  for (const b of buttons) expect(all.find((p) => p.id === b.id)!.holes, 'button filled').toBe(0);
  unchanged(before, all, buttons.map((b) => b.id));

  // 6. Rearrange: the two left side buttons (and their crosses) move up 0.5 mm. (1.5 mm pushes the
  // upper one into the bib side seam, which the stamp rightly refuses once the heights differ.)
  const left = buttons.filter((b) => b.cx < -10).sort((a, b) => b.cy - a.cy);
  expect(left).toHaveLength(2);
  const leftIds = left.flatMap((b) => [b.id, crossOf(b)?.id].filter(Boolean) as string[]);
  before = all;
  await select(page, leftIds);
  const selY = Number(await page.getByTestId('design-sel-y').inputValue());
  await step(page, '6 move buttons up', () => setField(page, 'design-sel-y', String(selY + 0.5)));
  all = await pieces(page);
  for (const b of left) expect(all.find((p) => p.id === b.id)!.cy).toBeCloseTo(b.cy + 0.5, 3);
  unchanged(before, all, leftIds);

  // 8. Delete one button (lower right, with its cross).
  const lowerRight = buttons.filter((b) => b.cx > 10).sort((a, b) => a.cy - b.cy)[0]!;
  const lrIds = [lowerRight.id, crossOf(lowerRight)?.id].filter(Boolean) as string[];
  before = all;
  await select(page, lrIds);
  await step(page, '8 delete a button', () => page.getByTestId('design-delete-selected').click());
  all = await pieces(page);
  expect(all.length).toBe(before.length - lrIds.length);
  unchanged(before, all, lrIds);

  // 7. Duplicate the upper right button (with its cross) and put the copy where the deleted one was
  // (a place known to be free, so the copy overlaps nothing when it gets its own height in step 14).
  const upperRight = buttons.filter((b) => b.cx > 10).sort((a, b) => b.cy - a.cy)[0]!;
  const urIds = [upperRight.id, crossOf(upperRight)?.id].filter(Boolean) as string[];
  before = all;
  await select(page, urIds);
  await step(page, '7 duplicate a button', () => page.getByTestId('design-duplicate').click());
  all = await pieces(page);
  expect(all.length).toBe(before.length + urIds.length);
  unchanged(before, all, []);
  const copies = all.filter((p) => !before.some((b) => b.id === p.id));
  const copyIds = copies.map((c) => c.id);
  await step(page, '7 place the copy', () => setField(page, 'design-sel-x', String(lowerRight.cx)));
  await step(page, '7 place the copy (y)', () => setField(page, 'design-sel-y', String(lowerRight.cy)));
  all = await pieces(page);
  const copyRing = all.find((p) => p.id === copyIds.find((id) => all.find((q) => q.id === id)!.w > 2))!;
  expect(copyRing.cx).toBeCloseTo(lowerRight.cx, 1);
  unchanged(before, all, copyIds);

  // 9. Add text on the left leg, clear of the seam round the snaps (whole since W-64: before, it broke off there).
  before = all;
  await clearSelection(page);
  await page.getByTestId('design-add-text').fill('MOO');
  await step(page, '9 add text', () => page.getByTestId('design-add-text-btn').click());
  await expect(page.getByTestId('design-busy')).toHaveCount(0, { timeout: 60_000 });
  all = await pieces(page);
  const textIds = all.filter((p) => !before.some((b) => b.id === p.id)).map((p) => p.id);
  expect(textIds.length).toBe(3);
  await step(page, '9 size text', () => setField(page, 'design-sel-width', '7'));
  await step(page, '9 place text', () => setField(page, 'design-sel-x', '-10.5'));
  await step(page, '9 place text (y)', () => setField(page, 'design-sel-y', '-17'));
  all = await pieces(page);
  unchanged(before, all, textIds);

  // 10. Add a small heart on the right leg.
  before = all;
  await clearSelection(page);
  await page.getByTestId('design-add-shape-kind').selectOption('heart');
  await step(page, '10 add heart', () => page.getByTestId('design-add-shape').click());
  all = await pieces(page);
  const heartIds = all.filter((p) => !before.some((b) => b.id === p.id)).map((p) => p.id);
  expect(heartIds).toHaveLength(1);
  await step(page, '10 size heart', () => setField(page, 'design-sel-width', '4'));
  await step(page, '10 place heart', () => setField(page, 'design-sel-x', '9'));
  await step(page, '10 place heart (y)', () => setField(page, 'design-sel-y', '-17'));
  all = await pieces(page);
  unchanged(before, all, heartIds);

  // 11–12. Not yet possible: deleting only part of the pouch line (needs CX-09 strokes).
  // 11. The pouch is the bib pocket, a ring around the face. Turn it into an editable line, then
  // pick two points on its bottom edge (the line between the pocket and the lower jumpsuit).
  all = await pieces(page);
  const pocket = all
    .filter((p) => p.holes >= 1 && p.w > face.w + 1 && Math.abs(p.cx - face.cx) < p.w / 2 && Math.abs(p.cy - face.cy) < p.h / 2)
    .reduce((a, b) => (b.w * b.h < a.w * a.h ? b : a));
  console.log(`pocket ${pocket.w.toFixed(2)} x ${pocket.h.toFixed(2)} mm at (${pocket.cx.toFixed(2)}, ${pocket.cy.toFixed(2)})`);
  before = all;
  await select(page, [pocket.id]);
  await step(page, '11 make lines', () => page.getByTestId('design-make-lines').click());
  all = await pieces(page);
  const lineIds = all.filter((p) => !before.some((b) => b.id === p.id)).map((p) => p.id);
  unchanged(before, all, [pocket.id]);
  type Pts = [number, number][];
  const strokePts = (p: Piece): { closed: boolean; pts: Pts } | null => {
    const g = JSON.parse(p.geom) as { closed?: boolean; points?: { at: [number, number] }[] } | unknown[];
    return Array.isArray(g) || !g.points ? null : { closed: !!g.closed, pts: g.points.map((q) => q.at) };
  };
  const ring = all.filter((p) => lineIds.includes(p.id) && strokePts(p)?.closed).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  // Steps 11-12 report a failure without stopping the run, so steps 13-18 are still checked.
  expect.soft(ring, 'step 11: the pocket became one closed line').toBeDefined();
  if (ring) {
    const pts = strokePts(ring)!.pts;
    /** The lowest point of the pocket line at this x (its bottom edge). */
    const bottomAt = (x: number): [number, number] => {
      let y = Infinity;
      const loop = [...pts, pts[0]!];
      for (let k = 1; k < loop.length; k++) {
        const [a, b] = [loop[k - 1]!, loop[k]!];
        if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue;
        y = Math.min(y, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
      }
      return [x, y];
    };
    const cutA = bottomAt(ring.cx - ring.w / 4), cutB = bottomAt(ring.cx + ring.w / 4);
    console.log(`cut the pocket bottom from (${cutA.map((v) => v.toFixed(2))}) to (${cutB.map((v) => v.toFixed(2))})`);
    await select(page, [ring.id]);
    await page.getByTestId('design-cut-start').click();
    const clickMap = async (at: [number, number]) => {
      // The panel is long: bring the map on screen before clicking by coordinates.
      await page.getByTestId('design-map').scrollIntoViewIfNeeded();
      const xy = await page.getByTestId('design-map').evaluate((svg, q) => {
        const m = (svg as SVGSVGElement).getScreenCTM()!;
        const r = new DOMPoint(q[0], -q[1]).matrixTransform(m);
        return [r.x, r.y];
      }, at);
      await page.mouse.click(xy[0]!, xy[1]!);
    };
    await clickMap(cutA);
    await clickMap(cutB);
    await expect(page.getByTestId('design-cut-preview')).toBeVisible();
    await page.getByTestId('design-cut-cancel').click();
    await page.getByTestId('design-cut-start').click();
    for (const [k, q] of [cutA, cutB].entries()) {
      await expect(page.getByTestId(`design-cut-x${k}`)).toHaveValue('');
      await setField(page, `design-cut-x${k}`, q[0].toFixed(2));
      await expect(page.getByTestId('design-cut-apply')).toBeDisabled();
      await setField(page, `design-cut-y${k}`, q[1].toFixed(2));
    }
    await page.getByTestId('design-cut-y1').blur();
    // The numeric cut must end exactly at the snapped markers.
    const snapped = await Promise.all([0, 1].map(async (k) => {
      const m = page.getByTestId(`design-cut-point-${k}`);
      return [Number(await m.getAttribute('cx')), Number(await m.getAttribute('cy'))] as [number, number];
    }));
    for (const [k, q] of [cutA, cutB].entries()) expect(Math.hypot(snapped[k]![0] - q[0], snapped[k]![1] - q[1])).toBeLessThan(0.01);
    const preview = page.getByTestId('design-cut-preview');
    await expect(preview).toBeVisible();
    const previewYs = async () => ((await preview.getAttribute('points')) ?? '').trim().split(/\s+/).map((q) => Number(q.split(',')[1]));
    const readout = page.getByTestId('design-cut-length');
    const removed = await preview.evaluate((el) => (el as SVGPolylineElement).getTotalLength());
    const perimeter = pts.reduce((sum, [x, y], i) => {
      const next = pts[(i + 1) % pts.length]!;
      return sum + Math.hypot(next[0] - x, next[1] - y);
    }, 0);
    const lengths = [removed.toFixed(2), (perimeter - removed).toFixed(2)];
    await expect(readout).toHaveText(`Removes ${lengths[0]} mm of the line (${lengths[1]} mm left)`);
    await page.getByTestId('design-cut-side').click();
    await expect(readout).toHaveText(`Removes ${lengths[1]} mm of the line (${lengths[0]} mm left)`);
    // A closed line has two parts between the points: keep the one along the bottom edge.
    if ((await previewYs()).some((y) => y > ring.cy)) await page.getByTestId('design-cut-side').click();
    expect(Math.max(...(await previewYs()))).toBeLessThan(ring.cy);

    // 12. Delete only that part of the line; everything else stays exactly as it was.
    before = await pieces(page);
    const uncut = await designJson(page);
    await step(page, '12 delete part of the pouch line', () => page.getByTestId('design-cut-apply').click());
    all = await pieces(page);
    unchanged(before, all, [ring.id]);
    const rest = all.filter((p) => !before.some((b) => b.id === p.id));
    expect(rest).toHaveLength(1);
    const left = strokePts(rest[0]!)!;
    expect(left.closed).toBe(false);
    // The pocket line now ends exactly at the two snapped points and is open between them.
    const ends = [left.pts[0]!, left.pts.at(-1)!];
    for (const q of snapped) expect(Math.min(...ends.map((e) => Math.hypot(e[0] - q[0], e[1] - q[1])))).toBeLessThan(0.001);
    const cutDesign = await designJson(page);
    await page.keyboard.press('Control+z');
    await expect.poll(() => designJson(page)).toBe(uncut);
    await page.keyboard.press('Control+y');
    await expect.poll(() => designJson(page)).toBe(cutDesign);
    const mid = bottomAt(ring.cx);
    expect(Math.min(...left.pts.map((e) => Math.hypot(e[0] - mid[0], e[1] - mid[1])))).toBeGreaterThan(1);
    // Repair tools on the same line: Close line closes it again; undo returns to the cut line.
    await page.getByTestId('design-close-lines').click();
    await expect.poll(async () => strokePts((await pieces(page)).find((p) => p.id === rest[0]!.id)!)?.closed).toBe(true);
    await page.keyboard.press('Control+z');
    await expect.poll(() => designJson(page)).toBe(cutDesign);
  } else {
    console.log('NOT COVERED: steps 11-12, the pocket did not convert to a closed line.');
  }

  // 14. Heights: outline 4 mm, text 2 mm, buttons 2.5 mm, heart 3.5 mm; the rest stays 3 mm.
  all = await pieces(page);
  const outline = all.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  const buttonIds = all.filter((p) => buttons.some((b) => b.id === p.id) || copies.some((c) => c.id === p.id) || buttons.some((b) => crossOf(b)?.id === p.id)).map((p) => p.id);
  for (const [ids, h, label] of [[[outline.id], '4', 'outline'], [textIds, '2', 'text'], [buttonIds, '2.5', 'buttons'], [heartIds, '3.5', 'heart']] as const) {
    await select(page, [...ids]);
    await step(page, `14 height ${label}`, () => setField(page, 'design-selected-height', h));
  }
  all = await pieces(page);
  expect(all.find((p) => p.id === outline.id)!.height).toBe(4);
  for (const id of textIds) expect(all.find((p) => p.id === id)!.height).toBe(2);
  for (const id of buttonIds) expect(all.find((p) => p.id === id)!.height).toBe(2.5);
  expect(all.find((p) => p.id === heartIds[0])!.height).toBe(3.5);
  ps = await parts(page);
  expect(height(ps[0]!)).toBeCloseTo(4 + 4, 4); // backing 4 mm + tallest piece 4 mm

  // 15. Overall size: the design's longest side to exactly 60 mm.
  await clearSelection(page);
  ps = await step(page, '15 resize design to 60 mm', () => setField(page, 'design-size', '60'));
  await expect(page.getByTestId('design-size')).toHaveValue('60');
  const [stamp, cutter] = ps as [Part, Part];
  console.log('stamp', JSON.stringify(stamp.bounds), 'cutter', JSON.stringify(cutter.bounds), 'clearance', cutter.info?.clearanceMm);

  // 16–17. Preview and the standard parts: stamp and R23.5 cutter (17 mm), both exact solids.
  await page.getByText('Cookie preview').click();
  expect(ps.map((p) => p.kind)).toEqual(['stamp', 'cutter']);
  expect(height(cutter)).toBeCloseTo(17, 4);
  expect(cutter.info!.clearanceMm).toBeGreaterThanOrEqual(0.35);
  expect(cutter.info!.clearanceMm).toBeLessThanOrEqual(0.36);
  await page.screenshot({ path: fileURLToPath(new URL('../test-results/jumpsuit-acceptance.png', import.meta.url)) });

  // Undo and redo the last three edits: the design returns exactly.
  const end = await designJson(page);
  await page.keyboard.press('Escape');
  for (let k = 0; k < 3; k++) await page.keyboard.press('Control+z');
  await expect.poll(() => designJson(page)).not.toBe(end);
  for (let k = 0; k < 3; k++) await page.keyboard.press('Control+y');
  await expect.poll(() => designJson(page)).toBe(end);
  await mark(page);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  ps = await parts(page);
  for (const p of ps) expect(p.error).toBeUndefined();

  // 18. Export: one binary STL of the set, closed (every edge shared by exactly two triangles).
  t0 = Date.now();
  await page.keyboard.press('Control+a');
  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-stl').click()]);
  const stl = await readFile((await download.path())!);
  times.push(['18 export STL', Date.now() - t0]);
  const n = stl.readUInt32LE(80);
  expect(stl.length).toBe(84 + 50 * n);
  const edges = new Map<string, number>();
  // Exact float32 coordinates: rounding would merge distinct vertices closer than the rounding step.
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/jumpsuit-export.stl', stl);
  const key = (o: number) => `${stl.readFloatLE(o)},${stl.readFloatLE(o + 4)},${stl.readFloatLE(o + 8)}`;
  for (let t = 0; t < n; t++) {
    const o = 84 + 50 * t + 12;
    const v = [key(o), key(o + 12), key(o + 24)];
    for (let j = 0; j < 3; j++) {
      const a = v[j]!, b = v[(j + 1) % 3]!;
      const e = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }
  const open = [...edges.values()].filter((c) => c !== 2).length;
  console.log('STL triangles', n, 'edges not shared by two triangles', open);
  expect(open).toBe(0);

  console.log('STEP TIMES (ms)');
  for (const [k, v] of times) console.log(`  ${k}: ${v}`);
});

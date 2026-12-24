/**
 * What can go wrong with what is kept of a split (W-12), tried on purpose in Chrome: a kept step that is damaged, cut short or of other code,
 * no room or no store at all, two tabs with one model, a page closed in the middle, the same file at another size, turned or with other
 * settings, a window that forgets, and a store emptied while it is read. Each time the parts are the same to the last number as those
 * worked out with nothing kept, and nobody is told anything.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type Page } from '@playwright/test';
import { loadEngine } from '../../../packages/mesh/src/engine';

test.use({ storageState: { cookies: [], origins: [] } });
/** The sum of what is kept, by the app's own code. */
const SUMS = `/@fs/${fileURLToPath(new URL('../../../packages/persistence/src/results.ts', import.meta.url)).replace(/\\/g, '/')}`;
type Card = { kind: string; used: number; key: string; sum: string; bytes: number };
type Model = typeof import('../src/split/model');
type Room = { open(name: string, o: object): Promise<{ indexedDB: IDBFactory }>; delete(name: string): Promise<void> };

let obj = '';
test.beforeAll(async () => {
  const { vertProperties: p, triVerts: x } = (await loadEngine()).Manifold.cylinder(60, 12, 9, 64).refineToLength(3).getMesh();
  obj = [...Array.from({ length: p.length / 3 }, (_, i) => `v ${p[3 * i]} ${p[3 * i + 2]} ${-p[3 * i + 1]!}`), ...Array.from({ length: x.length / 3 }, (_, t) => `f ${x[3 * t]! + 1} ${x[3 * t + 1]! + 1} ${x[3 * t + 2]! + 1}`)].join('\n');
});

const start = async (page: Page): Promise<void> => { await page.goto('/'); await page.getByTestId('tab-splitter').click(); };
const idle = (page: Page): Promise<void> => expect(page.getByTestId('model-busy')).toHaveCount(0, { timeout: 60_000 });
async function open(page: Page): Promise<void> {
  await page.getByTestId('model-input').setInputFiles({ name: 'post.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(obj) });
  await expect(page.getByTestId('model-height')).toBeVisible({ timeout: 60_000 });
  await idle(page);
}
/** Cuts the largest part until there are `parts`, each time with connectors: as a person who cuts twice. */
const cut = (page: Page, parts = 3, gapMm?: number): Promise<void> => page.evaluate(async ([parts, gapMm]) => {
  const from = '/src/split/model.ts', m = await import(/* @vite-ignore */ from) as Model, shares = [0.6, 0.3, 0.45, 0.55];
  await m.quiet();
  for (let n = m.useModel.getState().now.parts.length; n < parts!; n = m.useModel.getState().now.parts.length) {
    m.selectPart([...m.useModel.getState().now.parts].sort((a, b) => b.volumeMm3 - a.volumeMm3)[0]!.key);
    m.aim([0, 0, 1], shares[n - 1]!);
    await m.quiet();
    await m.cutModel();
    m.setPegs({ on: true, ...(gapMm !== undefined && { gapMm }) });
    await m.quiet();
  }
  if (gapMm !== undefined || !m.useModel.getState().pegs.on) { m.setPegs({ on: true, ...(gapMm !== undefined && { gapMm }) }); await m.quiet(); }
}, [parts, gapMm] as const);
/** The parts with all their points, how they are held together and which way up they lie: a sum of it, and how many parts. */
async function shown(page: Page): Promise<string> {
  const text = await page.evaluate(async () => {
    const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model;
    await m.quiet();
    const s = m.useModel.getState();
    return JSON.stringify([s.now, s.joined?.joints, s.joined?.shapes, s.ways?.parts, s.problem], (_, v: unknown) => (ArrayBuffer.isView(v) ? [v.constructor.name, ...(v as Uint8Array)] : v));
  });
  return `${createHash('sha256').update(text).digest('hex').slice(0, 20)} of ${text.length}`;
}
const cards = (page: Page): Promise<Card[]> => page.evaluate(async () => { const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'); return splitResults.list() as Promise<Card[]>; });
const count = (list: Card[], kind: string): number => list.filter((c) => c.kind === kind).length;
/** Until both cuts and the connectors are kept. */
const keptAll = (page: Page, steps = 2): Promise<void> => expect.poll(async () => { const l = await cards(page); return [count(l, 'step'), count(l, 'pegs') > 0]; }, { timeout: 30_000 }).toEqual([steps, true]);
/** The model that is kept, opened in a page loaded anew. */
async function again(page: Page, parts = 3): Promise<void> {
  await page.reload();
  await page.getByTestId('tab-splitter').click();
  await page.getByTestId('kept-model').first().click();
  await expect(page.getByTestId('model-part')).toHaveCount(parts, { timeout: 60_000 });
  await idle(page);
}
/** Whether every kept result is whole: its sum is that of what is there, by the app's own code. */
const sound = (page: Page): Promise<string> => page.evaluate(async (from) => {
  const { sumOf } = await import(/* @vite-ignore */ from) as typeof import('../../../packages/persistence/src/results'), b = (navigator as unknown as { storageBuckets?: Room }).storageBuckets;
  const f = b ? (await b.open('split-results', { durability: 'relaxed', persisted: false })).indexedDB : indexedDB;
  const db = await new Promise<IDBDatabase>((ok, no) => { const r = f.open('charm-studio-split-results', 1); r.onupgradeneeded = () => { for (const s of ['cards', 'data']) r.result.createObjectStore(s, { keyPath: 'key' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  try {
    const all = <T>(s: string): Promise<T[]> => new Promise((ok, no) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result as T[]); r.onerror = () => no(r.error); });
    const [cs, ds] = [await all<{ key: string; sum: string; kind: string }>('cards'), await all<{ key: string; value: unknown }>('data')];
    const bad = [...cs.filter((c) => { const d = ds.find((q) => q.key === c.key); return !d || sumOf(d.value) !== c.sum; }).map((c) => c.kind), ...ds.filter((d) => !cs.some((c) => c.key === d.key)).map(() => 'no card')];
    return bad.length ? `${bad.join(', ')} of ${cs.length} NOT WHOLE` : 'whole';
  } finally {
    db.close();
  }
}, SUMS);
type Harm = 'bit' | 'short' | 'no data' | 'no cards' | 'open' | 'other code';
/**
 * Harms everything that is kept. `bit`: one bit of the first list of numbers. `short`: that list three numbers shorter. `no data`, `no cards`:
 * one half of each is gone. `open`: the last triangle of each mesh is gone and the sum is put right for it, as only other code could do.
 * `other code`: under another name, as code of another version keeps it.
 */
const harm = (page: Page, how: Harm): Promise<number> => page.evaluate(async ([how, from]) => {
  const { sumOf } = await import(/* @vite-ignore */ from!) as typeof import('../../../packages/persistence/src/results'), b = (navigator as unknown as { storageBuckets?: Room }).storageBuckets;
  const f = b ? (await b.open('split-results', { durability: 'relaxed', persisted: false })).indexedDB : indexedDB;
  const db = await new Promise<IDBDatabase>((ok, no) => { const r = f.open('charm-studio-split-results', 1); r.onupgradeneeded = () => { for (const s of ['cards', 'data']) r.result.createObjectStore(s, { keyPath: 'key' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  type Mesh = { positions: Float32Array; indices: Uint32Array; source: Int32Array };
  const meshes = (v: unknown, out: Mesh[] = []): Mesh[] => {
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return out;
    const m = v as Partial<Mesh>;
    if (m.positions instanceof Float32Array && m.indices instanceof Uint32Array && m.source instanceof Int32Array) out.push(m as Mesh);
    for (const q of Object.values(v)) meshes(q, out);
    return out;
  };
  const first = (v: unknown): { in: Record<string, unknown>; name: string } | null => {
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return null;
    for (const [k, q] of Object.entries(v)) { if (q instanceof Float32Array && q.length > 3) return { in: v as Record<string, unknown>, name: k }; const deeper = first(q); if (deeper) return deeper; }
    return null;
  };
  try {
    const tx = db.transaction(['cards', 'data'], 'readwrite'), cs = tx.objectStore('cards'), ds = tx.objectStore('data'), done = new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = () => no(tx.error); });
    const all = <T>(s: IDBObjectStore): Promise<T[]> => new Promise((ok, no) => { const r = s.getAll(); r.onsuccess = () => ok(r.result as T[]); r.onerror = () => no(r.error); });
    const [cards, data] = [await all<{ key: string; sum: string; kind: string }>(cs), await all<{ key: string; value: unknown }>(ds)];
    let n = 0;
    if (how === 'no data') { ds.clear(); n = data.length; }
    else if (how === 'no cards') { cs.clear(); n = cards.length; }
    else for (const d of data) {
      const card = cards.find((c) => c.key === d.key)!;
      if (how === 'other code') { ds.delete(d.key); cs.delete(d.key); ds.put({ ...d, key: `${d.key}0` }); cs.put({ ...card, key: `${d.key}0` }); n++; continue; }
      if (how === 'open') {
        const list = meshes(d.value);
        if (!list.length) continue;
        for (const m of list) { m.indices = m.indices.slice(0, -3); m.source = m.source.slice(0, -1); }
        ds.put(d); cs.put({ ...card, sum: sumOf(d.value) }); n++; continue;
      }
      const at = first(d.value);
      if (!at) continue;
      const was = at.in[at.name] as Float32Array;
      if (how === 'short') at.in[at.name] = was.slice(0, -3);
      else new Uint8Array(was.buffer, was.byteOffset, was.byteLength)[5]! ^= 4;
      ds.put(d); n++;
    }
    await done;
    return n;
  } finally {
    db.close();
  }
}, [how, SUMS] as const);

test('a kept step that is damaged, cut short or of other code is worked out anew, and what is kept is whole again', async ({ page }) => {
  test.setTimeout(600_000);
  await start(page);
  await open(page);
  await cut(page);
  await keptAll(page);
  const before = await shown(page);
  await again(page);
  expect(await shown(page), 'from what is kept').toBe(before);
  for (const how of ['bit', 'short', 'no data', 'no cards', 'open', 'other code'] as const) {
    await keptAll(page);
    await page.waitForTimeout(500);
    const was = Math.max(...(await cards(page)).map((c) => c.used));
    expect(await harm(page, how), how).toBeGreaterThan(1);
    // With no card left the count begins anew: then every card that is there later is a new one.
    if (how === 'no cards') expect(await cards(page)).toEqual([]);
    const since = how === 'no cards' ? 0 : was;
    await again(page);
    expect(await shown(page), how).toBe(before);
    expect(await page.getByTestId('model-problem').count(), how).toBe(0);
    // What was harmed and is asked for goes: also the connectors of the step before, which Undo asks for.
    await page.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model; m.undoModel(); await m.quiet(); m.redoModel(); await m.quiet(); });
    expect(await shown(page), `${how}, undo and redo`).toBe(before);
    // Both cuts were made again and kept again, and nothing harmed is left.
    // Those under the name of other code stay where they are, unused.
    await keptAll(page, how === 'other code' ? 4 : 2);
    await expect.poll(async () => (await cards(page)).filter((c) => c.kind === 'step' && c.used > since).length, { message: how }).toBe(2);
    await expect.poll(() => sound(page), { message: how }).toBe('whole');
  }
});

test('the same file at another size, turned or with another connector never takes what was kept for the first', async ({ page, browser }) => {
  test.setTimeout(600_000);
  /** Sized, turned and cut in a browser that has nothing kept. */
  const alone = async (tall: number, turns: number, gapMm?: number): Promise<string> => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL: new URL(page.url()).origin }), fresh = await context.newPage();
    try {
      await start(fresh);
      await open(fresh);
      if (tall !== usual || turns !== turned) await size(fresh, tall, turns);
      await cut(fresh, 3, gapMm);
      return await shown(fresh);
    } finally {
      await context.close();
    }
  };
  const size = (p: Page, tall: number, turns: number): Promise<void> => p.evaluate(async ([tall, turns]) => {
    const from = '/src/split/model.ts', m = await import(/* @vite-ignore */ from) as Model;
    await m.resizeModel(tall!, turns!);
    await m.quiet();
  }, [tall, turns] as const);
  await start(page);
  await open(page);
  await cut(page);
  await keptAll(page);
  const first = await shown(page), seen = new Set([first]), [usual, turned] = await page.evaluate(async () => { const from = '/src/split/model.ts', m = await import(/* @vite-ignore */ from) as Model, s = m.useModel.getState(); return [s.tallMm, s.turns] as const; }), small = Math.round(0.8 * usual);
  /** The same file once more: a size is chosen before the first cut. */
  const once = async (tall: number, turns: number, gapMm?: number): Promise<void> => {
    await page.evaluate(async () => { const from = '/src/split/model.ts', m = await import(/* @vite-ignore */ from) as Model; m.closeModel(); });
    await open(page);
    if (tall !== usual || turns !== turned) await size(page, tall, turns);
    await cut(page, 3, gapMm);
  };
  for (const [name, tall, turns, gapMm] of [['smaller', small, turned, undefined], ['turned', usual, (turned + 1) % 4, undefined], ['smaller and turned', small, (turned + 2) % 4, undefined], ['another connector', usual, turned, 0.3]] as const) {
    await once(tall, turns, gapMm);
    const here = await shown(page);
    expect(here, name).toBe(await alone(tall, turns, gapMm));
    seen.add(here);
  }
  expect(seen.size, 'each is another').toBe(5);
  // And back at the first: as it was.
  await once(usual, turned, 0.15);
  expect(await shown(page)).toBe(first);
  expect(first).toBe(await alone(usual, turned));
});

test('two tabs with the same model, at the same time', async ({ page, context }) => {
  test.setTimeout(300_000);
  await start(page);
  await open(page);
  await cut(page);
  await keptAll(page);
  const before = await shown(page), other = await context.newPage();
  await start(other);
  // Both open it at once, then both make the same new cut at once.
  await Promise.all([again(page), (async () => { await other.getByTestId('kept-model').first().click(); await expect(other.getByTestId('model-part')).toHaveCount(3, { timeout: 60_000 }); await idle(other); })()]);
  expect([await shown(page), await shown(other)]).toEqual([before, before]);
  await Promise.all([cut(page, 4), cut(other, 4)]);
  const [a, b] = [await shown(page), await shown(other)];
  expect(a).toBe(b);
  expect(a).not.toBe(before);
  await keptAll(page, 3);
  expect(await sound(page)).toBe('whole');
  // One lets go of everything while the other opens it again.
  await Promise.all([again(other, 4), page.evaluate(async () => { const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'); for (let i = 0; i < 20; i++) { await splitResults.clear(); await new Promise((r) => setTimeout(r, 25)); } })]);
  expect(await shown(other)).toBe(a);
  expect(await other.getByTestId('model-problem').count()).toBe(0);
});

test('a page closed in the middle of a step, of keeping it, or of opening again', async ({ page, context }) => {
  test.setTimeout(600_000);
  await start(page);
  await open(page);
  await cut(page);
  const before = await shown(page);
  await page.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model; await m.modelLibrary.remove(m.useModel.getState().id!); });
  await expect.poll(async () => (await cards(page)).length).toBe(0);
  await page.close();
  // Closed so long after the cutting began, ms: in a cut, in the connectors, while they are kept.
  for (const after of [0, 60, 150, 300, 600, 1200, 2500, 6000]) {
    const one = await context.newPage();
    await start(one);
    await open(one);
    void cut(one).catch(() => undefined);
    await one.waitForTimeout(after);
    // What the page says is kept, at the moment it is closed.
    const said = await one.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model, s = m.useModel.getState(); return s.keeping || s.unsaved || !s.id ? 0 : s.now.cuts.length; });
    await one.close();
    const next = await context.newPage();
    await start(next);
    await expect(next.getByTestId('kept-model')).toHaveCount(1);
    const stored = await next.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model, [card] = await m.modelLibrary.list(); return ((await m.modelLibrary.open(card!.id))!.recipe as { cuts: unknown[] }).cuts.length; });
    console.log(`[closed] after ${after} ms: ${said} cuts said to be kept, ${stored} stored`);
    expect(stored, `nothing that was said to be kept is lost, closed after ${after} ms`).toBeGreaterThanOrEqual(said);
    await next.getByTestId('kept-model').first().click();
    // Every cut that was stored is there. A model that is not cut yet has no list of parts, and one that is cut has no size to choose.
    const opened = (): Promise<unknown> => next.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model, s = m.useModel.getState(); return [s.phase, s.busy, s.now.parts.length, s.now.cuts.length, s.rest.length]; });
    await expect.poll(opened, { timeout: 60_000 }).toEqual(['open', null, stored + 1, stored, 0]);
    await expect(next.getByTestId('model-part')).toHaveCount(stored ? stored + 1 : 0, { timeout: 60_000 });
    await cut(next);
    expect(await shown(next), `closed after ${after} ms`).toBe(before);
    expect(await sound(next), `closed after ${after} ms`).toBe('whole');
    expect(await next.getByTestId('model-problem').count()).toBe(0);
    // And closed while it opens again from what is kept.
    await keptAll(next);
    await next.reload();
    await next.getByTestId('tab-splitter').click();
    await next.getByTestId('kept-model').first().click();
    await next.waitForTimeout(after / 4);
    await next.close();
    const last = await context.newPage();
    await start(last);
    await last.getByTestId('kept-model').first().click();
    await expect(last.getByTestId('model-part')).toHaveCount(3, { timeout: 60_000 });
    await idle(last);
    expect(await shown(last), `opening closed after ${after / 4} ms`).toBe(before);
    expect(await sound(last)).toBe('whole');
    await last.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model; await m.modelLibrary.remove(m.useModel.getState().id!); });
    await expect.poll(async () => (await cards(last)).length).toBe(0);
    await last.close();
  }
});

test('the store is emptied, deleted or taken away while a model opens from it', async ({ page }) => {
  test.setTimeout(600_000);
  await start(page);
  await open(page);
  await cut(page);
  await keptAll(page);
  const before = await shown(page);
  const away = (how: 'clear' | 'delete' | 'bucket'): Promise<string> => page.evaluate(async (how) => {
    const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'), b = (navigator as unknown as { storageBuckets?: Room }).storageBuckets;
    if (how === 'clear') { await splitResults.clear(); return 'cleared'; }
    if (how === 'bucket' && b) { await b.delete('split-results'); return 'bucket deleted'; }
    const f = b ? (await b.open('split-results', { durability: 'relaxed', persisted: false })).indexedDB : indexedDB;
    return new Promise((ok) => { const r = f.deleteDatabase('charm-studio-split-results'); r.onsuccess = () => ok('deleted'); r.onerror = () => ok('not deleted'); r.onblocked = () => ok('blocked'); });
  }, how);
  for (const how of ['clear', 'delete', 'bucket'] as const) for (const after of [0, 40, 200]) {
    await keptAll(page);
    await page.reload();
    await page.getByTestId('tab-splitter').click();
    await page.getByTestId('kept-model').first().click();
    await page.waitForTimeout(after);
    const said = await away(how);
    expect(said, `${how} after ${after} ms`).not.toMatch(/blocked|not deleted/);
    await expect(page.getByTestId('model-part')).toHaveCount(3, { timeout: 60_000 });
    await idle(page);
    expect(await shown(page), `${how} after ${after} ms`).toBe(before);
    expect(await page.getByTestId('model-problem').count()).toBe(0);
    // Taken away once more with the model open: the next step is worked out and the parts are kept again.
    expect(await away(how)).not.toMatch(/blocked|not deleted/);
    await page.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model; m.undoModel(); await m.quiet(); m.redoModel(); await m.quiet(); });
    expect(await shown(page), `${how}, undo and redo`).toBe(before);
    await again(page);
    expect(await shown(page), `${how}, opened again`).toBe(before);
    expect(await sound(page)).toBe('whole');
  }
});

test('no room, or no store at all: nothing is kept, nothing is said, and the parts are the same', async ({ page, context }) => {
  test.setTimeout(600_000);
  await start(page);
  await open(page);
  await cut(page);
  await keptAll(page);
  const before = await shown(page), cdp = await context.newCDPSession(page), origin = new URL(page.url()).origin;
  // The browser gives this page no more than it holds now: every write that makes it larger is refused.
  const used = await page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: used + 4096 });
  await again(page);
  expect(await shown(page), 'read with no room').toBe(before);
  await cut(page, 4);
  const four = await shown(page);
  await page.waitForTimeout(4000);
  expect(await page.getByTestId('model-problem').count(), 'nothing is said').toBe(0);
  expect(await sound(page), 'with no room').toBe('whole');
  // The model itself was kept with its new cut: what was kept of its steps made room for it.
  await again(page, 4);
  expect(await shown(page), 'opened again with no room').toBe(four);
  expect(await page.getByTestId('model-problem').count()).toBe(0);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin });
  await cdp.detach();
  const alone = await context.browser()!.newContext({ storageState: { cookies: [], origins: [] }, baseURL: origin }), fresh = await alone.newPage();
  await start(fresh);
  await open(fresh);
  await cut(fresh, 4);
  expect(four, 'as with all the room').toBe(await shown(fresh));
  await alone.close();

  // The store refuses everything, in the worker that works the parts out and in the page.
  const refuse = `{ const no = () => { throw new DOMException('refused', 'SecurityError'); }; try { Object.defineProperty(globalThis.navigator, 'storageBuckets', { value: { open: async () => no(), delete: async () => no() }, configurable: true }); } catch {} const real = globalThis.indexedDB.open.bind(globalThis.indexedDB); globalThis.indexedDB.open = (name, ...a) => (name === 'charm-studio-split-results' ? no() : real(name, ...a)); }\n`;
  await page.route(/\/src\/split\/worker\.ts(\?|$)/, async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: refuse + (await r.text()) }); });
  await page.addInitScript(refuse);
  await again(page, 4);
  expect(await shown(page), 'with a store that refuses').toBe(four);
  await page.evaluate(async () => { const at = '/src/split/model.ts', m = await import(/* @vite-ignore */ at) as Model; m.undoModel(); await m.quiet(); m.redoModel(); await m.quiet(); });
  expect(await shown(page), 'undo and redo with a store that refuses').toBe(four);
  expect(await page.getByTestId('model-problem').count()).toBe(0);
});

test('a window that forgets and one that remembers both keep and give the same', async ({ page }) => {
  test.setTimeout(300_000);
  const room = (p: Page): Promise<string> => p.evaluate(async () => { const { quota = 0, usage = 0 } = await navigator.storage.estimate(); return `${(usage / 2 ** 20).toFixed(1)} MiB of ${(quota / 2 ** 30).toFixed(1)} GiB`; });
  // The pages of these tests are of a window that forgets (as a private one): nothing of it is on the disk.
  await start(page);
  await open(page);
  await cut(page);
  await keptAll(page);
  const before = await shown(page);
  console.log(`[room] a window that forgets: ${await room(page)}`);
  const folder = mkdtempSync(join(tmpdir(), 'charm-kept-')), own = await chromium.launchPersistentContext(folder, { channel: process.env.PW_CHANNEL ?? 'chrome', baseURL: new URL(page.url()).origin, viewport: { width: 1600, height: 900 } });
  try {
    const p = own.pages()[0] ?? await own.newPage();
    await start(p);
    await open(p);
    await cut(p);
    await keptAll(p);
    expect(await shown(p)).toBe(before);
    console.log(`[room] a window that remembers: ${await room(p)}`);
    await again(p);
    expect(await shown(p)).toBe(before);
    expect(await sound(p)).toBe('whole');
  } finally {
    await own.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

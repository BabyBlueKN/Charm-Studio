/** @vitest-environment node */
/** Nothing done to a split is lost without a question (audit of files, 2, 8 and 9): closed while it is still being kept, a list of parts that does not fit, and the choice of connector. In a whole window without a browser. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { boxMesh, browserHere, openWindow, type Win } from '../state/windows.testing';
import type { Recipe } from './recipe';

vi.setConfig({ testTimeout: 60_000 });
let asked: string[] = [], answer = false;
beforeEach(() => {
  browserHere();
  asked = [];
  answer = false;
  vi.stubGlobal('confirm', (text: string) => { asked.push(text); return answer; });
});

const { put } = IDBObjectStore.prototype, model = (w: Win) => w.model.useModel.getState(), until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 20_000, interval: 5 });
const rest = async (w: Win): Promise<void> => {
  await w.model.quiet();
  await w.model.keptId();
  await until(() => expect([model(w).busy, model(w).keeping]).toEqual([null, false]));
};
const file = (name: string, tall = 60) => { const m = boxMesh([[0, 0, 0]], 1); return new File([writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => v * [40, 20, tall][i % 3]!) }]).slice()], name); };
async function start(): Promise<Win> {
  const w = await openWindow();
  w.bar.goToTab('splitter');
  await w.model.openModelFile(file('Toy.stl'));
  await rest(w);
  return w;
}
/** One more cut through the largest part. `then` runs at once, while it is being kept. */
async function cut(w: Win, share: number, then?: () => unknown): Promise<void> {
  w.model.selectPart(model(w).now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key);
  w.model.aim([0, 0, 1], share);
  await until(() => expect(model(w).places?.length).toBeGreaterThan(0));
  await w.model.cutModel();
  if (then) await then(); else await rest(w);
}
const noRoom = (): void => { IDBObjectStore.prototype.put = () => { throw new DOMException('no room', 'QuotaExceededError'); }; }, room = (): void => { IDBObjectStore.prototype.put = put; };
const steps = async (w: Win, id: string): Promise<number> => ((await w.model.readKeptModel(id))!.recipe as Recipe).cuts.length;

describe('closed while the last change is still being kept', () => {
  it('asks when that fails, and the model stays with all its cuts, and the browser goes on asking too', async () => {
    const w = await start();
    await cut(w, 0.3);
    noRoom();
    try {
      await cut(w, 0.5, () => w.model.closeModel());
      await until(() => expect(asked).toHaveLength(1));
    } finally { room(); }
    expect(asked[0]).toContain('could not be kept');
    expect(model(w)).toMatchObject({ phase: 'open', keeping: false, unsaved: true });
    expect([model(w).now.cuts.length, w.outstanding.some((f) => f())]).toEqual([2, true]);
    // With room again the next change is kept with all before it.
    w.model.renamePart(model(w).now.parts[0]!.key, 'Foot');
    await rest(w);
    expect([await steps(w, model(w).id!), w.outstanding.some((f) => f())]).toEqual([2, false]);
  });
  it('closes without a question once it is kept, and opens again with every cut', async () => {
    const w = await start(), id = model(w).id!;
    await cut(w, 0.3);
    await cut(w, 0.5, () => w.model.closeModel());
    await until(() => expect(model(w).phase).toBe('none'));
    expect([asked, await steps(w, id)]).toEqual([[], 2]);
  });
  it('asks as well when another file is opened then', async () => {
    const w = await start();
    await cut(w, 0.3);
    noRoom();
    try { await cut(w, 0.5, () => w.model.openModelFile(file('Other.stl', 30))); } finally { room(); }
    expect([asked.length, model(w).name, model(w).now.cuts.length, model(w).unsaved]).toEqual([1, 'Toy', 2, true]);
  });
  it('opens the file that is chosen right after closing', async () => {
    const w = await start(), id = model(w).id!;
    await cut(w, 0.3);
    await cut(w, 0.5, () => { void w.model.closeModel(); return w.model.openModelFile(file('Other.stl', 30)); });
    await rest(w);
    expect([asked, model(w).phase, model(w).name, await steps(w, id)]).toEqual([[], 'open', 'Other', 2]);
  });
  it('asks when the file itself finds no room and was cut meanwhile', async () => {
    const w = await openWindow(), lib = w.model.modelLibrary;
    let fails = (): void => undefined;
    lib.add = () => new Promise((_, no) => { fails = () => no(new DOMException('no room', 'QuotaExceededError')); });
    w.bar.goToTab('splitter');
    await w.model.openModelFile(file('Toy.stl'));
    await until(() => expect(model(w).busy).toBeNull());
    await cut(w, 0.5, () => { void w.model.closeModel(); fails(); });
    await until(() => expect(asked).toHaveLength(1));
    expect([model(w).phase, model(w).now.cuts.length]).toEqual(['open', 1]);
  });
  it('does not wait for ever, asks only once, and does as told', async () => {
    const w = await start(), lib = w.model.modelLibrary, { splitterDefaults } = await import('@charm-studio/defaults');
    Object.assign(splitterDefaults, { keepWaitMs: 60 });
    lib.keep = () => new Promise(() => undefined);
    await cut(w, 0.5, () => Promise.all([w.model.closeModel(), w.model.closeModel()]));
    expect([asked.length, model(w).phase]).toEqual([1, 'open']);
    expect(asked[0]).toContain('not kept in this browser yet');
    answer = true;
    await w.model.closeModel();
    expect([asked.length, model(w).phase]).toEqual([2, 'none']);
  });
  it('is not asked about when the model is deleted from the list', async () => {
    const w = await start();
    noRoom();
    try { await cut(w, 0.5, () => w.model.closeDeleted()); } finally { room(); }
    expect([asked, model(w).phase]).toEqual([[], 'none']);
  });
});

/** The model as it is stored, with something else in its steps, opened again. */
async function openWith(w: Win, id: string, change: (r: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
  const kept = (await w.model.readKeptModel(id))!;
  await w.model.modelLibrary.keep(id, change(kept.recipe as unknown as Record<string, unknown>) as unknown as Recipe, {}, { rev: kept.rev });
  await w.model.closeModel();
  await w.model.openKeptModel(id);
  await rest(w);
}
const item = { id: 'p1', name: 'Hat', kind: 'plane', on: true, object: '', connector: 'auto', rgb: [1, 2, 3], plane: { normal: [0, 0, 1], point: [0, 0, 30] } };
const plan = { at: 0, part: '0', items: [item], straight: false, smoothed: 0, most: 12, plate: { widthMm: 256, depthMm: 256, heightMm: 256 } };
const said = (w: Win): string => w.app.useApp.getState().toasts.map((t) => t.text).join('\n');
const recipe = async (w: Win): Promise<Record<string, unknown>> => (await w.model.readKeptModel(model(w).id!))!.recipe as unknown as Record<string, unknown>;

describe('a list of parts that cannot be shown', () => {
  it('forgets the unreadable list once a new list is made and closed', async () => {
    const w = await start(), id = model(w).id!;
    await openWith(w, id, (r) => ({ ...r, plan: { ...plan, items: [{ ...item, connector: '?' }] } }));
    expect(model(w).planAside).toBeTruthy();
    const plate = { ...plan.plate, name: '' };
    w.inside.instead = { plan: { items: [], straight: false } };
    await w.model.planParts(12, plate);
    expect(model(w).planAside).toBeTruthy();
    w.inside.instead = { plan: { items: [{ ...item, chosen: true }], straight: false } };
    await w.model.planParts(12, plate);
    expect(model(w).plan?.items).toHaveLength(1);
    w.model.dropPlan();
    w.model.renamePart('0', '2');
    await rest(w);
    await w.model.closeModel();
    await w.model.openKeptModel(id);
    await rest(w);
    expect(model(w).planAside).toBeNull();
    expect((await recipe(w)).planAside).toBeUndefined();
  });
  it('that is of other steps stays stored, and it is said', async () => {
    const w = await start(), other = { ...plan, at: 1 };
    await openWith(w, model(w).id!, (r) => ({ ...r, plan: other }));
    expect(model(w).plan).toBeNull();
    expect(said(w)).toContain('does not fit');
    // Also after the next change is kept, and after that.
    w.model.renamePart('0', 'Toy one');
    await rest(w);
    expect((await recipe(w)).planAside).toMatchObject({ plan: other });
    await cut(w, 0.5);
    expect((await recipe(w)).planAside).toMatchObject({ plan: other });
    expect((await recipe(w)).plan).toBeUndefined();
  });
  it('that a newer version made comes back in that version, as long as the model is as it was', async () => {
    const { readRecipe } = await import('./recipe'), newer = { ...plan, items: [{ ...item, connector: 'magnet-ring' }] }, base = { version: 1, tallMm: 60, turns: 0, cuts: [], names: {} };
    const here = readRecipe({ ...base, plan: newer })!;
    expect(here.plan).toBeUndefined();
    expect(here.planAside).toMatchObject({ plan: newer });
    // The newer version can read it: stood in for by one that this version can.
    const there = (change: object) => readRecipe({ ...here, planAside: { ...here.planAside!, plan }, ...change })!;
    expect(there({})).toMatchObject({ plan: { items: [{ name: 'Hat' }] } });
    expect(there({}).planAside).toBeUndefined();
    // At another size, or cut otherwise, it would be somewhere else.
    for (const other of [{ tallMm: 90 }, { turns: 1 }]) { expect(there(other).plan).toBeUndefined(); expect(there(other).planAside).toMatchObject({ plan }); }
  });
  it('that fits is shown as before, with nothing beside it', async () => {
    const { readRecipe } = await import('./recipe'), r = readRecipe({ version: 1, tallMm: 60, turns: 0, cuts: [], names: {}, plan })!;
    expect([r.plan?.items.length, 'planAside' in r]).toEqual([1, false]);
    expect('planAside' in readRecipe({ version: 1, tallMm: 60, turns: 0, cuts: [], names: {} })!).toBe(false);
  });
});

it('the choice of connector for all is there again after opening, also when connectors were turned off', async () => {
  const w = await start(), id = model(w).id!;
  await cut(w, 0.5);
  w.model.setPegs({ on: true, all: 'pin' });
  w.model.setPegs({ on: false });
  await rest(w);
  await w.model.closeModel();
  await w.model.openKeptModel(id);
  await rest(w);
  expect(model(w).pegs).toMatchObject({ on: false, all: 'pin' });
  w.model.setPegs({ on: true });
  expect(model(w).pegs).toMatchObject({ on: true, all: 'pin' });
});

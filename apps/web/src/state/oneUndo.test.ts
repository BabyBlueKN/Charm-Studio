/** @vitest-environment node */
/** One Undo over both sides (W-82): a split somebody chose to keep stays, and Redo brings back what was done after a change made in Edit. In a whole window without a browser. */
import { beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { boxMesh, browserHere, openWindow, type Win } from './windows.testing';

vi.setConfig({ testTimeout: 120_000 });
beforeEach(() => browserHere());

const model = (w: Win) => w.model.useModel.getState();
const rest = async (w: Win): Promise<void> => {
  await new Promise((r) => setTimeout(r, 0));
  await w.shared.arrived();
  await w.model.quiet();
  await w.model.keptId();
  await vi.waitFor(() => expect([model(w).busy, model(w).keeping]).toEqual([null, false]), { timeout: 20_000, interval: 5 });
};
async function go(w: Win, tab: 'editor' | 'splitter', use?: boolean): Promise<void> {
  w.bar.goToTab(tab);
  const stop = w.shared.useShared.subscribe((s) => { if (s.ask) { asked++; if (use !== undefined) s.ask.answer(use); } });
  await rest(w);
  stop();
}
let asked = 0;
async function cut(w: Win, share: number): Promise<void> {
  const was = model(w).now.parts.length;
  w.model.selectPart(model(w).now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key);
  w.model.aim([0, 0, 1], share);
  await vi.waitFor(() => expect(model(w).places?.length).toBeGreaterThan(0), { timeout: 5_000, interval: 5 });
  await w.model.cutModel();
  await rest(w);
  expect(model(w).now.parts.length).toBeGreaterThan(was);
}
async function start(): Promise<Win> {
  asked = 0;
  const w = await openWindow(), m = boxMesh([[0, 0, 0]], 1);
  w.bar.goToTab('splitter');
  await w.model.openModelFile(new File([writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => v * [40, 20, 60][i % 3]!) }]).slice()], 'Toy.stl'));
  await rest(w);
  return w;
}
const box = (w: Win, x: number): string => w.doc.commands.addPrimitive(w.app.docStore, 'box', { offset: [x, 0, 0] });
/** How many shapes the design of the model has, whichever is on screen; and the volumes of the parts of the model. */
const shapes = (w: Win, project: string): number => w.tabs.openProjects().find((p) => p.id === project)!.rootIds.length;
const parts = (w: Win): number[] => model(w).now.parts.map((p) => Math.round(p.volumeMm3)).sort((a, b) => a - b);
const undo = async (w: Win): Promise<void> => { w.undo.undoOne(); await rest(w); };
const redo = async (w: Win): Promise<void> => { w.undo.redoOne(); await rest(w); };

it('a split that was kept stays when Undo and Redo go through all its steps, and so do the shapes added in Edit', async () => {
  const w = await start(), whole = parts(w);
  await cut(w, 0.4);
  const split = parts(w);
  await go(w, 'editor');
  const project = w.app.docStore.project.id;
  box(w, 100);
  box(w, 140);
  await go(w, 'splitter', false);
  expect([asked, parts(w), shapes(w, project)]).toEqual([1, split, 4]);
  await undo(w);
  expect([parts(w), shapes(w, project)]).toEqual([whole, 4]);
  await undo(w);
  expect([parts(w), shapes(w, project)]).toEqual([whole, 4]);
  await redo(w);
  await redo(w);
  expect([parts(w), shapes(w, project), asked]).toEqual([split, 4, 1]);
  // In Edit the steps are those of the shapes.
  await go(w, 'editor');
  expect(w.app.docStore.project.id).toBe(project);
  await undo(w);
  expect([shapes(w, project), model(w).now.parts.length]).toEqual([3, 2]);
});

it('Undo stays in Split when placement finishes on the way out of Edit', async () => {
  const w = await start(), side = await import('../split/side');
  await w.model.resizeModel(40, 0);
  await rest(w);
  await cut(w, 0.4);
  await go(w, 'editor');
  const store = w.app.docStore, project = store.project.id;
  box(w, 100);
  const id = box(w, 140);
  side.goToStep('cut');
  const stop = w.model.useModel.subscribe((s, was) => {
    if (s.phase === 'opening' && was.phase !== 'opening') side.firstStep();
  });
  const going = go(w, 'splitter', false);
  // The kernel finished after Split was pressed, before the design was set aside.
  w.doc.commands.makeRoom(store, [{ id, transform: { ...store.project.nodes[id]!.transform, position: [80, 0, 0] } }], undefined, { label: 'Place on the plate' });
  await going;
  await undo(w);
  stop();
  expect([side.useSide.getState().step, w.ui.placeNow(), model(w).now.parts.length, shapes(w, project), asked]).toEqual(['cut', 'splitter', 1, 4, 1]);
  expect(w.tabs.openProjects().find((p) => p.id === project)!.nodes[id]!.transform.position[0]).toBe(80);
  await redo(w);
  expect(model(w).now.parts).toHaveLength(2);
});

it('Undo past a change made in Edit, and Redo all the way: the cuts after it come back one by one', async () => {
  const w = await start(), whole = parts(w);
  await go(w, 'editor');
  box(w, 100);
  await go(w, 'splitter');
  const changed = parts(w);
  await cut(w, 0.3);
  const once = parts(w);
  await cut(w, 0.5);
  const twice = parts(w), states = [once, changed, whole];
  for (const s of states) { await undo(w); expect(parts(w)).toEqual(s); }
  for (const s of [changed, once, twice]) { await redo(w); expect(parts(w)).toEqual(s); }
  // And once more, now with a model that was opened again.
  for (const s of states) { await undo(w); expect(parts(w)).toEqual(s); }
  expect(asked).toBe(0);
});

it('the same after a new size given in Edit, with Undo pressed there', async () => {
  const w = await start(), small = parts(w);
  await go(w, 'editor');
  w.doc.commands.resize(w.app.docStore, w.app.docStore.project.rootIds[0]!, [1.5, 1.5, 1.5]);
  await go(w, 'splitter');
  const large = parts(w);
  expect(large[0]!).toBeGreaterThan(small[0]! * 3);
  await cut(w, 0.5);
  const split = parts(w);
  await go(w, 'editor');
  await undo(w);
  await undo(w);
  await go(w, 'splitter');
  expect(parts(w)).toEqual(small);
  await redo(w);
  expect(parts(w)).toEqual(large);
  await redo(w);
  expect(parts(w)).toEqual(split);
  expect(asked).toBe(0);
});

it('a new step ends what waited for Redo', async () => {
  const w = await start();
  await go(w, 'editor');
  box(w, 100);
  await go(w, 'splitter');
  await cut(w, 0.5);
  await undo(w);
  await undo(w);
  await cut(w, 0.2);
  const now = parts(w);
  await redo(w);
  expect(parts(w)).toEqual(now);
});

it('cuts that were given up do not come back with a later Redo', async () => {
  const w = await start();
  await go(w, 'editor');
  box(w, 100);
  await go(w, 'splitter');
  const changed = parts(w);
  await cut(w, 0.5);
  for (let i = 0; i < 2; i++) await undo(w);
  await redo(w);
  expect(parts(w)).toEqual(changed);
  // From here another way is taken, and taken back.
  await go(w, 'editor');
  box(w, 140);
  await go(w, 'splitter');
  const other = parts(w);
  await undo(w);
  expect(parts(w)).toEqual(changed);
  await redo(w);
  expect(parts(w)).toEqual(other);
});

it('on the Print page Undo and Redo are those of the tile it was opened from, also when the step was made in the other one', async () => {
  const w = await start(), whole = parts(w);
  await go(w, 'editor');
  const project = w.app.docStore.project.id;
  box(w, 100);
  await go(w, 'splitter');
  const both = parts(w);
  expect(shapes(w, project)).toBe(2);
  await cut(w, 0.4);
  w.bar.goToTab('print');
  await rest(w);
  await undo(w);
  expect(parts(w)).toEqual(both);
  await undo(w);
  expect([parts(w), shapes(w, project)]).toEqual([whole, 1]);
  await redo(w);
  expect([parts(w), shapes(w, project)]).toEqual([both, 2]);
  expect(w.ui.useUiMode.getState()).toMatchObject({ tab: 'print', from: 'splitter' });
});

it('Redo brings a shape added in Edit back after the cut that came before it', async () => {
  const w = await start(), whole = parts(w);
  await cut(w, 0.4);
  const split = parts(w);
  await go(w, 'editor');
  box(w, 100);
  await go(w, 'splitter', true);
  const changed = parts(w);
  for (const s of [split, whole]) { await undo(w); expect(parts(w)).toEqual(s); }
  for (const s of [split, changed]) { await redo(w); expect(parts(w)).toEqual(s); }
});

it('a look into Edit after a cut keeps the Undo of what was done there before it, in both tiles', async () => {
  const w = await start(), whole = parts(w);
  await go(w, 'editor');
  box(w, 100);
  await go(w, 'splitter');
  const changed = parts(w);
  await cut(w, 0.3);
  const split = parts(w);
  await go(w, 'editor');
  await go(w, 'splitter');
  for (const s of [changed, whole]) { await undo(w); expect(parts(w)).toEqual(s); }
  for (const s of [changed, split]) { await redo(w); expect(parts(w)).toEqual(s); }
  await go(w, 'editor');
  await undo(w);
  await undo(w);
  expect(w.app.docStore.project.rootIds.length).toBe(1);
  await go(w, 'splitter');
  expect([parts(w), asked]).toEqual([whole, 0]);
});

it('closing the only design in Edit closes its model too', async () => {
  const w = await start();
  await go(w, 'editor');
  const { active, tabs } = w.tabs.useTabs.getState();
  expect([w.tabs.rowOfTabs(tabs, 'editor').map((t) => t.key), w.shared.tabOfModel()]).toEqual([[active], active]);
  await w.shared.closeWithModel(active);
  await rest(w);
  expect([model(w).phase, w.app.docStore.project.rootIds.length]).toEqual(['none', 0]);
});

it('one piece taken from a kept split is the last step: Undo gives the split back, and not the change in Edit from before', async () => {
  const w = await start();
  await go(w, 'editor');
  const project = w.app.docStore.project.id;
  box(w, 100);
  await go(w, 'splitter', true);
  const largest = (): string => model(w).now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key, slice = async (part: string, z: number): Promise<void> => { await w.model.cutWith({ part, plane: { normal: [0, 0, 1], point: [0, 0, z] }, at: null }, 1, null); await rest(w); };
  const root = largest();
  await slice(root, 30);
  const low = model(w).now.parts.reduce((a, b) => (b.min[2] < a.min[2] ? b : a)).key;
  await slice(low, 12);
  await w.model.keepSplit();
  await rest(w);
  await undo(w);
  await slice(low, 20);
  const had = parts(w), [k] = model(w).splits, swaps = await w.model.swapsWith(k!.id);
  expect([model(w).past.length > 1, swaps.length > 0]).toEqual([true, true]);
  expect(await w.model.takeSwap(k!.id, swaps[0]!)).toBe(true);
  await rest(w);
  expect(parts(w)).not.toEqual(had);
  expect(shapes(w, project)).toBe(2);
  await undo(w);
  expect([parts(w), shapes(w, project)]).toEqual([had, 2]);
});

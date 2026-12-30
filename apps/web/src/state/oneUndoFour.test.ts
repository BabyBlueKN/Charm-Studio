/** @vitest-environment node */
/** One Undo, what a second reading of it found (W-82): other designs beside the model, the Cookie Cutter, the height in Prepare, and "Close the others". */
import { beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { boxMesh, browserHere, openWindow, type Win } from './windows.testing';

vi.setConfig({ testTimeout: 60_000 });
beforeEach(() => browserHere());
const model = (w: Win) => w.model.useModel.getState();
const rest = async (w: Win): Promise<void> => {
  await new Promise((r) => setTimeout(r, 0));
  await w.shared.arrived();
  await w.model.quiet();
  await w.model.keptId();
  await vi.waitFor(() => expect([model(w).busy, model(w).keeping, w.shared.useShared.getState().busy]).toEqual([null, false, null]), { timeout: 20_000, interval: 5 });
};
async function start(): Promise<Win> {
  const w = await openWindow(), m = boxMesh([[0, 0, 0]], 1);
  w.shared.useShared.subscribe((s) => s.ask?.answer(true));
  w.bar.goToTab('splitter');
  await w.model.openModelFile(new File([writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => v * [40, 20, 60][i % 3]!) }]).slice()], 'Toy.stl'));
  await rest(w);
  return w;
}
async function cut(w: Win, share: number): Promise<void> {
  w.model.selectPart(model(w).now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key);
  w.model.aim([0, 0, 1], share);
  await vi.waitFor(() => expect(model(w).places?.length).toBeGreaterThan(0), { timeout: 20_000, interval: 5 });
  await w.model.cutModel();
  await rest(w);
}
const go = async (w: Win, tab: 'editor' | 'splitter' | 'cookie'): Promise<void> => { w.bar.goToTab(tab); await rest(w); };
const undo = async (w: Win): Promise<void> => { w.undo.undoOne(); await rest(w); };
const redo = async (w: Win): Promise<void> => { w.undo.redoOne(); await rest(w); };
const box = (w: Win, x = 100): string => w.doc.commands.addPrimitive(w.app.docStore, 'box', { offset: [x, 0, 0] });
const tall = (w: Win): number => Math.round(model(w).tallMm);

it('a change in another design leaves the Redo of this one', async () => {
  const w = await start();
  await cut(w, 0.4);
  await go(w, 'editor');
  const a = w.tabs.useTabs.getState().active, shapes = () => w.app.docStore.project.rootIds.length;
  expect(shapes()).toBe(2);
  await undo(w);
  expect(shapes()).toBe(1);
  w.actions.newProject();
  await rest(w);
  expect(w.tabs.useTabs.getState().active).not.toBe(a);
  box(w);
  await rest(w);
  await w.tabs.showTab(a);
  await rest(w);
  expect(shapes()).toBe(1);
  await redo(w);
  expect(shapes()).toBe(2);
});

it('says it when the model of another design takes the place of one that still has steps for Redo, and only then', async () => {
  const w = await start(), told = (): string[] => w.app.useApp.getState().toasts.map((t) => t.text).filter((t) => t.includes('can no longer be made again with Redo')), m = boxMesh([[0, 0, 0]], 1);
  const open = async (tab: number): Promise<void> => { await go(w, 'editor'); await w.tabs.showTab(tab); await go(w, 'splitter'); }, now = () => w.tabs.useTabs.getState().active;
  await cut(w, 0.4);
  await go(w, 'editor');
  const toy = now();
  await go(w, 'splitter');
  await w.model.openModelFile(new File([writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => v * [30, 30, 50][i % 3]!) }]).slice()], 'Post.stl'));
  await rest(w);
  await cut(w, 0.4);
  await cut(w, 0.7);
  await go(w, 'editor');
  const post = now();
  expect(post).not.toBe(toy);
  // Nothing waits for Redo, so nothing is said.
  await open(toy);
  expect([model(w).name, model(w).now.parts.length]).toEqual(['Toy', 2]);
  await open(post);
  expect([model(w).name, model(w).now.parts.length, told()]).toEqual(['Post', 3, []]);
  await undo(w);
  // A look into Edit takes nobody's place.
  await go(w, 'editor');
  await go(w, 'splitter');
  expect([model(w).now.parts.length, model(w).future.length, told()]).toEqual([2, 1, []]);
  await open(toy);
  expect(told()).toHaveLength(1);
  expect(told()[0]).toMatch(/“Post”.*“Toy”/);
  // What it says is so: all else is there.
  await open(post);
  expect([model(w).name, model(w).now.parts.length, model(w).future.length, told().length]).toEqual(['Post', 2, 0, 1]);
});

it('Undo in the Cookie Cutter never takes back a cut that is not on view', async () => {
  const w = await start();
  await cut(w, 0.4);
  await go(w, 'cookie');
  await undo(w);
  expect(model(w).now.parts).toHaveLength(2);
  await go(w, 'splitter');
  expect(model(w).now.parts).toHaveLength(2);
  await undo(w);
  expect(model(w).now.parts).toHaveLength(1);
});

it('a height in Prepare is a step of its own, with and without a look into Edit', async () => {
  for (const look of [false, true]) {
    const w = await start();
    if (look) { await go(w, 'editor'); await go(w, 'splitter'); }
    await w.model.resizeModel(90, 0);
    await rest(w);
    await w.model.resizeModel(120, 0);
    await rest(w);
    await cut(w, 0.4);
    await undo(w);
    expect([tall(w), model(w).now.parts.length]).toEqual([120, 1]);
    await undo(w);
    expect(tall(w)).toBe(90);
    await undo(w);
    expect(tall(w)).toBe(60);
    for (const [mm, parts] of [[90, 1], [120, 1], [120, 2]]) {
      await redo(w);
      expect([tall(w), model(w).now.parts.length]).toEqual([mm, parts]);
    }
  }
});

it('a turn in Prepare is taken back too, and a height is kept beside what is done in Edit', async () => {
  const w = await start();
  await w.model.resizeModel(40, 1);
  await rest(w);
  await undo(w);
  expect([tall(w), model(w).turns]).toEqual([60, 0]);
  await w.model.resizeModel(90, 0);
  await rest(w);
  await go(w, 'editor');
  w.doc.commands.resize(w.app.docStore, w.app.docStore.project.rootIds[0]!, [2, 2, 2]);
  await go(w, 'splitter');
  expect(tall(w)).toBe(180);
  await w.model.resizeModel(100, 0);
  await rest(w);
  for (const mm of [180, 90, 60]) { await undo(w); expect(tall(w)).toBe(mm); }
  for (const mm of [90, 180, 100]) { await redo(w); expect(tall(w)).toBe(mm); }
});

it('Close the others closes the model that belongs to one of them, or stands beside them', async () => {
  for (const place of ['editor', 'splitter'] as const) {
    const w = await start();
    await cut(w, 0.4);
    await go(w, 'editor');
    const a = w.tabs.useTabs.getState().active;
    w.actions.newProject();
    box(w);
    await rest(w);
    const b = w.tabs.useTabs.getState().active;
    await w.tabs.showTab(a);
    await go(w, place);
    // In the other tiles the model is the entry, and its design is not in the row.
    await w.shared.closeOthers(b, place === 'editor' ? [a] : []);
    await rest(w);
    expect([model(w).phase, w.tabs.useTabs.getState().tabs.filter((t) => t.spaces.includes('editor')).map((t) => t.key), w.app.docStore.project.rootIds.length], place).toEqual(['none', [b], 1]);
  }
});

it('Close the others leaves the model of the design that is kept', async () => {
  const w = await start();
  await go(w, 'editor');
  const a = w.tabs.useTabs.getState().active;
  w.actions.newProject();
  box(w);
  await rest(w);
  const b = w.tabs.useTabs.getState().active;
  await w.shared.closeOthers(a, [b]);
  await rest(w);
  expect([model(w).phase, w.tabs.useTabs.getState().active]).toEqual(['open', a]);
});

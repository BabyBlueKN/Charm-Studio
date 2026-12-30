/** @vitest-environment node */
/**
 * A split that was kept (Compare) goes only when somebody deletes it. No Undo, Redo, new size, visit to Edit, closing or opening again makes the
 * list shorter, neither the one in view nor the one that is stored. In whole windows without a browser. More ways: KEPT=1-200.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { writeBinaryStl } from '@charm-studio/io';
import { coatWhole } from '@charm-studio/mesh';
import type { FilamentCoat } from '../split/handPaint';
import { boxMesh, browserHere, openWindow, type Win } from './windows.testing';

vi.setConfig({ testTimeout: 120_000 });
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
  await vi.waitFor(() => expect(model(w).places?.length ?? 0).toBeGreaterThan(0), { timeout: 20_000, interval: 5 });
  await w.model.cutModel();
  await rest(w);
}
const undo = async (w: Win): Promise<void> => { w.undo.undoOne(); await rest(w); };
const redo = async (w: Win): Promise<void> => { w.undo.redoOne(); await rest(w); };
const sized = async (w: Win, mm: number): Promise<void> => { await w.model.resizeSplit(mm); await rest(w); };
const keepIt = async (w: Win): Promise<void> => { await w.model.keepSplit(); await rest(w); };
const go = async (w: Win, tab: 'editor' | 'splitter'): Promise<void> => { w.bar.goToTab(tab); await rest(w); };
const names = (w: Win): string[] => model(w).splits.map((k) => k.name);
/** Of all models that are stored. */
async function stored(w: Win): Promise<Map<string, { id: string; name: string }[]>> {
  const all = new Map<string, { id: string; name: string }[]>();
  for (const { id } of await w.model.modelLibrary.list()) all.set(id, ((await w.model.modelLibrary.open(id))?.recipe as { splits?: { id: string; name: string }[] } | undefined)?.splits ?? []);
  return all;
}
const storedNow = async (w: Win): Promise<string[]> => ((await stored(w)).get(model(w).id!) ?? []).map((k) => k.name);
const volumes = (w: Win): number[] => model(w).now.parts.map((p) => Math.round(p.volumeMm3)).sort((a, b) => a - b);

it('stays when the new size it was kept at is taken back, and can be used at either size', async () => {
  const w = await start();
  await cut(w, 0.4);
  const small = volumes(w);
  await sized(w, 90);
  const tall = volumes(w);
  await keepIt(w);
  expect(names(w)).toEqual(['Split 1']);
  await undo(w);
  expect([names(w), await storedNow(w)]).toEqual([['Split 1'], ['Split 1']]);
  // It is the split in view at this size, not a second one beside it.
  expect(w.model.isNow(model(w).splits[0]!)).toBe(true);
  await undo(w);
  await cut(w, 0.55);
  expect(volumes(w)).not.toEqual(small);
  expect(await w.model.takeSplit(model(w).splits[0]!.id)).toBe(true);
  await rest(w);
  expect(volumes(w)).toEqual(small);
  await sized(w, 90);
  expect([names(w)[0], volumes(w)]).toEqual(['Split 1', tall]);
});

it('comes back at the new size with Redo, with its new name, and stays away once it was deleted', async () => {
  const w = await start();
  await cut(w, 0.4);
  await keepIt(w);
  await sized(w, 90);
  await undo(w);
  w.model.renameSplit(model(w).splits[0]!.id, 'Low');
  await undo(w);
  await redo(w);
  await redo(w);
  expect([model(w).tallMm, names(w), model(w).splits[0]!.recipe.tallMm]).toEqual([90, ['Low'], 90]);
  expect(w.model.isNow(model(w).splits[0]!)).toBe(true);
  w.model.dropSplit(model(w).splits[0]!.id);
  await undo(w);
  expect([names(w), await storedNow(w)]).toEqual([[], []]);
});

it('stays when a taper for all joints is taken back', async () => {
  const w = await start();
  await cut(w, 0.4);
  await cut(w, 0.5);
  await w.model.taperAllJoints();
  await rest(w);
  await keepIt(w);
  await undo(w);
  expect([names(w), await storedNow(w)]).toEqual([['Split 1'], ['Split 1']]);
});

it('stays when a change made in Edit is taken back, which opens the split of then again', async () => {
  const w = await start();
  await cut(w, 0.4);
  await keepIt(w);
  await go(w, 'editor');
  await go(w, 'splitter');
  await undo(w);
  await cut(w, 0.6);
  await keepIt(w);
  await go(w, 'editor');
  w.doc.commands.resize(w.app.docStore, w.app.docStore.project.rootIds[0]!, [1.2, 1.2, 1.2]);
  await go(w, 'splitter');
  await undo(w);
  expect([names(w), await storedNow(w)]).toEqual([['Split 1', 'Split 2'], ['Split 1', 'Split 2']]);
});

it('stays when it was kept while a cut still waited for Redo, and one goes back over the height before it', async () => {
  const w = await start(), size = async (mm: number, turns = 0): Promise<void> => { await w.model.resizeModel(mm, turns); await rest(w); };
  await size(90);
  await cut(w, 0.4);
  await cut(w, 0.55);
  for (let i = 0; i < 3; i++) await undo(w);
  await redo(w);
  await redo(w);
  await keepIt(w);
  const tall = volumes(w);
  await undo(w);
  await undo(w);
  expect([model(w).tallMm, names(w), await storedNow(w), model(w).splits[0]!.recipe.tallMm]).toEqual([60, ['Split 1'], ['Split 1'], 60]);
  await size(70);
  expect([names(w), await storedNow(w), model(w).splits[0]!.recipe.tallMm]).toEqual([['Split 1'], ['Split 1'], 70]);
  await size(90);
  expect(await w.model.takeSplit(model(w).splits[0]!.id)).toBe(true);
  await rest(w);
  expect(volumes(w)).toEqual(tall);
  // Standing another way it waits as it is, and is there again when the model is.
  for (let i = 0; model(w).now.cuts.length && i < 9; i++) await undo(w);
  await size(90, 1);
  expect([names(w)[0], w.model.splitAway(model(w).splits[0]!) !== null]).toEqual(['Split 1', true]);
  await undo(w);
  expect([names(w)[0], w.model.splitAway(model(w).splits[0]!)]).toEqual(['Split 1', null]);
});

const lot = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
/** Goes on by lot, and after each step looks whether a kept split is gone from the list in view or from the store. */
async function walk(seed: number): Promise<string> {
  const r = lot(seed * 7919), w = await start(), way: string[] = [], known = new Map<string, Set<string>>();
  let seen = '', open: string | null = null, had: string[] = [];
  const look = async (): Promise<void> => {
    const now = await stored(w), s = model(w), ids = s.splits.map((k) => k.id);
    for (const [id, splits] of now) {
      const was = known.get(id) ?? new Set<string>(), gone = [...was].filter((k) => !splits.some((q) => q.id === k));
      if (gone.length) seen ||= `${way.join(', ')}: ${gone.length} gone from the store`;
      known.set(id, new Set(splits.map((k) => k.id)));
    }
    if (s.id === open && had.some((k) => !ids.includes(k))) seen ||= `${way.join(', ')}: gone from the list in view`;
    [open, had] = [s.id, ids];
  };
  for (let i = 0; i < 14 && !seen; i++) {
    const k = r(), s = model(w), split = s.now.parts.length > 1;
    if (k < 0.2) { if (!s.health?.ready || s.rest.length) continue; way.push('cut'); await cut(w, 0.3 + r() * 0.4); }
    else if (k < 0.36) { if (!split) continue; way.push('keep'); await keepIt(w); }
    else if (k < 0.5) { const mm = [45, 60, 90][Math.floor(r() * 3)]!; way.push(`${split ? 'split' : 'model'} ${mm} mm`); if (split) await w.model.resizeSplit(mm); else await w.model.resizeModel(mm, r() < 0.2 ? 1 - s.turns : s.turns); await rest(w); }
    else if (k < 0.74) { way.push('Undo'); await undo(w); }
    else if (k < 0.84) { way.push('Redo'); await redo(w); }
    else if (k < 0.9) { if (!s.splits.length) continue; way.push('take'); await w.model.takeSplit(s.splits[Math.floor(r() * s.splits.length)]!.id); await rest(w); }
    else if (k < 0.95) { way.push('Edit and back'); await go(w, 'editor'); if (r() < 0.6) { way.push('size there'); w.doc.commands.resize(w.app.docStore, w.app.docStore.project.rootIds[0]!, [1.2, 1.2, 1.2]); } await go(w, 'splitter'); }
    else { const { id } = s; if (!id) continue; way.push('close, open'); w.model.closeModel(); await rest(w); await w.model.openKeptModel(id); await rest(w); }
    await look();
  }
  return seen && `Way ${seed}: ${seen}`;
}
/** Paints the largest part by hand, and says which one that was. */
function painted(w: Win): string {
  const { key } = model(w).now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a));
  w.model.changePaint({ hand: { [key]: coatWhole<FilamentCoat>(12, { productId: 'p', colour: 'Red', hex: '#cc2222' }) } });
  return key;
}
const byHand = (w: Win): string[] => Object.keys(model(w).paint.hand ?? {});

it('keeps what was painted by hand when the new size it was kept at is taken back', async () => {
  const w = await start();
  await cut(w, 0.4);
  await sized(w, 90);
  const key = painted(w);
  await keepIt(w);
  await undo(w);
  await undo(w);
  expect(model(w).tallMm).not.toBe(90);
  expect(Object.keys(model(w).splits[0]!.recipe.paint?.hand ?? {})).toEqual([key]);
  expect(await w.model.takeSplit(model(w).splits[0]!.id)).toBe(true);
  await rest(w);
  expect(byHand(w)).toEqual([key]);
});

it('comes with what was painted by hand after the model was closed and opened', async () => {
  const w = await start();
  await cut(w, 0.4);
  const key = painted(w);
  await keepIt(w);
  await undo(w);
  await undo(w);
  await cut(w, 0.6);
  expect(byHand(w)).toEqual([]);
  const id = model(w).id!;
  w.model.closeModel();
  await rest(w);
  await w.model.openKeptModel(id);
  await rest(w);
  expect(await w.model.takeSplit(model(w).splits[0]!.id)).toBe(true);
  await rest(w);
  expect(byHand(w)).toEqual([key]);
});

it('goes on no way drawn by lot', async () => {
  // 29 lost one before the repair.
  const [from = 1, to = 8] = (process.env['KEPT'] ?? '').split('-').filter(Boolean).map(Number), wrong: string[] = [];
  for (const seed of [...Array.from({ length: to - from + 1 }, (_, i) => from + i), 29]) { const w = await walk(seed); if (w) wrong.push(w); }
  expect(wrong.join('\n')).toBe('');
}, 1_800_000);

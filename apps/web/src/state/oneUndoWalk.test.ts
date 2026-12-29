/** @vitest-environment node */
/**
 * One Undo over both sides (W-82), gone through in ways drawn by lot: between Edit and Split, with cuts, shapes, sizes, hidden parts, Undo and
 * Redo. The parts of each state are written down when it is seen first; whenever the walk is there again, they have to be the same. At its end
 * each walk goes all the way back and all the way on. In a whole window without a browser. More ways: WALK=1-140, and WALK_HIDE=101-160.
 */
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
  await vi.waitFor(() => expect([model(w).busy, model(w).keeping, w.shared.useShared.getState().busy]).toEqual([null, false, null]), { timeout: 20_000, interval: 5 });
};
const parts = (w: Win): string => model(w).now.parts.map((p) => Math.round(p.volumeMm3 / 10)).sort((a, b) => a - b).join(' ');
const lot = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

async function walk(seed: number, hides: boolean): Promise<void> {
  const r = lot(seed * 7919), w = await openWindow(), m = boxMesh([[0, 0, 0]], 1);
  w.bar.goToTab('splitter');
  await w.model.openModelFile(new File([writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => v * [40, 20, 60][i % 3]!) }]).slice()], 'Toy.stl'));
  await rest(w);
  // Asked whether the changed shape counts: always yes. With no, the two sides have steps of their own.
  w.shared.useShared.subscribe((s) => s.ask?.answer(true));
  const states: (string | null)[] = [parts(w)], way: string[] = [];
  let at = 0, tab = 'splitter' as 'editor' | 'splitter', x = 100;
  const step = (what: string): void => { way.push(what); states.splice(++at, states.length, null); };
  const look = (): void => {
    if (tab === 'splitter') expect(`${way.join(', ')}: state ${at} is ${parts(w)}`).toBe(`${way.join(', ')}: state ${at} is ${(states[at] ??= parts(w))}`);
  };
  const go = async (to: typeof tab): Promise<void> => { way.push(to === 'editor' ? 'to Edit' : 'to Split'); w.bar.goToTab((tab = to)); await rest(w); };
  const back = async (): Promise<void> => { at--; way.push('Undo'); w.undo.undoOne(); await rest(w); };
  const on = async (): Promise<void> => { at++; way.push('Redo'); w.undo.redoOne(); await rest(w); };
  for (let i = 0; i < 16; i++) {
    const k = r();
    if (k < 0.3) await go(tab === 'editor' ? 'splitter' : 'editor');
    else if (k < 0.55) { if (!at) continue; await back(); }
    else if (k < 0.75) { if (at === states.length - 1) continue; await on(); }
    else if (tab === 'editor') {
      const p = w.app.docStore.project, seen = p.rootIds.filter((id) => p.nodes[id]!.visible);
      if (hides && r() < 0.5 && seen.length > 1) {
        const id = seen[Math.floor(r() * seen.length)]!;
        w.app.docStore.transact('Hide', (d) => { d.nodes[id]!.visible = false; });
        step('hide');
      } else if (r() < 0.3) { w.doc.commands.resize(w.app.docStore, p.rootIds[0]!, [1.2, 1.2, 1.2]); step('size'); }
      else { w.doc.commands.addPrimitive(w.app.docStore, 'box', { offset: [(x += 40), 0, 0] }); step('box'); }
      await rest(w);
    } else {
      const was = model(w).now.parts.length;
      w.model.selectPart(model(w).now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key);
      w.model.aim([0, 0, 1], 0.3 + r() * 0.4);
      await vi.waitFor(() => expect(model(w).places?.length, 'a place to cut').toBeGreaterThan(0), { timeout: 5_000, interval: 5 });
      await w.model.cutModel();
      await rest(w);
      if (model(w).now.parts.length > was) step('cut');
    }
    look();
  }
  if (tab === 'editor') { await go('splitter'); look(); }
  while (at) { await back(); look(); }
  while (at < states.length - 1) { await on(); look(); }
}
const ways = (from: string | undefined, usual: number[]): number[] => {
  const [a, b] = (from ?? '').split('-').map(Number);
  return a ? Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i) : usual;
};
// Those that went wrong once, and a few others.
it.each(ways(process.env['WALK'], [5, 12, 18, 41, 42, 56, 75]))('way %i: every state comes back with Undo and Redo', (seed) => walk(seed, false));
it.each(ways(process.env['WALK_HIDE'], [113, 122, 153]))('way %i, with parts hidden in Edit: every state comes back', (seed) => walk(seed, true));

/** @vitest-environment node */
/**
 * One Undo in many ways drawn by lot (W-82): cuts, heights and turns in Prepare, shapes and sizes in Edit, other designs beside the model, the
 * tabs, closing, Undo and Redo, also where there is nothing to take back. What is on view is written down for each state of each design when it is
 * seen first; whenever the way comes there again, it has to look the same, and what is not on view may never change. At its end each way goes all
 * the way back and all the way on. All ways in one window, with the short waits of the app left out. Others: MANY=1-2000.
 */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Project } from '@charm-studio/document';
import { writeBinaryStl } from '@charm-studio/io';
import { boxMesh, browserHere, openWindow, type Win } from './windows.testing';

vi.setConfig({ testTimeout: 600_000, hookTimeout: 60_000 });
const wait = globalThis.setTimeout, toy = boxMesh([[0, 0, 0]], 1);
const file = writeBinaryStl([{ ...toy, positions: toy.positions.map((v, i) => v * [40, 20, 60][i % 3]!) }]).slice();
let w: Win;
beforeAll(async () => {
  browserHere();
  vi.stubGlobal('setTimeout', Object.assign((f: () => void, ms = 0, ...more: unknown[]) => (wait as (...a: unknown[]) => unknown)(f, Math.min(ms, 1), ...more), wait));
  w = await openWindow();
  // Which parts can be joined takes three quarters of the time, and changes no step.
  w.inside.instead = { links: [] };
  // Asked whether the changed shape counts: always yes. With no, the two sides have steps of their own.
  w.shared.useShared.subscribe((s) => s.ask?.answer(true));
});
beforeEach(() => undefined);

const model = () => w.model.useModel.getState();
const place = () => w.ui.useUiMode.getState().tab;
const rest = async (): Promise<void> => {
  for (let quiet = 0, i = 0; quiet < 2; i++) {
    await new Promise((r) => setImmediate(r));
    await w.shared.arrived();
    await w.model.quiet();
    await w.model.keptId();
    const s = model();
    quiet = !s.busy && !s.keeping && s.phase !== 'opening' && !w.shared.useShared.getState().busy ? quiet + 1 : 0;
    if (i > 5000) throw new Error(`It does not come to rest: ${s.busy}`);
  }
};
const lot = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

const sizes = new Map<string, string>();
/** The shapes of a design: how large each is. */
const shapesOf = (p: Project): string => p.rootIds.map((id) => {
  const n = p.nodes[id]!;
  if (n.kind !== 'mesh') return `${n.kind} ${'params' in n ? JSON.stringify(n.params) : ''}`;
  if (!sizes.has(n.positions)) sizes.set(n.positions, w.doc.meshSize(n).map((v) => v.toFixed(1)).join('x'));
  return sizes.get(n.positions)!;
}).sort().join(' | ');
const partsNow = (): string => `${model().tallMm.toFixed(1)}/${model().turns}: ${model().now.parts.map((p) => p.max.map((v, k) => (v - p.min[k]!).toFixed(1)).join('x')).sort().join(' | ')}`;

/** What one works on: the model with its design, or a design of its own. */
interface Work { name: string; at: number; states: { split?: string; edit?: string; /** Made in Edit. */ inEdit?: boolean }[] }

async function walk(seed: number): Promise<void> {
  const r = lot(seed * 7919), way: string[] = [], toyWork: Work = { name: 'Toy', at: 0, states: [{}] }, others = new Map<string, Work>();
  const tabs = () => w.tabs.useTabs.getState(), design = () => w.app.docStore.project;
  w.bar.goToTab('splitter');
  await w.model.openModelFile(new File([file], 'Toy.stl'));
  // Connectors are worked out after each cut, which takes most of the time and changes no step.
  w.model.useModel.setState((s) => ({ pegs: { ...s.pegs, on: false } }));
  await rest();
  let closed = false;
  /** The work that is on view, and on which side. */
  const seen = (): { work: Work; side: 'split' | 'edit' } => {
    if (place() === 'splitter' && w.model.modelInView()) return { work: toyWork, side: 'split' };
    const own = w.shared.designOfModel();
    if (!closed && own && own.project === design().id) return { work: toyWork, side: 'edit' };
    let work = others.get(design().id);
    if (!work) others.set(design().id, (work = { name: `design ${others.size + 1}`, at: 0, states: [{}] }));
    return { work, side: 'edit' };
  };
  const look = (): void => {
    const { work, side } = seen(), now = side === 'split' ? partsNow() : shapesOf(design()), was = (work.states[work.at]![side] ??= now);
    if (now !== was) throw new Error(`Way ${seed}: ${way.join(', ')}.\n${work.name}, state ${work.at} of ${work.states.length - 1} in ${side}:\n  was ${was}\n  is  ${now}`);
    // Both sides of the model have the same parts; only what was changed in Edit is one new part in the other tiles.
    const { split, edit } = work.states[work.at]!, of = (t: string): string[] => t.replace(/^.*: /, '').split(' | ');
    if (work === toyWork && split && edit && !edit.includes('primitive')) {
      const a = of(split), b = of(edit), other = a.length !== b.length || a.join('x').split('x').map(Number).sort((p, q) => p - q).some((v, i) => Math.abs(v - b.join('x').split('x').map(Number).sort((p, q) => p - q)[i]!) > 0.15);
      if (other && !(work.states[work.at]!.inEdit && a.length === 1 && b.length > 1)) throw new Error(`Way ${seed}: ${way.join(', ')}.\nState ${work.at} of Toy:\n  in Split ${split}\n  in Edit  ${edit}`);
    }
    // What is not on view is as it was left.
    for (const [id, o] of others) if (o !== work) {
      const p = w.tabs.openProjects().find((q) => q.id === id), left = o.states[o.at]!.edit;
      if (p && left !== undefined && shapesOf(p) !== left) throw new Error(`Way ${seed}: ${way.join(', ')}.\n${o.name} changed while it was not on view.`);
    }
  };
  const step = (what: string): void => { const { work, side } = seen(); way.push(`${what} (${work.name})`); work.states.splice(++work.at, work.states.length, { inEdit: side === 'edit' || (what !== 'cut' && !!work.states[work.at - 1]!.inEdit) }); };
  const undo = async (on = false): Promise<void> => {
    const { work, side } = seen();
    way.push(on ? 'Redo' : 'Undo');
    // In Edit, where no cut is made again, the button says that they wait in the tile Split.
    const waits = side === 'edit' && work === toyWork && w.shared.cutsWait(on ? 'redo' : 'undo'), was = w.app.docStore.project;
    if (on) w.undo.redoOne(); else w.undo.undoOne();
    await rest();
    if (waits && was === w.app.docStore.project) return look();
    work.at = Math.max(0, Math.min(work.states.length - 1, work.at + (on ? 1 : -1)));
    look();
  };
  const go = async (to: 'editor' | 'splitter' | 'cookie'): Promise<void> => { way.push({ editor: 'to Edit', splitter: 'to Split', cookie: 'to Cookie Cutter' }[to]); w.bar.goToTab(to); await rest(); look(); };
  const show = async (key: number, what: string): Promise<void> => { way.push(what); await w.tabs.showTab(key); await rest(); look(); };
  look();
  for (let i = 0; i < 18; i++) {
    const k = r(), { side, work } = seen(), here = place();
    if (k < 0.2) { const to = (['editor', 'splitter', 'editor', 'splitter', 'cookie'] as const)[Math.floor(r() * 5)]!; if (to !== here) await go(to); }
    else if (k < 0.42) await undo();
    else if (k < 0.6) await undo(true);
    else if (k < 0.72 && here === 'editor') {
      // Another design: a new one, or one that is open.
      const own = w.shared.designOfModel(), open = w.tabs.rowOfTabs(tabs().tabs, 'editor').filter((t) => t.key !== tabs().active && (t.key === own?.tab || [...others.keys()].some((id) => w.tabs.openProjects().some((p) => p.id === id) && w.tabs.stepsOfTab(t.key) && names.get(t.key) === id)));
      names.set(tabs().active, design().id);
      if (open.length && r() < 0.7) await show(open[Math.floor(r() * open.length)]!.key, 'another design');
      else if (others.size < 4) { way.push('new design'); w.actions.newProject(); await rest(); names.set(tabs().active, design().id); look(); }
    } else if (k < 0.75 && here === 'editor' && work !== toyWork && tabs().tabs.length > 1) {
      // The steps of a design that the model came from go with it.
      const own = w.shared.designOfModel(), one = r() < 0.5 || w.shared.designsBeside('undo').length > 0;
      if (one || own?.tab === null || !own) { way.push(`close ${work.name}`); others.delete(design().id); await w.shared.closeWithModel(tabs().active); }
      else {
        // All but the one of the model.
        way.push('close the others');
        const row = w.tabs.rowOfTabs(tabs().tabs, 'editor').map((t) => t.key).filter((q) => q !== own.tab);
        others.clear();
        await w.shared.closeOthers(own.tab!, row);
      }
      await rest();
      if (model().phase !== 'open') throw new Error(`Way ${seed}: ${way.join(', ')}.\nThe model was closed with another design.`);
      look();
    } else if (side === 'split') {
      const { now, tallMm, turns } = model();
      if (!now.cuts.length && r() < 0.55) {
        const turn = r() < 0.25;
        await w.model.resizeModel(turn ? tallMm * 0.7 : tallMm * (r() < 0.5 ? 1.25 : 0.8), turn ? (turns + 1) % 4 : turns);
        await rest();
        step(turn ? 'turn' : 'height');
        // One that has faults in its surface is not cut: the page offers to put it right first.
      } else if (model().health?.ready) {
        w.model.selectPart(now.parts.reduce((a, b) => (b.volumeMm3 > a.volumeMm3 ? b : a)).key);
        w.model.aim([0, 0, 1], 0.3 + r() * 0.4);
        await rest();
        if (!model().places?.length) { w.model.cancelModel(); continue; }
        await w.model.cutModel();
        await rest();
        if (model().now.parts.length > now.parts.length) step('cut');
      }
      look();
    } else {
      const p = design();
      if (p.rootIds.length && r() < 0.35) { w.doc.commands.resize(w.app.docStore, p.rootIds[0]!, [1.2, 1.2, 1.2]); step('size'); }
      else { w.doc.commands.addPrimitive(w.app.docStore, 'box', { offset: [100 + 40 * i, 0, 0] }); step('box'); }
      await rest();
      look();
    }
  }
  if (place() !== 'splitter') await go('splitter');
  if (seen().work !== toyWork) { way.push('the model'); await w.bar.showOpenModel(); await rest(); look(); }
  const { work } = seen();
  while (work.at) await undo();
  while (work.at < work.states.length - 1) await undo(true);
  // Closed with its design, both are gone.
  if (r() < 0.5) {
    await go('editor');
    way.push('close Toy');
    closed = true;
    await w.shared.closeWithModel(tabs().active);
    await rest();
    if (model().phase !== 'none') throw new Error(`Way ${seed}: ${way.join(', ')}.\nThe model is still open.`);
  }
}
/** The design of each tab. */
const names = new Map<number, string>();
async function clear(): Promise<void> {
  w.model.closeModel();
  for (const place of ['cookie', 'editor'] as const) {
    w.bar.goToTab(place);
    await rest();
    for (const t of w.tabs.useTabs.getState().tabs) await w.tabs.closeTab(t.key);
    await rest();
  }
  names.clear();
}
/** Ways that were wrong once, each for another reason. */
const ONCE_WRONG = [395, 1370, 2043, 3133, 3404, 4247, 4290, 6265, 9735, 10577, 13684, 14922, 15397];
const [from = 1, to = 200] = (process.env['MANY'] ?? '').split('-').filter(Boolean).map(Number);
it(`ways ${from} to ${to}: what is on view is what belongs there, also after Undo and Redo`, async () => {
  const wrong: string[] = [], began = Date.now();
  for (const seed of [...Array.from({ length: to - from + 1 }, (_, i) => from + i), ...(process.env['MANY'] ? [] : ONCE_WRONG)]) {
    try { await walk(seed); } catch (e) { wrong.push(e instanceof Error ? (e.message.startsWith('Way') ? e.message : `Way ${seed}: ${e.stack}`) : String(e)); }
    await clear();
  }
  if (process.env['MANY']) console.log(`${to - from + 1} ways in ${((Date.now() - began) / 1000).toFixed(1)} s, ${wrong.length} wrong`);
  expect(wrong.slice(0, 40).join('\n\n')).toBe('');
});

/** "Position for me" for a design that is open in Edit: its parts are turned in the design itself, all in one step to undo. Cookie parts keep the side of their standard, and what is locked stays. */
import { create } from 'zustand';
import { mat4, type Vec3 } from '@charm-studio/core';
import { commands, type NodeId, type Project, type SceneNode, type Transform } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { runPrinting } from '../printing/printing';
import { docStore, kernel, resultsAreCurrent, useApp } from '../state/app';
import { rotationOnto, turnedDown } from '../state/wayUp';
import { designParts } from './designShapes';
import type { LaidPart } from './layAll';
import { laidParts, layRunner, putBack, type LayState } from './layRun';

/** With that side on the plate, over the middle it had before. */
export function laidTransform(t: Transform, down: Vec3, world: Float32Array): Transform {
  const next = turnedDown(t, down, world), r = rotationOnto(down, [0, 0, -1]), o = t.position, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], low = [Infinity, Infinity], high = [-Infinity, -Infinity];
  for (let i = 0; i < world.length; i += 3) {
    const p: Vec3 = [world[i]!, world[i + 1]!, world[i + 2]!], q = mat4.transformPoint(r, [p[0] - o[0], p[1] - o[1], p[2] - o[2]]);
    for (const k of [0, 1] as const) { lo[k] = Math.min(lo[k]!, p[k]); hi[k] = Math.max(hi[k]!, p[k]); low[k] = Math.min(low[k]!, q[k] + o[k]); high[k] = Math.max(high[k]!, q[k] + o[k]); }
  }
  const by = [0, 1].map((k) => (lo[k]! + hi[k]! - low[k]! - high[k]!) / 2);
  return { ...next, position: [next.position[0] + by[0]!, next.position[1] + by[1]!, next.position[2]] };
}
/** The parts it may turn. */
export const layable = (p: Project): SceneNode[] => designParts(p).nodes.filter((n) => !n.locked);

/** `of`: how each part stood, and its shape, when it was looked at. `from`: how those stood that were turned, before the first time. */
interface Laid { busy: LayState['busy']; problem: string | null; parts: readonly LaidPart[]; of: Readonly<Record<string, { transform: Transform; mesh: string | null | undefined }>>; from: Readonly<Record<string, Transform>> }
export const useDesignLay = create<Laid>(() => ({ busy: null, problem: null, parts: [], of: {}, from: {} }));
const set = useDesignLay.setState, runner = layRunner(), now = (): { project: Project; results: ReadonlyMap<NodeId, NodeResult> } => useApp.getState();
/** What still holds for the parts as they stand now. */
export const designLaid = ({ parts, of }: Pick<Laid, 'parts' | 'of'>, project: Project, results: ReadonlyMap<NodeId, NodeResult>): LaidPart[] =>
  parts.filter((p) => { const n = project.nodes[p.key], was = of[p.key]; return !!n && !!was && n.transform === was.transform && results.get(p.key)?.meshKey === was.mesh; });
export function stopDesignLay(): void { runner.stop(); set({ busy: null }); }
const say = (parts: readonly LaidPart[], from: Laid['from'], mesh: (key: string) => string | null | undefined): void => { const { nodes } = now().project; set({ busy: null, parts, from, of: Object.fromEntries(parts.flatMap((p) => { const n = nodes[p.key]; return n ? [[p.key, { transform: n.transform, mesh: mesh(p.key) }]] : []; })) }); };

export async function layDesign(keys: readonly string[]): Promise<void> {
  const { project, results } = now(), state = useDesignLay.getState(), before = designLaid(state, project, results), first = new Set(before.flatMap((p) => (p.turned ? [p.key] : [])));
  set({ busy: { done: 0, all: keys.length }, problem: null });
  try {
    if (!(await kernel.whenIdle()) || !resultsAreCurrent()) throw new Error('The parts are not ready yet. Try again in a moment.');
    const world = new Map<string, Float32Array>(), meshOf = new Map(keys.map((k) => [k, now().results.get(k)?.meshKey]));
    const found = await runner.look(keys, async (id) => {
      const [m] = await kernel.exportMeshes(project, [id]);
      if (!m) return null;
      const positions = Float32Array.from(m.positions);
      world.set(id, positions);
      return { positions, indices: Uint32Array.from(m.indices) };
    }, (done) => set({ busy: { done, all: keys.length } }));
    if (!found) return;
    // What was changed meanwhile is another shape than the one that was looked at.
    if (now().project !== project) { set({ busy: null, problem: 'The design was changed while its parts were looked at. Press it once more.' }); return; }
    const turned = [...found].filter(([, p]) => p.turned), from = Object.fromEntries(turned.map(([id]) => [id, (first.has(id) && state.from[id]) || project.nodes[id]!.transform]));
    if (turned.length && !(await runPrinting('Position for me', () => commands.setTransforms(docStore, turned.map(([id, p]) => ({ id, transform: laidTransform(project.nodes[id]!.transform, p.best.down, world.get(id)!) })), 'Position for me')))) { set({ busy: null }); return; }
    say(laidParts(keys, found, before), { ...state.from, ...from }, (k) => meshOf.get(k) ?? state.of[k]?.mesh);
  } catch (e) {
    set({ busy: null, problem: e instanceof Error ? e.message : String(e) });
  }
}
/** Those that were turned as they stood before. Without `keys` all but what is locked: that stays turned, and can be laid back once it is free. */
export async function layDesignBack(keys?: readonly string[]): Promise<void> {
  const { project, results } = now(), { from, of, ...state } = useDesignLay.getState(), list = designLaid({ ...state, of }, project, results), may = keys ?? layable(project).map((n) => n.id), back = list.filter((p) => p.turned && from[p.key] && may.includes(p.key)).map((p) => p.key);
  if (!back.length || !(await runPrinting('Position for me', () => commands.setTransforms(docStore, back.map((id) => ({ id, transform: from[id]! })), 'Lay it back')))) return;
  say(keys ? back.reduce<LaidPart[]>(putBack, list) : list.filter((p) => p.turned && !may.includes(p.key)), from, (k) => of[k]?.mesh);
}

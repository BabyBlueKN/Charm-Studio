/** Add and take away shapes on an opened 3D model (R4): the parts become one skin of triangles, each with the colour it had. */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4 } from '@charm-studio/core';
import { commands, worldMatrix, type MeshNode, type NodeId, type Project, type SceneNode } from '@charm-studio/document';
import type { JoinWay } from '@charm-studio/mesh';
import { docStore, kernel, resultsAreCurrent, staysHere, toast, useApp } from './app';
import type { JoinModelApi } from './joinModel.worker';
import type { JoinDone, JoinPart } from './joinWork';
import { didNotWork, partsNotReady } from './wording';

/** On while the parts are joined: a large model takes some seconds. */
export const useJoining = create<{ way: JoinWay | null }>(() => ({ way: null }));
const WORDS: Record<JoinWay, { name: string; done: string }> = {
  join: { name: 'Join', done: 'Joined into one model.' },
  cut: { name: 'Cut out', done: 'Cut out of the model.' },
  keep: { name: 'Keep the overlap', done: 'Only the part they shared is left.' },
};

/** The opened model the others are joined with: the one chosen first. */
export const modelIn = (p: Project, ids: readonly NodeId[]): MeshNode | null => ids.map((id) => p.nodes[id]).find((n): n is MeshNode => n?.kind === 'mesh') ?? null;

/** The parts as they go to the worker. Nothing of the size of a model is worked on here: that would hold up the page. */
async function partsOf(p: Project, model: MeshNode, others: readonly SceneNode[], way: JoinWay): Promise<JoinPart[]> {
  const home = mat4.invertRigid(worldMatrix(p, model.id)), exact = others.filter((n) => n.kind !== 'mesh');
  // A hole or a hidden part is no part to export: here it is one.
  const nodes = { ...p.nodes, ...Object.fromEntries(exact.map((n) => [n.id, { ...n, role: 'solid' as const, visible: true }])) };
  const meshes = new Map(exact.length ? (await kernel.exportMeshes({ ...p, nodes }, exact.map((n) => n.id))).map((m) => [m.id, m]) : []);
  return [model, ...others].map((n): JoinPart => {
    const m = n.kind === 'mesh' ? n : meshes.get(n.id);
    if (!m) throw new Error(`"${n.name}" has no shape.`);
    return {
      name: n.name, hole: way === 'join' && n.role === 'hole', at: n === model ? null : [...(n.kind === 'mesh' ? mat4.multiply(home, worldMatrix(p, n.id)) : home)],
      skin: { positions: m.positions, indices: m.indices } as JoinPart['skin'], painted: { color: n.color, filamentId: n.filamentId, ...(n.kind === 'mesh' && n.paint && { paint: n.paint }) },
    };
  });
}

class Stopped extends Error {}
let stop: (() => void) | null = null;
/** Gives it up, whatever it is at. Nothing is changed. */
export const stopJoining = (): void => stop?.();

/** Joins the chosen parts with the opened model among them. True when it is done. */
export async function joinModel(ids: readonly NodeId[], way: JoinWay): Promise<boolean> {
  const { name, done } = WORDS[way], before = docStore.project, model = modelIn(before, ids), others = ids.flatMap((id) => (id !== model?.id && before.nodes[id]) || []);
  if (!model || !others.length || useJoining.getState().way) return false;
  const here = staysHere(name), worker = new Worker(new URL('./joinModel.worker.ts', import.meta.url), { type: 'module', name: 'join-model' });
  useJoining.setState({ way });
  // Everything that is waited for ends with it: the page is free again at once.
  const ended = new Promise<never>((_, reject) => { stop = () => reject(new Stopped()); worker.onerror = (e) => reject(new Error(e.message || 'The shapes could not be worked out.')); }), or = <T>(work: Promise<T>): Promise<T> => Promise.race([work, ended]);
  ended.catch(() => undefined);
  try {
    const ok = await or(kernel.whenIdle());
    if (!here()) return false;
    if (!ok || !resultsAreCurrent()) { toast(partsNotReady(name, kernel.lastError), 'error', 7000); return false; }
    const r = await or(partsOf(before, model, others, way).then(async (parts): Promise<JoinDone | { why: string }> => Comlink.wrap<JoinModelApi>(worker).join(parts, way, before.printing.filaments[0]?.id ?? null)));
    if (!here()) return false;
    if ('why' in r) { toast(r.why, 'warning', 8000); return false; }
    if (docStore.project !== before) { toast('The design changed in the meantime. Please try again.', 'warning'); return false; }
    commands.joinModel(docStore, model.id, others.map((n) => n.id), r, name);
    useApp.setState({ selection: [model.id] });
    toast(`${done} Undo brings the parts back.`, 'success');
    return true;
  } catch (e) {
    if (e instanceof Stopped) toast('Stopped. Nothing was changed.', 'info');
    else toast(didNotWork(name, e), 'warning', 8000);
    return false;
  } finally {
    stop = null;
    worker.terminate();
    useJoining.setState({ way: null });
  }
}

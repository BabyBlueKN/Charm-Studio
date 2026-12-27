/** Add and take away shapes on an opened 3D model (R4): the parts become one skin of triangles, each with the colour it had. */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4 } from '@charm-studio/core';
import { commands, packed, triangles, worldMatrix, type MeshNode, type NodeId, type Project, type SceneNode } from '@charm-studio/document';
import type { JoinShape, JoinWay } from '@charm-studio/mesh';
import { docStore, kernel, resultsAreCurrent, staysHere, toast, useApp } from './app';
import type { JoinModelApi } from './joinModel.worker';
import { paintOf } from './joinPaint';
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

/** The shapes in the frame of the model, so that its own points stay as they are to the last bit. */
async function shapesOf(p: Project, model: MeshNode, others: readonly SceneNode[], way: JoinWay): Promise<JoinShape[]> {
  const home = mat4.invertRigid(worldMatrix(p, model.id)), exact = others.filter((n) => n.kind !== 'mesh');
  // A hole or a hidden part is no part to export: here it is one.
  const nodes = { ...p.nodes, ...Object.fromEntries(exact.map((n) => [n.id, { ...n, role: 'solid' as const, visible: true }])) };
  const meshes = exact.length ? new Map((await kernel.exportMeshes({ ...p, nodes }, exact.map((n) => n.id))).map((m) => [m.id, m])) : new Map<string, { positions: Float32Array; indices: Uint32Array }>();
  const moved = ({ positions, indices }: { positions: Float32Array; indices: Uint32Array }, m: ArrayLike<number>): { positions: Float32Array; indices: Uint32Array } => {
    const at = new Float32Array(positions.length), c = (k: number): number => m[k]!, turned = c(0) * (c(5) * c(10) - c(9) * c(6)) - c(4) * (c(1) * c(10) - c(9) * c(2)) + c(8) * (c(1) * c(6) - c(5) * c(2)) < 0;
    for (let i = 0; i < at.length; i += 3) for (let k = 0; k < 3; k++) at[i + k] = c(k) * positions[i]! + c(4 + k) * positions[i + 1]! + c(8 + k) * positions[i + 2]! + c(12 + k);
    // A mirrored frame turns every triangle over.
    return { positions: at, indices: turned ? indices.map((_, i) => indices[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]!) : indices };
  };
  return [model, ...others].map((n): JoinShape => {
    const hole = way === 'join' && n.role === 'hole', said = { name: n.name, ...(hole && { hole }) };
    if (n === model) return { ...triangles(model), ...said };
    if (n.kind === 'mesh') return { ...moved(triangles(n), mat4.multiply(home, worldMatrix(p, n.id))), ...said };
    const m = meshes.get(n.id);
    if (!m) throw new Error(`"${n.name}" has no shape.`);
    return { ...moved(m, home), ...said };
  });
}

/** Joins the chosen parts with the opened model among them. True when it is done. */
export async function joinModel(ids: readonly NodeId[], way: JoinWay): Promise<boolean> {
  const { name, done } = WORDS[way], before = docStore.project, model = modelIn(before, ids), others = ids.flatMap((id) => (id !== model?.id && before.nodes[id]) || []);
  if (!model || !others.length || useJoining.getState().way) return false;
  const here = staysHere(name), worker = new Worker(new URL('./joinModel.worker.ts', import.meta.url), { type: 'module', name: 'join-model' });
  useJoining.setState({ way });
  try {
    const ok = await kernel.whenIdle();
    if (!here()) return false;
    if (!ok || !resultsAreCurrent()) { toast(partsNotReady(name, kernel.lastError), 'error', 7000); return false; }
    const shapes = await shapesOf(before, model, others, way);
    const broke = new Promise<never>((_, reject) => { worker.onerror = (e) => reject(new Error(e.message || 'The shapes could not be worked out.')); });
    const r = await Promise.race([Comlink.wrap<JoinModelApi>(worker).join(shapes, way), broke]);
    if (!here()) return false;
    if ('why' in r) { toast(r.why, 'warning', 8000); return false; }
    if (docStore.project !== before) { toast('The design changed in the meantime. Please try again.', 'warning'); return false; }
    const { made } = r, paint = paintOf(made, [model, ...others], before.printing.filaments[0]?.id ?? null);
    commands.joinModel(docStore, model.id, others.map((n) => n.id), { positions: packed(made.positions), indices: packed(made.indices), ...(paint && { paint }) }, name);
    useApp.setState({ selection: [model.id] });
    toast(`${done} Undo brings the parts back.`, 'success');
    return true;
  } catch (e) {
    toast(didNotWork(name, e), 'warning', 8000);
    return false;
  } finally {
    worker.terminate();
    useJoining.setState({ way: null });
  }
}

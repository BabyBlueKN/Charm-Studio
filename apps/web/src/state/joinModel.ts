/** Add and take away shapes on an opened 3D model (R4): the parts become one skin of triangles, each with the colour it had. */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4 } from '@charm-studio/core';
import { commands, worldMatrix, type MeshNode, type NodeId, type Project, type SceneNode } from '@charm-studio/document';
import type { JoinWay } from '@charm-studio/mesh';
import { docStore, kernel, resultsAreCurrent, staysHere, toast, useApp } from './app';
import type { JoinModelApi } from './joinModel.worker';
import type { JoinDone, JoinPart, RoomDone } from './joinWork';
import { onePiece, roomWords, type RoomSaid } from './roomWords';
import { didNotWork, partsNotReady } from './wording';

/** On while the parts are joined: a large model takes some seconds. */
export const useJoining = create<{ way: JoinWay | 'room' | null; /** What came of the last room that was made, as long as the design is as it left it. */ said: (RoomSaid & { design: Project }) | null }>(() => ({ way: null, said: null }));
const WORDS: Record<JoinWay | 'room', { name: string; done: string }> = {
  room: { name: 'Make room', done: 'Made room.' },
  join: { name: 'Join', done: 'Joined into one model.' },
  cut: { name: 'Cut out', done: 'Cut out of the model.' },
  keep: { name: 'Keep the overlap', done: 'Only the part they shared is left.' },
};

/** The opened model the others are joined with: the one chosen first. */
export const modelIn = (p: Project, ids: readonly NodeId[]): MeshNode | null => ids.map((id) => p.nodes[id]).find((n): n is MeshNode => n?.kind === 'mesh') ?? null;

/** The parts as they go to the worker. Nothing of the size of a model is worked on here: that would hold up the page. */
async function partsOf(p: Project, model: MeshNode, others: readonly SceneNode[], way: JoinWay | 'room'): Promise<JoinPart[]> {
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

/** Works on the chosen parts beside the page. Null when it was stopped, could not be done, or the design is another one by now: then that is said already. */
async function beside<R extends object>(way: JoinWay | 'room', model: MeshNode, others: readonly SceneNode[], work: (api: Comlink.Remote<JoinModelApi>, parts: JoinPart[], first: string | null) => Promise<R | { why: string }>, refused: (r: R | { why: string }) => r is { why: string }, keep: (r: R) => void): Promise<boolean> {
  const { name } = WORDS[way], before = docStore.project;
  if (useJoining.getState().way) return false;
  const here = staysHere(name), worker = new Worker(new URL('./joinModel.worker.ts', import.meta.url), { type: 'module', name: 'join-model' });
  useJoining.setState({ way, said: null });
  // Everything that is waited for ends with it: the page is free again at once.
  const ended = new Promise<never>((_, reject) => { stop = () => reject(new Stopped()); worker.onerror = (e) => reject(new Error(e.message || 'The shapes could not be worked out.')); }), or = <T>(work: Promise<T>): Promise<T> => Promise.race([work, ended]);
  ended.catch(() => undefined);
  try {
    const ok = await or(kernel.whenIdle());
    if (!here()) return false;
    if (!ok || !resultsAreCurrent()) { toast(partsNotReady(name, kernel.lastError), 'error', 7000); return false; }
    const r = await or(partsOf(before, model, others, way).then((parts) => work(Comlink.wrap<JoinModelApi>(worker), parts, before.printing.filaments[0]?.id ?? null)));
    if (!here()) return false;
    if (refused(r)) { toast(r.why, 'warning', 8000); return false; }
    if (docStore.project !== before) { toast('The design changed in the meantime. Please try again.', 'warning'); return false; }
    keep(r);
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

/** Joins the chosen parts with the opened model among them. True when it is done. */
export async function joinModel(ids: readonly NodeId[], way: JoinWay): Promise<boolean> {
  const { name, done } = WORDS[way], p = docStore.project, model = modelIn(p, ids), others = ids.flatMap((id) => (id !== model?.id && p.nodes[id]) || []);
  if (!model || !others.length) return false;
  return beside<JoinDone>(way, model, others, (api, parts, first) => api.join(parts, way, first), (r): r is { why: string } => 'why' in r, (r) => {
    commands.joinModel(docStore, model.id, others.map((n) => n.id), r, name);
    useApp.setState({ selection: [model.id] });
    toast(`${done} Undo brings the parts back.`, 'success');
  });
}

/** Two chosen parts for which room can be made: the one picked first goes into the other, where that one is an opened model. */
export function roomPair(p: Project, ids: readonly NodeId[]): { goesIn: SceneNode; part: MeshNode; swaps: boolean } | null {
  const [a, b] = ids.map((id) => p.nodes[id]);
  if (ids.length !== 2 || !a || !b) return null;
  if (b.kind === 'mesh') return { goesIn: a, part: b, swaps: a.kind === 'mesh' };
  return a.kind === 'mesh' ? { goesIn: b, part: a, swaps: false } : null;
}
/** Makes room in one part for another that stands in it, with the gap of every joint. Only the first changes. True when it is done. */
export async function makeRoom(goesInId: NodeId, partId: NodeId): Promise<boolean> {
  const p = docStore.project, part = p.nodes[partId], goesIn = p.nodes[goesInId];
  if (part?.kind !== 'mesh' || !goesIn) return false;
  return beside<RoomDone>('room', part, [goesIn], (api, parts, first) => api.room(onePiece(parts), first), (r): r is { why: string; refused: true } => 'refused' in r, (r) => {
    commands.reshapeModel(docStore, part.id, r, WORDS.room.name);
    const said = roomWords(r, { part: part.name, goesIn: goesIn.name }, worldMatrix(p, part.id));
    useJoining.setState({ said: { ...said, design: docStore.project } });
    toast(said.caught || said.tight ? said.text : `“${part.name}” has room for “${goesIn.name}”. Undo takes it back.`, said.caught || said.tight ? 'warning' : 'success', said.caught || said.tight ? 8000 : undefined);
  });
}

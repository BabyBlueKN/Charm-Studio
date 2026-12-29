/** What changed on parts that both the 3D Editor and the 3D Splitter show: nothing, all of it turned or resized, or something else. */
import { quatFromEulerDeg, type Vec3 } from '@charm-studio/core';
import { meshSize, type MeshNode, type Project, type SceneNode } from '@charm-studio/document';
import { times, type Pose } from '../split/pose';

/**
 * A part as it was when both had the same. `key`: its name in the 3D Splitter. `mark`: its shape and colours, which both sides have; `own`:
 * what only the 3D Editor knows of it. A few letters each, never the triangles.
 */
export interface Sent { key: string; id: string; name: string; mark: string; own: string; size: Vec3; at: Vec3; /** Degrees, as it stood then. */ turn: Vec3; mirror: string }

const marks = new WeakMap<object, string>();
function sum(text: string, h = 0x811c9dc5): number {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h;
}
export const short = (text: string): string => (sum(text) >>> 0).toString(36);
/** The triangles of a mesh with the colours painted on them. Not its size: that is in `meshSize`. */
export function trianglesMark(n: MeshNode): string {
  let m = marks.get(n);
  if (!m) marks.set(n, (m = [n.positions.length, n.indices.length, short(n.indices), n.paint ? short(n.paint.of + n.paint.colours.map((c) => c.hex).join()) : ''].join('.')));
  return m;
}
/** For a part made in a worker, which has read it already. */
export const knownMark = (n: MeshNode, mark: string): void => void marks.set(n, mark);
/** The colour a part without painted triangles shows. */
export const colourOf = (n: SceneNode, p: Project): string => p.printing.filaments.find((f) => f.id === n.filamentId)?.hex ?? n.color;
function markOf(n: SceneNode, p: Project): string {
  if (n.kind === 'mesh') return n.paint ? trianglesMark(n) : `${trianglesMark(n)}${colourOf(n, p)}`;
  // An exact shape, such as a text on the model: everything of it and of what is in it, but where it stands.
  const parts: unknown[] = [], add = (id: string): void => { for (const c of Object.values(p.nodes)) if (c.parentId === id) { parts.push({ ...c, name: '' }); add(c.id); } };
  parts.push({ ...n, name: '', transform: { ...n.transform, position: 0 } }, colourOf(n, p));
  add(n.id);
  return `exact.${short(JSON.stringify(parts))}`;
}
const ownOf = (n: SceneNode): string => short(JSON.stringify([n.role, n.filamentId ?? null, n.kind === 'mesh' ? n.paint?.colours.map((c) => c.filamentId) : null]));
const mirrorOf = (n: SceneNode): string => n.transform.mirror.map((v) => (v ? 1 : 0)).join('');
/** A shape, a text or a group made in the 3D Editor: in the 3D Splitter it is triangles, so it can never come back as what it was. */
export const isExact = (s: Sent): boolean => s.mark.startsWith('exact.');
export const sentOf = (key: string, n: SceneNode, p: Project): Sent => ({
  key, id: n.id, name: n.name, mark: markOf(n, p), own: ownOf(n), mirror: mirrorOf(n), size: n.kind === 'mesh' ? ([...meshSize(n)] as Vec3) : [1, 1, 1], at: [...n.transform.position] as Vec3, turn: [...n.transform.rotation] as Vec3,
});

const rowsOf = (deg: Vec3): Pose => {
  const [x, y, z, w] = quatFromEulerDeg(deg);
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
};
/** From how it stood then to how it stands now: back out of the turn it had, stretched, and into the one it has. */
function turnOf(n: SceneNode, was: Sent): Pose {
  if (n.kind !== 'mesh') return SAME; // turned, it has another mark
  const now = meshSize(n), by = now.map((v, k) => (was.size[k]! > 0 ? v / was.size[k]! : 1)), r = rowsOf(n.transform.rotation as Vec3), old = rowsOf(was.turn);
  return times(r.map((v, i) => v * by[i % 3]!), old.map((_, i) => old[3 * (i % 3) + Math.floor(i / 3)]!));
}
const SAME: Pose = [1, 0, 0, 0, 1, 0, 0, 0, 1], near = (a: Pose, b: Pose): boolean => a.every((v, i) => Math.abs(v - b[i]!) < 2e-5);

export type Change = 'none' | 'other' | { pose: Pose };
/** `apart`: the parts of a split may lie anywhere in the 3D Editor. Holes, and hidden parts that were not there before, do not count: they never go along. */
export function changeOf(project: Project, sent: readonly Sent[], apart: boolean): Change {
  const known = new Set(sent.map((s) => s.id));
  if (project.rootIds.some((id) => !known.has(id) && project.nodes[id]!.visible && project.nodes[id]!.role !== 'hole')) return 'other';
  const nodes = sent.map((s) => project.nodes[s.id]);
  if (nodes.some((n, i) => !n || n.parentId !== null || n.role === 'hole' || mirrorOf(n) !== sent[i]!.mirror || markOf(n, project) !== sent[i]!.mark)) return 'other';
  const list = nodes as SceneNode[], turns = list.map((n, i) => turnOf(n, sent[i]!)), pose = turns[0]!;
  if (!turns.every((t) => near(t, pose))) return 'other';
  const same = near(pose, SAME);
  if (!(apart && same)) {
    // Together as before: each as far from the first as the change takes it.
    const [a, b] = [sent[0]!.at, list[0]!.transform.position];
    const off = list.some((n, i) => { const d = sent[i]!.at.map((v, k) => v - a[k]!); return [0, 1, 2].some((k) => Math.abs(pose[3 * k]! * d[0]! + pose[3 * k + 1]! * d[1]! + pose[3 * k + 2]! * d[2]! - (n.transform.position[k]! - b[k]!)) > 0.01); });
    if (off) return 'other';
  }
  return same ? 'none' : { pose };
}

/** Whether the parts can be replaced with nothing lost that was done to them in the 3D Editor: else its design has to stay. Where they were put and what they are called goes along (`placesOf`). */
export const untouched = (project: Project, sent: readonly Sent[], apart: boolean): boolean => changeOf(project, sent, apart) === 'none' && sent.every((s) => ownOf(project.nodes[s.id]!) === s.own);
/** How far each part of `keys` is from where it came: as far as the same part was moved in the 3D Editor. Null for a new part when the others were moved each on its own. */
export function placesOf(project: Project, sent: readonly Sent[], keys: readonly string[]): Vec3[] | null {
  const by = sent.map((s) => project.nodes[s.id]!.transform.position.map((v, k) => v - s.at[k]!) as Vec3);
  const all = by.every((v) => v.every((x, k) => Math.abs(x - by[0]![k]!) < 1e-6)) ? by[0]! : null;
  const out = keys.map((key) => all ?? by[sent.findIndex((s) => s.key === key)] ?? null);
  return out.every((v): v is Vec3 => v !== null) ? out : null;
}

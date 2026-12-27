/** What changed on parts that both the 3D Editor and the 3D Splitter show: nothing, all of it turned or resized, or something else. */
import { quatFromEulerDeg, type Vec3 } from '@charm-studio/core';
import { meshSize, type Project, type SceneNode } from '@charm-studio/document';
import { times, type Pose } from '../split/pose';

/** A part as it was when both had the same. `key`: its name in the 3D Splitter. */
export interface Sent { key: string; id: string; name: string; mark: string; size: Vec3; at: Vec3; /** Degrees, as it stood then. */ turn: Vec3 }

const marks = new WeakMap<object, string>();
function sum(text: string, h: number): number {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h;
}
/** The triangles and the colours of a part in a few letters. Not its size: that is in `meshSize`. */
export function markOf(n: SceneNode, all: Project['nodes'] = {}): string {
  let m = marks.get(n);
  if (!m && n.kind !== 'mesh') {
    // An exact shape, such as a text on the model: everything of it and of what is in it, but where it stands.
    const parts: unknown[] = [], add = (id: string): void => { for (const c of Object.values(all)) if (c.parentId === id) { parts.push({ ...c, name: '' }); add(c.id); } };
    parts.push({ ...n, name: '', transform: { ...n.transform, position: 0 } });
    add(n.id);
    return `exact.${(sum(JSON.stringify(parts), 0x811c9dc5) >>> 0).toString(36)}`;
  }
  if (!m && n.kind === 'mesh') marks.set(n, (m = [n.positions.length, n.indices.length, (sum(n.indices, 0x811c9dc5) >>> 0).toString(36), n.paint ? (sum(n.paint.of + n.paint.colours.map((c) => c.hex).join(), 0x811c9dc5) >>> 0).toString(36) : ''].join('.')));
  return m!;
}
export const sentOf = (key: string, n: SceneNode, mark = markOf(n), all?: Project['nodes']): Sent => ({ key, id: n.id, name: n.name, mark: all ? markOf(n, all) : mark, size: n.kind === 'mesh' ? ([...meshSize(n)] as Vec3) : [1, 1, 1], at: [...n.transform.position] as Vec3, turn: [...n.transform.rotation] as Vec3 });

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
/** `apart`: the parts of a split may lie anywhere in the 3D Editor. Hidden parts that were not there before do not count. */
export function changeOf(project: Project, sent: readonly Sent[], apart: boolean): Change {
  const known = new Set(sent.map((s) => s.id));
  if (project.rootIds.some((id) => !known.has(id) && project.nodes[id]!.visible)) return 'other';
  const nodes = sent.map((s) => project.nodes[s.id]);
  if (nodes.some((n, i) => !n || n.parentId !== null || (n.kind === 'mesh' && n.transform.mirror.some(Boolean)) || markOf(n, project.nodes) !== sent[i]!.mark)) return 'other';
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

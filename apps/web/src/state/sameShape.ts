/** What changed on parts that both the 3D Editor and the 3D Splitter show: nothing, all of it turned or resized, or something else. */
import { quatFromEulerDeg, type Vec3 } from '@charm-studio/core';
import { fromBase64, meshSize, packed, type MeshNode, type PaintedColour, type Project, type SceneNode } from '@charm-studio/document';
import { times, type Pose } from '../split/pose';

// Share immutable mesh data in memory. Symbol keys stay out of JSON and structured clones.
const original = Symbol('original');
type Original = Pick<MeshNode, 'positions' | 'indices' | 'paint'> & { mark: string };
/**
 * A shared part. The saved link keeps its Split key, connectivity and paint (mark), points (geometry)
 * and Edit settings (own) as short strings. Older links have no geometry fingerprint.
 */
export interface Sent { key: string; id: string; name: string; mark: string; own: string; size: Vec3; at: Vec3; /** Degrees, as it stood then. */ turn: Vec3; mirror: string; geometry?: string; /** Where its points lie on the whole (`spotsOf`), to know a new size after a reload. */ spots?: string; [original]?: Original }

const marks = new WeakMap<object, string>();
function sum(text: string, h = 0x811c9dc5): number {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h;
}
export const short = (text: string): string => (sum(text) >>> 0).toString(36);
/** Connectivity and paint. Point positions are checked separately. */
export function trianglesMark(n: MeshNode): string {
  let m = marks.get(n);
  if (!m) marks.set(n, (m = [n.positions.length, n.indices.length, short(n.indices), n.paint ? short(n.paint.of + n.paint.colours.map((c) => c.hex).join()) : ''].join('.')));
  return m;
}
/** For a part made in a worker, which has read it already. */
export const knownMark = (n: MeshNode, mark: string): void => void marks.set(n, mark);
const GROUPS = 32, spots = new WeakMap<object, string>(), floats = (text: string): Float32Array => new Float32Array(fromBase64(text).buffer);
/** The points in `GROUPS` groups, one place for each. Every point weighs differently, so that two that move against each other do not cancel out. */
function spotsOf(n: MeshNode): string {
  const known = spots.get(n);
  if (known !== undefined) return known;
  const at = floats(n.positions), points = at.length / 3, groups = Math.min(GROUPS, points), out = new Float32Array(3 * groups);
  for (let g = 0; g < groups; g++) {
    let all = 0, x = 0, y = 0, z = 0;
    for (let i = Math.floor((g * points) / groups), end = Math.floor(((g + 1) * points) / groups); i < end; i++) {
      const w = 1 + (Math.imul(i, 0x9e3779b1) >>> 0) / 2 ** 32;
      all += w; x += w * at[3 * i]!; y += w * at[3 * i + 1]!; z += w * at[3 * i + 2]!;
    }
    out.set([x / all, y / all, z / all], 3 * g);
  }
  const text = packed(out);
  spots.set(n, text);
  return text;
}
/** After a reload the points from before are gone. A part that only got a new size gives them back; anything else gives nothing. */
function beforeResize(n: MeshNode, was: Sent): Original | null {
  if (!was.spots || !was.size.every((v) => v > 0)) return null;
  const size = meshSize(n), by = size.map((v, k) => v / was.size[k]!), a = floats(was.spots), b = floats(spotsOf(n));
  if (a.length !== b.length || !by.every((v) => Number.isFinite(v) && v > 0)) return null;
  const reach = was.size.map((v, k) => { let most = v; for (let i = k; i < a.length; i += 3) most = Math.max(most, Math.abs(a[i]!)); return most; });
  if (a.some((v, i) => Math.abs(b[i]! / by[i % 3]! - v) > 3e-6 * reach[i % 3]!)) return null;
  return { ...snapshot(n), positions: packed(floats(n.positions).map((v, i) => v / by[i % 3]!)) };
}
const snapshot = (n: MeshNode): Original => ({ positions: n.positions, indices: n.indices, paint: n.paint, mark: trianglesMark(n) });
/** The colour a part without painted triangles shows. */
export const colourOf = (n: SceneNode, p: Project): string => p.printing.filaments.find((f) => f.id === n.filamentId)?.hex ?? n.color;
/** The catalog writes colors in capital letters, a painted part keeps them in small ones. */
const alike = (a: string, b: string | undefined): boolean => a.toLowerCase() === b?.toLowerCase();
/** As in Edit, an automatic match keeps the original color until the filament changes. */
export function paintedColours(n: MeshNode, p: Project): PaintedColour[] {
  return (n.paint?.colours ?? []).map((c) => {
    const hex = p.printing.filaments.find((f) => f.id === c.filamentId)?.hex;
    return hex && !alike(hex, c.near) && !alike(hex, c.hex) ? { ...c, hex } : c;
  });
}
function markOf(n: SceneNode, p: Project): string {
  if (n.kind === 'mesh') {
    const mark = trianglesMark(n), colours = paintedColours(n, p);
    if (!n.paint) return mark + colourOf(n, p);
    // Keep the saved mark when the original palette still applies. Only the small palette depends on the project.
    return colours.some((c, i) => c.hex !== n.paint!.colours[i]!.hex) ? mark + '.' + short(colours.map((c) => c.hex).join()) : mark;
  }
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
  ...(n.kind === 'mesh' && { geometry: short(n.positions), spots: spotsOf(n), [original]: snapshot(n) }),
  key, id: n.id, name: n.name, mark: markOf(n, p), own: ownOf(n), mirror: mirrorOf(n), size: n.kind === 'mesh' ? ([...meshSize(n)] as Vec3) : [1, 1, 1], at: [...n.transform.position] as Vec3, turn: [...n.transform.rotation] as Vec3,
});

const rowsOf = (deg: Vec3): Pose => {
  const [x, y, z, w] = quatFromEulerDeg(deg);
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
};
/** From how it stood then to how it stands now: back out of the turn it had, stretched, and into the one it has. */
function turnOf(n: SceneNode, was: Sent): Pose {
  if (n.kind !== 'mesh') return SAME; // turned, it has another mark
  const now = n.positions === was[original]?.positions ? was.size : meshSize(n);
  const by = now.map((v, k) => (was.size[k]! > 0 ? v / was.size[k]! : 1)), r = rowsOf(n.transform.rotation as Vec3), old = rowsOf(was.turn);
  return times(r.map((v, i) => v * by[i % 3]!), old.map((_, i) => old[3 * (i % 3) + Math.floor(i / 3)]!));
}
const SAME: Pose = [1, 0, 0, 0, 1, 0, 0, 0, 1], near = (a: Pose, b: Pose, by = 1e-12): boolean => a.every((v, i) => Math.abs(v - b[i]!) < by);
const limitMm = 0.01;

/** Check the proposed whole change in local coordinates, including any error in the part's placement. */
function follows(n: MeshNode, was: Sent, pose: Pose, offset: Vec3): boolean {
  const old = was[original]?.positions;
  if (!old) return false;
  const r = rowsOf(n.transform.rotation as Vec3), inv = r.map((_, i) => r[3 * (i % 3) + Math.floor(i / 3)]!);
  const local = times(times(inv, pose), rowsOf(was.turn));
  const sign = n.transform.mirror.map((m) => m ? -1 : 1);
  const by = local.map((v, i) => v * sign[i % 3]! * sign[Math.floor(i / 3)]!);
  const shift = sign.map((s, i) => s * (inv[i * 3]! * offset[0] + inv[i * 3 + 1]! * offset[1] + inv[i * 3 + 2]! * offset[2]));
  if (old === n.positions && near(by, SAME)) return Math.hypot(...shift) <= limitMm;
  const a = new Float32Array(fromBase64(old).buffer), b = new Float32Array(fromBase64(n.positions).buffer);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i]!, y = a[i + 1]!, z = a[i + 2]!;
    const dx = by[0]! * x + by[1]! * y + by[2]! * z + shift[0]! - b[i]!;
    const dy = by[3]! * x + by[4]! * y + by[5]! * z + shift[1]! - b[i + 1]!;
    const dz = by[6]! * x + by[7]! * y + by[8]! * z + shift[2]! - b[i + 2]!;
    if (!(dx * dx + dy * dy + dz * dz <= limitMm * limitMm)) return false;
  }
  return true;
}

export type Change = 'none' | 'other' | { pose: Pose };
/** A link from before the points were kept: it goes by the size one last time, as it did then, so that no design asks without a reason. */
const sameSize = (n: MeshNode, was: Sent): boolean => meshSize(n).every((v, k) => Math.abs(v - was.size[k]!) <= 1e-6 * Math.max(1, was.size[k]!));
/** Recover the reference before the first edit after reload, also when the part got a new size before it. */
export function rememberOriginals(project: Project, sent: readonly Sent[]): void {
  for (const was of sent) {
    const n = project.nodes[was.id];
    if (was[original] || n?.kind !== 'mesh') continue;
    const geometry = short(n.positions);
    if (was.geometry ? was.geometry === geometry : sameSize(n, was)) { was.geometry = geometry; was.spots ??= spotsOf(n); was[original] = snapshot(n); }
    else { const before = beforeResize(n, was); if (before) was[original] = before; }
  }
}
/** `apart`: the parts of a split may lie anywhere in the 3D Editor. Holes, and hidden parts that were not there before, do not count: they never go along. */
export function changeOf(project: Project, sent: readonly Sent[], apart: boolean): Change {
  const known = new Set(sent.map((s) => s.id));
  if (project.rootIds.some((id) => !known.has(id) && project.nodes[id]!.visible && project.nodes[id]!.role !== 'hole')) return 'other';
  const nodes = sent.map((s) => project.nodes[s.id]);
  if (!nodes.length) return 'other';
  rememberOriginals(project, sent);
  for (const [i, n] of nodes.entries()) {
    const was = sent[i]!, old = was[original];
    if (!n || n.parentId !== null || n.role === 'hole' || mirrorOf(n) !== was.mirror) return 'other';
    if (n.kind === 'mesh') {
      if (!old) return 'other';
      // Assigning or clearing a filament can leave the color unchanged. Older designs can have unresolved IDs.
      if (n.paint && ownOf(n) !== was.own && n.paint.colours.some((c) => c.filamentId === null || project.printing.filaments.some((f) => f.id === c.filamentId))) return 'other';
      if (old.indices === n.indices && old.paint === n.paint && old.positions.length === n.positions.length) knownMark(n, old.mark);
    }
    if (markOf(n, project) !== was.mark) return 'other';
  }
  const list = nodes as SceneNode[], pose = turnOf(list[0]!, sent[0]!);
  // A size or a turn that was put back leaves tiny rests in the numbers: what counts is where the points are.
  if (near(pose, SAME, 2e-5) && fits(list, sent, SAME, apart)) return 'none';
  return !near(pose, SAME) && fits(list, sent, pose, apart) ? { pose } : 'other';
}
/** Whether each part is where the whole change takes it. */
function fits(list: readonly SceneNode[], sent: readonly Sent[], pose: Pose, apart: boolean): boolean {
  const same = pose === SAME;
  const [a, b] = [sent[0]!.at, list[0]!.transform.position];
  for (const [i, n] of list.entries()) {
    const was = sent[i]!, d = was.at.map((v, k) => v - a[k]!);
    const offset = [0, 1, 2].map((k) => apart && same ? 0 : pose[3 * k]! * d[0]! + pose[3 * k + 1]! * d[1]! + pose[3 * k + 2]! * d[2]! - (n.transform.position[k]! - b[k]!)) as Vec3;
    if (n.kind === 'mesh' ? !follows(n, was, pose, offset) : !same || Math.hypot(...offset) > limitMm) return false;
  }
  return true;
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

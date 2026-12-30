/**
 * Solid plastic round what holds a thread (W-86, docs/design/MECHANICAL.md): round a metal insert, a printed thread and a hole a screw cuts its
 * thread into, whatever filling the rest of the part has. The zones follow from the holes, so nothing of them is kept in a design: they move,
 * turn, are copied and go away with their hole. A hole a screw only goes through has none: its head or nut presses on the closed layers there.
 */
import { mat4, vec3, type Mat4, type Vec3 } from '@charm-studio/core';
import { mechanicalDefaults as D, type HardwareSize } from '@charm-studio/defaults';
import { isFitting } from './fittings';
import { insertOf, type HoleChoice, type HoleNumbers } from './mechanical';
import { transformToMatrix } from './transform';
import type { NodeId, Project, SceneNode } from './types';

/** A round bar of solid plastic with the hole in its middle. */
export interface SolidZone {
  /** Where the hole begins, and the way out of the part. */
  at: Vec3;
  n: Vec3;
  holeMm: number;
  wideMm: number;
  /** How deep the hole is; null: through everything. */
  depthMm: number | null;
}

/** Null for a hole that holds no thread. */
export function solidRound(h: HoleChoice & HoleNumbers): Pick<SolidZone, 'holeMm' | 'wideMm' | 'depthMm'> | null {
  const S = D.solid, screw = Number(h.size.slice(1));
  if (h.type === 'insert') return { holeMm: h.holeMm, wideMm: Math.max(S.insertWide * insertOf(h.size as HardwareSize).outer, h.holeMm + 2 * insertOf(h.size as HardwareSize).wall), depthMm: h.depthMm };
  if (h.type === 'tapped') return { holeMm: h.holeMm, wideMm: h.holeMm + 2 * S.screwWall * screw, depthMm: h.depthMm };
  // Here the width of the hole is that of the bolt.
  return h.type === 'threaded' ? { holeMm: h.holeMm, wideMm: h.holeMm * (1 + 2 * S.screwWall), depthMm: h.depthMm } : null;
}

type Placed = { hole: HoleChoice & HoleNumbers; point: Vec3; normal: Vec3 };
/** The holes a node has itself, in its own coordinates. */
function ownHoles(n: SceneNode): Placed[] {
  const out: Placed[] = (n.features ?? []).flatMap((f) => (f.kind === 'hardware' && !f.suppressed ? [{ hole: f, point: f.point, normal: f.normal }] : []));
  // A text put on later changed the triangles, but the holes are where they were.
  if (n.kind === 'mesh') out.push(...(n.holes?.list ?? []).map((h) => ({ hole: h, point: h.point, normal: h.normal })));
  // The hole of a hinge is for a screw that goes through.
  if (n.kind === 'mechanical' && isFitting(n.part) && n.part.type !== 'hinge' && n.part.hole) out.push({ hole: n.part.hole, point: [0, 0, n.part.type === 'post' ? n.part.highMm : n.part.highMm + n.part.neckHighMm], normal: [0, 0, 1] });
  return out;
}
/** A printed nut is a threaded hole with little round it. */
const ownNut = (n: SceneNode): SolidZone[] => (n.kind === 'mechanical' && n.part.type === 'nut' ? [{ at: [0, 0, n.part.highMm], n: [0, 0, 1], holeMm: n.part.wideMm, wideMm: n.part.wideMm * (1 + 2 * D.solid.screwWall), depthMm: null }] : []);

/** Those of a part that is printed, with all that is joined in it, where it stands in the design. */
export function solidZones(p: Pick<Project, 'nodes'>, id: NodeId): SolidZone[] {
  const out: SolidZone[] = [], look = (nodes: Readonly<Record<NodeId, SceneNode>>, n: SceneNode | undefined, m: Mat4, seen: number): void => {
    // What is taken away from a part brings no plastic, so nothing in it can be solid.
    if (!n || n.role === 'hole' || seen > 100) return;
    const own = [...ownNut(n), ...(n.kind === 'mesh' ? n.solid ?? [] : []), ...ownHoles(n).flatMap(({ hole, point, normal }) => { const zone = solidRound(hole); return zone ? [{ ...zone, at: point, n: normal }] : []; })];
    for (const z of own) out.push({ ...z, at: mat4.transformPoint(m, z.at), n: vec3.normalize(mat4.transformDirection(m, z.n)) });
    const inside = (all: typeof nodes, ids: readonly NodeId[]): void => { for (const c of ids) if (all[c]) look(all, all[c], mat4.multiply(m, transformToMatrix(all[c].transform)), seen + 1); };
    if (n.kind === 'group') inside(nodes, n.childIds);
    // A part with a text on it is triangles, and keeps beside them what it was, with its holes.
    const was = n.kind === 'mesh' ? n.texts?.plain?.was : undefined;
    if (was?.length) look(Object.fromEntries(was.map((q) => [q.id, q])), was[0], m, seen + 1);
  };
  const n = p.nodes[id];
  if (n) look(p.nodes, n, transformToMatrix(n.transform), 0);
  return out;
}

/** In the coordinates of a part that stands in the design by itself. */
export function zonesIn(zones: readonly SolidZone[], n: Pick<SceneNode, 'transform'>): SolidZone[] {
  const m = mat4.invertRigid(transformToMatrix(n.transform));
  return zones.map((z) => ({ ...z, at: mat4.transformPoint(m, z.at), n: vec3.normalize(mat4.transformDirection(m, z.n)) }));
}
/** Those of a model that is made larger or smaller along its own directions. Its holes grew too, and so does the plastic round them. */
export function resizedZones(zones: readonly SolidZone[], f: Vec3): SolidZone[] {
  const by = Math.cbrt(f[0] * f[1] * f[2]);
  return zones.map((z) => ({ at: [z.at[0] * f[0], z.at[1] * f[1], z.at[2] * f[2]], n: vec3.normalize([z.n[0] / f[0], z.n[1] / f[1], z.n[2] / f[2]]), holeMm: z.holeMm * by, wideMm: z.wideMm * by, depthMm: z.depthMm === null ? null : z.depthMm * by }));
}
/** Whether what a file says about them can be used. */
export function soundZones(list: unknown): list is SolidZone[] {
  const ok = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, three = (v: unknown, most: number): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => ok(x, -most, most));
  return Array.isArray(list) && list.length > 0 && list.length <= 500 && list.every((z: SolidZone | null) => !!z && typeof z === 'object' && three(z.at, 1e6) && three(z.n, 1.001) && Math.abs(Math.hypot(...z.n) - 1) < 1e-3 && ok(z.holeMm, 0.01, 1e4) && ok(z.wideMm, z.holeMm, 1e4) && (z.depthMm === null || ok(z.depthMm, 0, 1e5)));
}

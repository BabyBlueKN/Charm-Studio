/**
 * Solid plastic round what holds a thread (W-86, docs/design/MECHANICAL.md): round a metal insert, a printed thread and a hole a screw cuts its
 * thread into, whatever filling the rest of the part has. The zones follow from the holes, so nothing of them is kept in a design: they move,
 * turn, are copied and go away with their hole. A hole a screw only goes through has none: its head or nut presses on the closed layers there.
 */
import { mat4, vec3, type Mat4, type Vec3 } from '@charm-studio/core';
import { gearDefaults, threadMm, mechanicalDefaults as D } from '@charm-studio/defaults';
import { isFitting } from './fittings';
import { insertOf, type HoleChoice, type HoleNumbers } from './mechanical';
import { onFace, type Skin } from './solidFace';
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
  if (h.type === 'insert') return { holeMm: h.holeMm, wideMm: Math.max(S.insertWide * insertOf(h.size, h.insertMm).outer, h.holeMm + 2 * insertOf(h.size, h.insertMm).wall), depthMm: h.depthMm };
  if (h.type === 'tapped') return { holeMm: h.holeMm, wideMm: h.holeMm + 2 * S.screwWall * screw, depthMm: h.depthMm };
  // Here the width of the hole is that of the bolt.
  return h.type === 'threaded' ? { holeMm: h.holeMm, wideMm: h.holeMm * (1 + 2 * S.screwWall), depthMm: h.depthMm } : null;
}

/** `put`: a hole that somebody put on a face, and that stays on it when the part gets another size. */
type Placed = { zone: SolidZone; put?: true };
const placed = (hole: HoleChoice & HoleNumbers, at: Vec3, n: Vec3): Placed[] => { const zone = solidRound(hole); return zone ? [{ zone: { ...zone, at, n } }] : []; };
/** What a node has itself, in its own coordinates. */
function ownPlaces(n: SceneNode): Placed[] {
  const out: Placed[] = [];
  if (n.kind === 'mechanical' && n.part.type === 'gear' && n.part.form === 'wheel' && n.part.screwMm > 0) {
    const p = n.part, r = p.holeMm / 2;
    const end = p.hole === 'flat' ? p.flatMm - r : p.hole === 'key' ? r + p.keyDeepMm : r;
    out.push({ zone: { at: [p.hubMm / 2, 0, p.wideMm + p.hubHighMm / 2], n: [1, 0, 0],
      holeMm: p.screwMm, wideMm: p.screwMm + 2 * D.solid.screwWall * threadMm(gearDefaults.lockingScrew), depthMm: p.hubMm / 2 - end } });
  }
  // A printed nut is a threaded hole with little round it.
  if (n.kind === 'mechanical' && n.part.type === 'nut') out.push({ zone: { at: [0, 0, n.part.highMm], n: [0, 0, 1], holeMm: n.part.wideMm, wideMm: n.part.wideMm * (1 + 2 * D.solid.screwWall), depthMm: null } });
  if (n.kind === 'mesh') out.push(...(n.solid ?? []).map((zone) => ({ zone })));
  // A text put on later changed the triangles, but the holes are where they were.
  if (n.kind === 'mesh') out.push(...(n.holes?.list ?? []).flatMap((h) => placed(h, h.point, h.normal)));
  // The hole of a hinge is for a screw that goes through.
  if (n.kind === 'mechanical' && isFitting(n.part) && n.part.type !== 'hinge' && n.part.hole) out.push(...placed(n.part.hole, [0, 0, n.part.type === 'post' ? n.part.highMm : n.part.highMm + n.part.neckHighMm], [0, 0, 1]));
  for (const f of n.features ?? []) {
    if (f.suppressed) continue;
    if (f.kind === 'hardware') out.push(...placed(f, f.point, f.normal).map((q) => ({ ...q, put: true as const })));
    // A pattern repeats the part as it is by then, with the holes it has: the same places as in the engine.
    else if (f.kind === 'linearPattern' || f.kind === 'circularPattern') {
      const was = [...out], step = f.kind === 'linearPattern' ? 0 : f.angleDeg >= 360 - 1e-9 ? 360 / f.count : f.angleDeg / (f.count - 1);
      for (let i = 1; i < f.count; i++) for (const { zone, ...how } of was) {
        const a = (step * i * Math.PI) / 180, turn = ([x, y, z]: Vec3): Vec3 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
        if (f.kind === 'linearPattern') out.push({ ...how, zone: { ...zone, at: vec3.add(zone.at, [f.axis === 'x' ? i * f.spacingMm : 0, f.axis === 'y' ? i * f.spacingMm : 0, f.axis === 'z' ? i * f.spacingMm : 0]) } });
        else { const c: Vec3 = [f.centreX, f.centreY, 0]; out.push({ ...how, zone: { ...zone, at: vec3.add(turn(vec3.sub(zone.at, c)), c), n: turn(zone.n) } }); }
      }
    }
  }
  return out;
}

/**
 * Those of a part that is printed, with all that is joined in it, where it stands in the design. `skin`: its finished shape, asked for only when
 * there are holes: they are where the engine has them then, also when the part got another size after its hole.
 */
export function solidZones(p: Pick<Project, 'nodes'>, id: NodeId, skin?: () => Skin): SolidZone[] {
  let shape: Skin | undefined;
  const out: SolidZone[] = [], look = (nodes: Readonly<Record<NodeId, SceneNode>>, n: SceneNode | undefined, m: Mat4, seen: number): void => {
    // What is taken away from a part brings no plastic, so nothing in it can be solid.
    if (!n || n.role === 'hole' || seen > 100) return;
    for (const { zone, put } of ownPlaces(n)) {
      const z = { ...zone, at: mat4.transformPoint(m, zone.at), n: vec3.normalize(mat4.transformDirection(m, zone.n)) };
      out.push(put && skin ? onFace(z, (shape ??= skin())) : z);
    }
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

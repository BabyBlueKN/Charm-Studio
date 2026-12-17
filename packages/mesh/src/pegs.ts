/**
 * Pegs for parts that were cut apart: a hole in both parts, and a loose peg that fills it. Found from the finished parts alone, whatever
 * cuts made them, so pegs can be switched on and off at any time without touching the cuts.
 */
import type { Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface PegSizes {
  widthsMm: readonly number[];
  deep: readonly number[];
  gapMm: number;
  endGapMm: number;
  wallMm: number;
  mouthMm: number;
  edge: number;
}
export interface Peg {
  /** On the cut face, in the middle of the peg. */
  at: Vec3;
  /** Along the peg, from the first part into the second. */
  way: Vec3;
  /** Along one of its flat sides. */
  side: Vec3;
  widthMm: number;
  lengthMm: number;
}
/** Why two parts get no peg: no room inside the walls, one lies around the other, or other pegs hold them already. */
export type NoPeg = 'no-room' | 'around' | 'held';
export interface PegJoint { parts: [number, number]; centre: Vec3; areaMm2: number; pegs: Peg[]; why: NoPeg | null }

/** Faces of two parts this close together were one face of the cut. */
const TOUCH_MM = 0.01;
/** Wide enough apart, in widths, for a second peg to be worth it. */
const APART = 2.5;

interface Spot { at: Vec3; normal: Vec3; area: number }
interface Face { spots: Spot[]; area: number; way: Vec3; centre: Vec3 }

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Where pegs go. Nothing is changed yet. */
export function findPegs(parts: readonly Local[], sizes: PegSizes): PegJoint[] {
  const cut = parts.map((p) => only(p, (t) => p.source[t]! < 0)), trees = cut.map((c) => (c.length ? null : undefined) as TriTree | null | undefined), box = parts.map((p, i) => boxOf(p, cut[i]!));
  const tree = (i: number): TriTree => (trees[i] ??= new TriTree(parts[i]!.positions, cut[i]!));
  const found: { parts: [number, number]; faces: Face[] }[] = [];
  for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
    if (!cut[a]!.length || !cut[b]!.length || [0, 1, 2].some((k) => box[a]![k]! > box[b]![k + 3]! + TOUCH_MM || box[b]![k]! > box[a]![k + 3]! + TOUCH_MM)) continue;
    const faces = facesOf(parts[a]!, cut[a]!, tree(b), box[b]!);
    if (faces.length) found.push({ parts: [a, b], faces });
  }
  // The largest joints first. Parts in a ring could not be put together if every one of them had pegs.
  const areaOf = (f: { faces: Face[] }): number => f.faces.reduce((s, q) => s + q.area, 0), group = parts.map((_, i) => i);
  found.sort((a, b) => areaOf(b) - areaOf(a));
  return found.map(({ parts: [a, b], faces }) => {
    const main = faces[0]!, joint: PegJoint = { parts: [a, b], centre: main.centre, areaMm2: areaOf({ faces }), pegs: [], why: null };
    if (group[a] === group[b]) return { ...joint, why: 'held' };
    const back = faces.reduce((s, f) => s + f.spots.reduce((q, p) => q + (dot(p.normal, main.way) < -0.2 ? p.area : 0), 0), 0);
    if (Math.hypot(...main.way) < 0.5 || back > 0.1 * joint.areaMm2) return { ...joint, why: 'around' };
    for (const f of faces.slice(0, 3)) joint.pegs.push(...pegsIn(f, main.way, parts[a]!, parts[b]!, tree(a), tree(b), sizes));
    if (!joint.pegs.length) return { ...joint, why: 'no-room' };
    const from = group[b]!, to = group[a]!;
    group.forEach((g, i) => { if (g === from) group[i] = to; });
    return joint;
  });
}

/** Makes the holes. Every peg is checked against the exact parts first, and one without a whole wall around it is left out. */
export function makePegs(engine: Engine, parts: readonly Local[], joints: readonly PegJoint[], sizes: PegSizes): { parts: Local[]; joints: PegJoint[] } {
  return withSolids((own) => {
    const ready = new Map<number, ReturnType<typeof prepare>>();
    const bodies = (i: number): ReturnType<typeof prepare> => {
      let r = ready.get(i);
      if (!r) ready.set(i, (r = prepare(engine, parts[i]!, own)));
      return r;
    };
    const shared = (i: number, tool: Manifold): number => bodies(i).bodies.reduce((s, b) => {
      if (!near(b.part, tool)) return s;
      const both = b.solid().intersect(tool), v = both.volume();
      both.delete();
      return s + v;
    }, 0);
    const holes = parts.map((): Manifold[] => []);
    const done = joints.map((j): PegJoint => {
      const pegs = j.pegs.filter((peg) => {
        const { gapMm: g, endGapMm: e, wallMm: w } = sizes, room = own(prism(engine, peg, g + w, e + w, 0, sizes.edge)), full = room.volume();
        // The two parts together have to fill the hole and the wall around it.
        if (!(j.parts.reduce((s, i) => s + shared(i, room), 0) >= full * (1 - 1e-4))) return false;
        const hole = own(prism(engine, peg, g, e, sizes.mouthMm, sizes.edge));
        for (const i of j.parts) holes[i]!.push(hole);
        return true;
      });
      return { ...j, pegs, why: pegs.length ? null : (j.why ?? 'no-room') };
    });
    const out = parts.map((p, i): Local => {
      if (!holes[i]!.length) return p;
      const { bodies: own1, originalId } = bodies(i), tool = own(engine.Manifold.union(holes[i]!));
      const made = concat(own1.map((b) => (near(b.part, tool) ? read(own(b.solid().subtract(tool)), originalId) : b.part)));
      const mesh = { ...made, source: made.source.map((s) => (s < 0 ? -1 : p.source[s]!)) };
      if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'The holes for the pegs did not pass their checks. The parts are unchanged.');
      return mesh;
    });
    return { parts: out, joints: done };
  });
}

/** A peg as a solid, where it sits in the parts. */
export function pegMesh(engine: Engine, peg: Peg, sizes: PegSizes): TriMesh {
  return withSolids((own) => meshOf(own(prism(engine, peg, 0, 0, 0, sizes.edge))));
}
/** Pegs side by side, lying on one of their flat sides, ready to print. */
export function pegsToPrint(engine: Engine, pegs: readonly Peg[], sizes: PegSizes): TriMesh {
  const space = 4, wide = Math.max(1, Math.ceil(Math.sqrt(pegs.length / 2)));
  let x = 0, y = 0, high = 0;
  return concat(pegs.map((p, i): Local => {
    if (i && i % wide === 0) {
      x = 0;
      y += high + space;
      high = 0;
    }
    const flat: Peg = { at: [x + p.lengthMm / 2, y + p.widthMm / 2, p.widthMm / 2], way: [1, 0, 0], side: [0, 1, 0], widthMm: p.widthMm, lengthMm: p.lengthMm }, m = pegMesh(engine, flat, sizes);
    x += p.lengthMm + space;
    high = Math.max(high, p.widthMm);
    return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) };
  }));
}

/**
 * A small block with a hole for each gap, marked with one dot more each time, to find out by printing which gap fits. It comes with two pegs
 * that lie beside it.
 */
export function pegTestPiece(engine: Engine, gapsMm: readonly number[], sizes: PegSizes): TriMesh {
  const widthMm = 5, high = 12, apartMm = 14, deepMm = 18, long = apartMm * gapsMm.length;
  return withSolids((own) => {
    const tools = gapsMm.flatMap((gap, i) => {
      const x = (i + 0.5) * apartMm, hole: Peg = { at: [x, 7, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm, lengthMm: 2 * high };
      const dots = Array.from({ length: i + 1 }, (_, d) => own(own(engine.Manifold.cylinder(2, 0.6, 0.6, 24)).translate([x + (d - i / 2) * 2, deepMm - 3, high - 0.6])));
      return [own(prism(engine, hole, gap, 1, sizes.mouthMm, sizes.edge)), ...dots];
    });
    const block = meshOf(own(own(engine.Manifold.cube([long, deepMm, high])).subtract(own(engine.Manifold.union(tools)))));
    const pegs = pegsToPrint(engine, [0, 1].map((): Peg => ({ at: [0, 0, 0], way: [1, 0, 0], side: [0, 1, 0], widthMm, lengthMm: 20 })), sizes);
    const back = boxOf(pegs, pegs.indices)[4]! + 5, aside = { positions: pegs.positions.map((v, i) => (i % 3 === 1 ? v - back : v)), indices: pegs.indices };
    return concat([block, aside].map((m) => ({ ...m, source: new Int32Array(m.indices.length / 3).fill(-1) })));
  });
}

function meshOf(s: Manifold): TriMesh {
  const m = s.getMesh();
  return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
}

/** The shape of a peg, wider on every side and longer at both ends. `mouth`: wider still around the cut face. A bare peg has slanted ends. */
function prism(engine: Engine, { at, way, side, widthMm, lengthMm }: Peg, wider: number, longer: number, mouth: number, edge: number): Manifold {
  const third = cross(way, side), h = lengthMm / 2 + longer, tip = wider || longer ? 0 : 0.1 * widthMm;
  const ring = (half: number, z: number): Vec3[] => {
    const c = edge * widthMm + (half - widthMm / 2) * 0.586;
    return [[half, half - c], [half - c, half], [c - half, half], [-half, half - c], [-half, c - half], [c - half, -half], [half - c, -half], [half, c - half]].map(([u, v]) => along(along(along(at, way, z), side, u!), third, v!));
  };
  const half = widthMm / 2 + wider, hull = (points: Vec3[]): Manifold => engine.Manifold.hull(points);
  const body = hull(tip ? [...ring(half - tip, -h), ...ring(half, tip - h), ...ring(half, h - tip), ...ring(half - tip, h)] : [...ring(half, -h), ...ring(half, h)]);
  if (!mouth) return body;
  const wide = hull([...ring(half, -mouth - 0.1), ...ring(half + mouth, -0.1), ...ring(half + mouth, 0.1), ...ring(half, mouth + 0.1)]), both = body.add(wide);
  body.delete();
  wide.delete();
  return both;
}

const near = (part: TriMesh, tool: Manifold): boolean => {
  const b = tool.boundingBox(), p = boxOf(part, part.indices);
  return [0, 1, 2].every((k) => p[k]! <= b.max[k]! && b.min[k]! <= p[k + 3]!);
};

function only({ indices: x }: TriMesh, yes: (t: number) => boolean): Uint32Array {
  const out: number[] = [];
  for (let t = 0; t < x.length / 3; t++) if (yes(t)) out.push(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!);
  return Uint32Array.from(out);
}
function boxOf({ positions: p }: TriMesh, x: Uint32Array): number[] {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const v of x) for (let k = 0; k < 3; k++) {
    out[k] = Math.min(out[k]!, p[3 * v + k]!);
    out[k + 3] = Math.max(out[k + 3]!, p[3 * v + k]!);
  }
  return out;
}

/** Where a part lies against another one: points all over the faces they share, and which of them hang together. Largest first. */
function facesOf({ positions: p }: TriMesh, x: Uint32Array, other: TriTree, box: number[]): Face[] {
  const corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  const tris: { a: Vec3; u: Vec3; v: Vec3; normal: Vec3; area: number }[] = [];
  let all = 0;
  for (let t = 0; t < x.length; t += 3) {
    const a = corner(x[t]!), b = corner(x[t + 1]!), c = corner(x[t + 2]!);
    if ([0, 1, 2].some((k) => Math.max(a[k]!, b[k]!, c[k]!) < box[k]! - TOUCH_MM || Math.min(a[k]!, b[k]!, c[k]!) > box[k + 3]! + TOUCH_MM)) continue;
    const u = along(b, a, -1), v = along(c, a, -1), n = cross(u, v), area = Math.hypot(...n) / 2;
    if (!(area > 0)) continue;
    tris.push({ a, u, v, normal: unit(n), area });
    all += area;
  }
  const step = Math.min(2, Math.max(0.25, Math.sqrt(all / 1500))), cells = new Map<string, Spot & { cell: number[] }>();
  for (const { a, u, v, normal, area } of tris) {
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), apart(u, v)) / step)), share = area / (n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2 * (n - i) - 1; j++) {
      // The middle of each of n × n equal pieces.
      const up = j & 1, at = along(along(a, u, (i + (up ? 2 : 1) / 3) / n), v, ((j >> 1) + (up ? 2 : 1) / 3) / n);
      if (other.nearest(at[0], at[1], at[2], TOUCH_MM) >= TOUCH_MM) continue;
      const cell = at.map((q) => Math.floor(q / step)), key = cell.join(), had = cells.get(key);
      if (had) {
        had.area += share;
        had.normal = along(had.normal, normal, share);
      } else cells.set(key, { at, normal: [normal[0] * share, normal[1] * share, normal[2] * share], area: share, cell });
    }
  }
  const faces: Face[] = [], seen = new Set<string>();
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    const keys = [start];
    seen.add(start);
    for (let i = 0; i < keys.length; i++) {
      const [a, b, c] = cells.get(keys[i]!)!.cell as Vec3;
      for (let q = 0; q < 27; q++) {
        const k = `${a + (q % 3) - 1},${b + (Math.floor(q / 3) % 3) - 1},${c + Math.floor(q / 9) - 1}`;
        if (cells.has(k) && !seen.has(k)) {
          seen.add(k);
          keys.push(k);
        }
      }
    }
    const spots = keys.map((k) => cells.get(k)!), area = spots.reduce((s, q) => s + q.area, 0), sum = spots.reduce<Vec3>((s, q) => along(s, q.normal, 1), [0, 0, 0]), centre = spots.reduce<Vec3>((s, q) => along(s, q.at, q.area / area), [0, 0, 0]);
    const length = Math.hypot(...sum);
    // As long as the face is flat: 1 for a plane, 0 for a ball.
    faces.push({ area, centre, way: length > 0.5 * area ? unit(sum) : [0, 0, 0], spots: spots.map(({ at, normal, area: s }) => ({ at, normal: unit(normal), area: s })) });
  }
  return faces.sort((a, b) => b.area - a.area);
}

/** One or two pegs for one face, all the same way. */
function pegsIn(face: Face, way: Vec3, a: Local, b: Local, cutA: TriTree, cutB: TriTree, { widthsMm, deep, gapMm, endGapMm, wallMm, edge }: PegSizes): Peg[] {
  const most = Math.max(...widthsMm) * Math.max(...deep) + endGapMm + wallMm, reach = most + Math.max(...widthsMm), step = 0.5;
  const lo = [0, 1, 2].map((k) => face.spots.reduce((m, s) => Math.min(m, s.at[k]!), Infinity) - reach), hi = [0, 1, 2].map((k) => face.spots.reduce((m, s) => Math.max(m, s.at[k]!), -Infinity) + reach);
  // Everything a hole has to stay away from: the skin, and the faces of other cuts.
  const skin = ([[a, cutB], [b, cutA]] as const).map(([part, other]) => {
    const { positions: p, indices: x, source } = part;
    return new TriTree(p, only(part, (t) => {
      const c = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as const;
      if ([0, 1, 2].some((k) => Math.max(p[c[0] + k]!, p[c[1] + k]!, p[c[2] + k]!) < lo[k]! || Math.min(p[c[0] + k]!, p[c[1] + k]!, p[c[2] + k]!) > hi[k]!)) return false;
      return source[t]! >= 0 || other.nearest((p[c[0]]! + p[c[1]]! + p[c[2]]!) / 3, (p[c[0] + 1]! + p[c[1] + 1]! + p[c[2] + 1]!) / 3, (p[c[0] + 2]! + p[c[1] + 2]! + p[c[2] + 2]!) / 3, TOUCH_MM) >= TOUCH_MM;
    }));
  });
  const steps = Math.ceil(most / step);
  // How wide the room around the axis of a peg is, down to each depth, in both parts.
  const rooms = face.spots.filter((s) => dot(s.normal, way) > 0.8).map(({ at }) => {
    const room = new Float32Array(steps + 1);
    let least = reach;
    for (let i = 0; i <= steps; i++) {
      for (const [h, t] of skin.entries()) {
        const q = along(at, way, (h ? 1 : -1) * i * step);
        if (t.idx.length) least = Math.min(least, t.nearest(q[0], q[1], q[2], least));
      }
      room[i] = least;
    }
    return { at, room };
  });
  const corner = Math.hypot(0.5, 0.5 - edge);
  let one: { at: Vec3; widthMm: number; depth: number } | null = null;
  for (const factor of deep) for (const widthMm of widthsMm) {
    const depth = factor * widthMm, down = Math.min(steps, Math.ceil((depth + endGapMm + wallMm) / step)), need = corner * widthMm + gapMm + wallMm;
    // At the far end the room may be narrower by what lies past the hole: nothing closer than the wall.
    const fit = rooms.filter((r) => r.room[down]! >= need);
    if (!fit.length) continue;
    const peg = (at: Vec3, side: Vec3): Peg => ({ at, way, side, widthMm, lengthMm: 2 * depth });
    let first = fit[0]!, second = fit[0]!, far = 0;
    for (let round = 0; round < 4; round++) {
      const from = second;
      for (const r of fit) if (apart(r.at, from.at) > far) {
        far = apart(r.at, from.at);
        first = from;
        second = r;
      }
    }
    // Two, unless one alone can be much stouter.
    if (far >= APART * widthMm && widthMm >= 0.6 * (one?.widthMm ?? 0)) {
      const side = unit(along(along(second.at, first.at, -1), way, -dot(along(second.at, first.at, -1), way)));
      return [peg(first.at, side), peg(second.at, side)];
    }
    if (!one) one = { at: fit.reduce((m, r) => (r.room[down]! > m.room[down]! ? r : m)).at, widthMm, depth };
  }
  if (!one) return [];
  const { at, widthMm, depth } = one;
  return [{ at, way, side: unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), widthMm, lengthMm: 2 * depth }];
}

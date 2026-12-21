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
  /**
   * A flat joint, where one plane cut two parts apart, gets one large peg in the middle of its face instead (owner, 2026-12-21, as the
   * KitCut add-on for Blender does): the widest square from `mostMm` down to `leastMm` in steps of `stepMm` that leaves the wall, as
   * near the middle of the face as it fits. It goes `deep` times its width into each part, the deepest that fits first, at most
   * `mostDeepMm`. Its ends, and the ends of its holes, are slanted at 45 degrees over `roof` times its width (0.5: to a point), as
   * far as `straightMm` of it stays straight in each part: a part that stands on its cut face to print has the hole open to the
   * plate, and its roof is then built without support. `flat`: a face counts as flat
   * when its pieces face the same way to within this (1: exactly). Missing: small pegs everywhere, as before.
   */
  big?: { mostMm: number; leastMm: number; stepMm: number; deep: readonly number[]; mostDeepMm: number; roof: number; straightMm: number; flat: number };
  /** Two parts that other pegs hold together already still get a peg of their own when they meet in at least this, mm² (a head on a body). Missing: never. */
  heldMm2?: number;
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
  /** Its ends are slanted over this length, and so are the ends of its holes, mm. Missing: a tenth of its width, and holes with flat ends. */
  roofMm?: number;
}
/**
 * Why two parts get no peg: no room inside the walls, one lies around the other, other pegs hold them already, they could not be put
 * together any more, or one sits in a tapered seat (an eye or a mouth, which needs no peg: owner, 2026-12-21).
 */
export type NoPeg = 'no-room' | 'around' | 'held' | 'lock' | 'seated';
export interface PegJoint { parts: [number, number]; centre: Vec3; areaMm2: number; pegs: Peg[]; why: NoPeg | null }

/** Faces of two parts this close together were one face of the cut. */
const TOUCH_MM = 0.01;
/** Wide enough apart, in widths, for a second peg to be worth it. */
const APART = 2.5;
/** Parts that touch in less than this only meet along an edge. */
const LEAST_MM2 = 3;
/** Two parts come apart one way when next to nothing of their common face stands against it: its share, and how steeply. */
const AGAINST = { share: 0.02, steep: -0.1 };
/** How often another place is tried when the exact check refuses one. */
const TRIES = 6;

interface Spot { at: Vec3; normal: Vec3; area: number }
interface Face { spots: Spot[]; area: number; way: Vec3; centre: Vec3; /** 1 when all of it faces one way. */ flat: number }

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface Contact { parts: [number, number]; faces: Face[]; area: number }
interface Placed { contact: Contact; way: Vec3; pegs: Peg[] }

/** Where parts were one before they were cut, the largest first. */
function contactsOf(parts: readonly Local[]): { contacts: Contact[]; tree: (i: number) => TriTree } {
  const cut = parts.map((p) => only(p, (t) => p.source[t]! < 0)), trees: (TriTree | undefined)[] = [], box = parts.map((p, i) => boxOf(p, cut[i]!));
  const tree = (i: number): TriTree => (trees[i] ??= new TriTree(parts[i]!.positions, cut[i]!));
  const contacts: Contact[] = [];
  for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
    if (!cut[a]!.length || !cut[b]!.length || [0, 1, 2].some((k) => box[a]![k]! > box[b]![k + 3]! + TOUCH_MM || box[b]![k]! > box[a]![k + 3]! + TOUCH_MM)) continue;
    const faces = facesOf(parts[a]!, cut[a]!, tree(b), box[b]!), area = faces.reduce((s, f) => s + f.area, 0);
    if (area >= LEAST_MM2) contacts.push({ parts: [a, b], faces, area });
  }
  contacts.sort((a, b) => b.area - a.area);
  return { contacts, tree };
}
/** Which parts were joined, and the middle of their largest common face. */
export const joinsOf = (parts: readonly Local[]): { parts: [number, number]; centre: Vec3 }[] => contactsOf(parts).contacts.map((c) => ({ parts: c.parts, centre: c.faces[0]!.centre }));

/**
 * Places the pegs and makes their holes, the largest joint first. Every peg is checked against the exact parts and the holes already there
 * before it counts, so what comes later knows what is taken.
 */
export function pegParts(engine: Engine, parts: readonly Local[], given: PegSizes, seated: readonly number[] = []): { parts: Local[]; joints: PegJoint[] } {
  // Never less room at the end than at the sides.
  const sizes = { ...given, endGapMm: Math.max(given.endGapMm, given.gapMm) };
  const { contacts, tree } = contactsOf(parts);

  return withSolids((own) => {
    const ready = new Map<number, ReturnType<typeof prepare>>();
    const bodies = (i: number): ReturnType<typeof prepare> => {
      let r = ready.get(i);
      if (!r) ready.set(i, (r = prepare(engine, parts[i]!, own)));
      return r;
    };
    const both = (a: Manifold, b: Manifold): number => {
      const m = a.intersect(b), v = m.volume();
      m.delete();
      return v;
    };
    const holes = parts.map((): { peg: Peg; solid: Manifold }[] => []), placed: Placed[] = [], group = parts.map((_, i) => i);
    const joints = contacts.map((contact): PegJoint => {
      const { parts: [a, b], faces, area } = contact, main = faces[0]!, joint: PegJoint = { parts: [a, b], centre: main.centre, areaMm2: area, pegs: [], why: null };
      if (seated.includes(a) || seated.includes(b)) return { ...joint, why: 'seated' };
      // In a ring, not every joint needs pegs: only one where the parts meet in a large face.
      if (group[a] === group[b] && !(area >= (sizes.heldMm2 ?? Infinity))) return { ...joint, why: 'held' };
      if (Math.hypot(...main.way) < 0.5 || against(faces, main.way)) return { ...joint, why: 'around' };
      const mine = parts.map((_, i) => i).filter((i) => group[i] === group[a] || group[i] === group[b]);
      if (!comesApart(mine, [...placed, { contact, way: main.way, pegs: [] }], contacts)) return { ...joint, why: group[a] === group[b] ? 'held' : 'lock' };
      const fits = (peg: Peg): boolean => {
        const { gapMm: g, endGapMm: e, wallMm: w, mouthMm: m } = sizes, room = own(prism(engine, peg, g + w, e + w, m, sizes.edge, w));
        for (const i of [a, b]) for (const h of holes[i]!) if (meet(room, h.solid) && both(room, h.solid) > 1e-6) return false;
        // The two parts together have to fill the hole and the wall around it.
        const inside = [a, b].reduce((sum, i) => bodies(i).bodies.reduce((s, q) => s + (near(q.part, room) ? both(q.solid(), room) : 0), sum), 0);
        if (!(inside >= room.volume() * (1 - 1e-4))) return false;
        const solid = own(prism(engine, peg, g, e, m, sizes.edge));
        for (const i of [a, b]) holes[i]!.push({ peg, solid });
        return true;
      };
      const drop = (peg: Peg): void => { for (const i of [a, b]) holes[i] = holes[i]!.filter((h) => h.peg !== peg); };
      // A flat face, where a plane cut the two apart: one large peg in its middle. Else small ones, where the face has room. Two
      // parts that meet in several faces, the halves of a ring, get one for each.
      const big = sizes.big;
      for (const f of faces.slice(0, 3)) joint.pegs.push(...pegsIn(f, main.way, [a, b].map((i) => ({ part: parts[i]!, other: tree(i === a ? b : a), taken: holes[i]!.map((h) => h.peg) })), sizes, fits, drop, !!big && f.flat >= big.flat));
      if (!joint.pegs.length) return { ...joint, why: 'no-room' };
      placed.push({ contact, way: main.way, pegs: joint.pegs });
      const from = group[b]!, to = group[a]!;
      group.forEach((g, i) => { if (g === from) group[i] = to; });
      return joint;
    });
    const out = parts.map((p, i): Local => {
      if (!holes[i]!.length) return p;
      const { bodies: list, originalId } = bodies(i), tool = own(engine.Manifold.union(holes[i]!.map((h) => h.solid)));
      const made = concat(list.map((b) => (near(b.part, tool) ? read(own(b.solid().subtract(tool)), originalId) : b.part)));
      const mesh = { ...made, source: made.source.map((s) => (s < 0 ? -1 : p.source[s]!)) };
      if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'The holes for the pegs did not pass their checks. The parts are unchanged.');
      return mesh;
    });
    return { parts: out, joints };
  });
}

/** Whether a part of the common face stands in the way when the second part moves along `way`. The faces are seen from the first one. */
function against(faces: readonly Face[], way: Vec3): boolean {
  let bad = 0, all = 0;
  for (const f of faces) for (const s of f.spots) {
    all += s.area;
    if (dot(s.normal, way) < AGAINST.steep) bad += s.area;
  }
  return bad > AGAINST.share * all;
}
/**
 * Whether parts held by pegs come apart again, and so go together: there is a joint that can be pulled, with all that hangs on each side,
 * and the same is true for both halves. Faces without pegs count too.
 */
function comesApart(parts: readonly number[], placed: readonly Placed[], contacts: readonly Contact[]): boolean {
  const mine = placed.filter((j) => j.contact.parts.every((i) => parts.includes(i)));
  if (!mine.length) return true;
  return mine.some((pull) => {
    const side = new Set([pull.contact.parts[1]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const j of mine) if (j !== pull && side.has(j.contact.parts[0]) !== side.has(j.contact.parts[1])) {
        j.contact.parts.forEach((i) => side.add(i));
        grew = true;
      }
    }
    // Pegs all round a ring hold every part on one side: this joint does not come apart by itself.
    if (parts.every((i) => side.has(i))) return false;
    const back: Vec3 = [-pull.way[0], -pull.way[1], -pull.way[2]];
    const free = contacts.every(({ parts: [a, b], faces }) => !parts.includes(a) || !parts.includes(b) || side.has(a) === side.has(b) || !against(faces, side.has(b) ? pull.way : back));
    return free && comesApart(parts.filter((i) => side.has(i)), mine, contacts) && comesApart(parts.filter((i) => !side.has(i)), mine, contacts);
  }) || parts.some((i) => {
    // Or one part, the last one put on, slides off all its pegs at once: they all point the same way out of it.
    const out = mine.filter((j) => j.contact.parts.includes(i)).map((j): Vec3 => (j.contact.parts[1] === i ? j.way : [-j.way[0], -j.way[1], -j.way[2]]));
    if (!out.length || out.some((w) => dot(w, out[0]!) < 0.999)) return false;
    const w = out[0]!, back: Vec3 = [-w[0], -w[1], -w[2]];
    const free = contacts.every(({ parts: [a, b], faces }) => (a !== i && b !== i) || !parts.includes(a) || !parts.includes(b) || !against(faces, b === i ? w : back));
    return free && comesApart(parts.filter((k) => k !== i), mine, contacts);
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
    const flat: Peg = { at: [x + p.lengthMm / 2, y + p.widthMm / 2, p.widthMm / 2], way: [1, 0, 0], side: [0, 1, 0], widthMm: p.widthMm, lengthMm: p.lengthMm, ...(p.roofMm !== undefined && { roofMm: p.roofMm }) }, m = pegMesh(engine, flat, sizes);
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
function prism(engine: Engine, { at, way, side, widthMm, lengthMm, roofMm }: Peg, wider: number, longer: number, mouth: number, edge: number, wall = 0): Manifold {
  const third = cross(way, side), h = lengthMm / 2 + longer, tip = roofMm ?? (wider || longer ? 0 : 0.1 * widthMm);
  const ring = (half: number, z: number): Vec3[] => {
    const c = Math.max(0, Math.min(half, edge * widthMm + (half - widthMm / 2) * 0.586));
    return [[half, half - c], [half - c, half], [c - half, half], [-half, half - c], [-half, c - half], [c - half, -half], [half - c, -half], [half, c - half]].map(([u, v]) => along(along(along(at, way, z), side, u!), third, v!));
  };
  const half = widthMm / 2 + wider, hull = (points: Vec3[]): Manifold => engine.Manifold.hull(points);
  // A slanted end leans at 45 degrees on every side, also where its corners are cut: the corners get narrower by 0.586 of what the
  // sides come in, so past `square` it is a square, and that goes on to the end.
  const square = Math.min(tip, (edge * widthMm + (half - widthMm / 2) * 0.586) / 0.586), between = square < tip - 1e-9 ? [...ring(half - square, tip - square - h), ...ring(half - square, h - tip + square)] : [];
  const body = hull(tip ? [...ring(half - tip, -h), ...between, ...ring(half, tip - h), ...ring(half, h - tip), ...ring(half - tip, h)] : [...ring(half, -h), ...ring(half, h)]);
  if (!mouth) return body;
  // A wall around a slope of 45 degrees reaches further along the peg as well.
  const up = 0.1 + wall * Math.tan(Math.PI / 8);
  const wide = hull([...ring(half, -mouth - up), ...ring(half + mouth, -up), ...ring(half + mouth, up), ...ring(half, mouth + up)]), both = body.add(wide);
  body.delete();
  wide.delete();
  return both;
}

const meet = (a: Manifold, b: Manifold): boolean => {
  const p = a.boundingBox(), q = b.boundingBox();
  return [0, 1, 2].every((k) => p.min[k]! <= q.max[k]! && q.min[k]! <= p.max[k]!);
};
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
  const step = Math.max(0.25, Math.sqrt(all / 1500)), cells = new Map<string, Spot & { cell: number[] }>();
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
    faces.push({ area, centre, flat: length / area, way: length > 0.5 * area ? unit(sum) : [0, 0, 0], spots: spots.map(({ at, normal, area: s }) => ({ at, normal: unit(normal), area: s })) });
  }
  return faces.sort((a, b) => b.area - a.area);
}

/** The distance from the axis of a peg to its corners, when it is this much wider on every side. The same as in `prism`. */
const cornerOf = (widthMm: number, wider: number, edge: number): number => {
  const half = widthMm / 2 + wider;
  return Math.hypot(half, half - edge * widthMm - wider * 0.586);
};

/** One or two pegs for one face, all the same way. `fits` has the last word on each, and keeps the place for it; `drop` gives it back. */
function pegsIn(face: Face, way: Vec3, sides: readonly { part: Local; other: TriTree; taken: readonly Peg[] }[], { widthsMm: small, deep: smallDeep, gapMm, endGapMm, wallMm, mouthMm, edge, big }: PegSizes, fits: (p: Peg) => boolean, drop: (p: Peg) => void, large = false): Peg[] {
  // One large peg: every width from the widest down, and how deep each goes.
  const one = large && big ? big : null, widthsMm = one ? Array.from({ length: Math.max(1, Math.floor((one.mostMm - one.leastMm) / one.stepMm) + 1) }, (_, i) => one.mostMm - i * one.stepMm) : small, deep = one ? one.deep : smallDeep;
  const depthOf = (factor: number, widthMm: number): number => (one ? Math.min(factor * widthMm, one.mostDeepMm) : factor * widthMm);
  const most = Math.max(...widthsMm.map((w) => depthOf(Math.max(...deep), w))) + endGapMm + wallMm, reach = most + Math.max(...widthsMm), step = 0.5;
  const lo = [0, 1, 2].map((k) => face.spots.reduce((m, s) => Math.min(m, s.at[k]!), Infinity) - reach), hi = [0, 1, 2].map((k) => face.spots.reduce((m, s) => Math.max(m, s.at[k]!), -Infinity) + reach);
  const fine = Math.max(0.7, Math.sqrt(face.area / 3000));
  // Everything a hole has to stay away from: the skin, and the faces of other cuts.
  const skin = sides.map(({ part: { positions: p, indices: x, source }, other }) => {
    const out: number[] = [];
    source.forEach((from, t) => {
      const [a, b, c] = [0, 1, 2].map((q) => [0, 1, 2].map((k) => p[3 * x[3 * t + q]! + k]!) as Vec3) as [Vec3, Vec3, Vec3];
      if ([0, 1, 2].some((k) => Math.max(a[k]!, b[k]!, c[k]!) < lo[k]! || Math.min(a[k]!, b[k]!, c[k]!) > hi[k]!)) return;
      if (from >= 0) return void out.push(...a, ...b, ...c);
      // A large triangle of a cut face can lie against several parts: piece by piece.
      const open: [Vec3, Vec3, Vec3][] = [[a, b, c]];
      for (let one = open.pop(); one; one = open.pop()) {
        const [d, e, f] = one, sides = [apart(d, e), apart(e, f), apart(f, d)], long = Math.max(...sides);
        if (long > fine) {
          // Halved across the longest side, so that a thin triangle does not become thousands.
          const k = sides.indexOf(long), [g, h, o] = [[d, e, f], [e, f, d], [f, d, e]][k] as [Vec3, Vec3, Vec3], mid = along(g, along(h, g, -1), 0.5);
          open.push([g, mid, o], [mid, h, o]);
        } else if (other.nearest((d[0] + e[0] + f[0]) / 3, (d[1] + e[1] + f[1]) / 3, (d[2] + e[2] + f[2]) / 3, TOUCH_MM) >= TOUCH_MM) out.push(...d, ...e, ...f);
      }
    });
    return new TriTree(Float32Array.from(out), Uint32Array.from({ length: out.length / 3 }, (_, i) => i));
  });
  // Holes that are there already, as a line and how far their corners reach from it.
  const taken = sides.map((s) => s.taken.map((h) => ({ from: along(h.at, h.way, -h.lengthMm / 2 - endGapMm), to: along(h.at, h.way, h.lengthMm / 2 + endGapMm), wide: cornerOf(h.widthMm, gapMm, edge) })));
  const steps = Math.ceil(most / step), tight = cornerOf(Math.min(...widthsMm), gapMm + wallMm, edge), wide = (one ? 1 : 1.5) * cornerOf(Math.max(...widthsMm), gapMm + wallMm + mouthMm, edge) + 0.1;
  // How wide the room around the axis of a peg is, down to each depth, in both parts. More than plenty, or too little for any peg, is not measured.
  const rooms = face.spots.filter((s) => dot(s.normal, way) > 0.8).map(({ at }) => {
    const room = new Float32Array(steps + 1);
    let least = wide;
    for (let i = 0; i <= steps && (one || least >= tight); i++) {
      // For one large peg: the room at each depth by itself, so that what lies beside the peg is told from what lies beyond its end.
      if (one) least = wide;
      for (const [h, t] of skin.entries()) {
        const q = along(at, way, (h ? 1 : -1) * i * step);
        if (t.idx.length) least = Math.min(least, t.nearest(q[0], q[1], q[2], Math.max(1e-6, least)));
        for (const o of taken[h]!) least = Math.min(least, toLine(q, o.from, o.to) - o.wide);
      }
      room[i] = least;
    }
    return { at, room };
  });
  const any = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  if (one) {
    // Its flat sides along the face where the face is longest, and as near the middle of the face as it fits.
    let xx = 0, xy = 0, yy = 0;
    const other = cross(way, any);
    for (const s of face.spots) {
      const d = along(s.at, face.centre, -1), a = dot(d, any), b = dot(d, other);
      xx += s.area * a * a; xy += s.area * a * b; yy += s.area * b * b;
    }
    const turn = Math.atan2(2 * xy, xx - yy) / 2, side = unit(along([any[0] * Math.cos(turn), any[1] * Math.cos(turn), any[2] * Math.cos(turn)], other, Math.sin(turn)));
    for (const widthMm of widthsMm) for (const factor of deep) {
      const depth = depthOf(factor, widthMm), down = Math.min(steps, Math.ceil((depth + endGapMm) / step)), need = cornerOf(widthMm, gapMm + wallMm, edge) + 0.05, mouth = cornerOf(widthMm, gapMm + wallMm + mouthMm, edge) + 0.05;
      // Room on every side down to half its depth, where the part may get narrower, and a wall left beyond its end. The room is
      // measured all round each point, so near the end it is the skin beyond the end that is nearest: that may be as near as the
      // wall, and from there it gets further by what the point lies higher. `fits` has the exact word, also on the lower half.
      const roomy = (room: Float32Array): boolean => {
        if (room[down]! < wallMm + gapMm || room[1]! < mouth) return false;
        for (let i = 1; 2 * i <= down; i++) if (room[i]! < Math.min(need, room[down]! + (down - i) * step - 0.05)) return false;
        return true;
      };
      let fit = rooms.filter((r) => roomy(r.room));
      for (let round = 0; round < TRIES && fit.length; round++) {
        const at = fit.reduce((m, r) => (apart(r.at, face.centre) < apart(m.at, face.centre) ? r : m)).at, p: Peg = { at, way, side, widthMm, lengthMm: 2 * depth, roofMm: Math.min(one.roof * widthMm, Math.max(0, depth - one.straightMm)) };
        if (fits(p)) return [p];
        fit = fit.filter((r) => apart(r.at, at) > 0.25 * widthMm);
      }
    }
    return [];
  }
  let one_: Peg | null = null;
  for (const factor of deep) for (const widthMm of widthsMm) {
    const depth = factor * widthMm, down = Math.min(steps, Math.ceil((depth + endGapMm) / step)), need = cornerOf(widthMm, gapMm + wallMm, edge) + 0.05, mouth = cornerOf(widthMm, gapMm + wallMm + mouthMm, edge) + 0.05;
    let fit = rooms.filter((r) => r.room[down]! >= need && r.room[1]! >= mouth);
    const peg = (at: Vec3, side: Vec3): Peg => ({ at, way, side, widthMm, lengthMm: 2 * depth }), without = (at: Vec3): void => { fit = fit.filter((r) => apart(r.at, at) > 0.25 * widthMm); };
    const all = fit;
    // Two, unless one_ alone can be much stouter. The one_ found before makes room while they are tried.
    const before: Peg | null = one_;
    if (before) drop(before);
    for (let round = 0; round < TRIES && widthMm >= 0.6 * (one_?.widthMm ?? 0) && fit.length > 1; round++) {
      let first = fit[0]!, second = fit[0]!, far = 0;
      for (let turn = 0; turn < 4; turn++) {
        const from = second;
        for (const r of fit) if (apart(r.at, from.at) > far) {
          far = apart(r.at, from.at);
          first = from;
          second = r;
        }
      }
      if (far < APART * widthMm) break;
      const between = along(second.at, first.at, -1), side = unit(along(between, way, -dot(between, way))), a = peg(first.at, side), b = peg(second.at, side);
      if (!fits(a)) without(first.at);
      else if (!fits(b)) {
        drop(a);
        without(second.at);
      } else return [a, b];
    }
    if (before) fits(before);
    fit = all;
    for (let round = 0; round < TRIES && !one_ && fit.length; round++) {
      const p = peg(fit.reduce((m, r) => (r.room[down]! > m.room[down]! ? r : m)).at, any);
      if (fits(p)) one_ = p;
      else without(p.at);
    }
  }
  return one_ ? [one_] : [];
}

/** How far a point is from a line with two ends. */
function toLine(p: Vec3, a: Vec3, b: Vec3): number {
  const d = along(b, a, -1), t = Math.max(0, Math.min(1, dot(along(p, a, -1), d) / (dot(d, d) || 1)));
  return apart(p, along(a, d, t));
}

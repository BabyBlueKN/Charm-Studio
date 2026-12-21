/**
 * Flat cuts that print. A part that is cut off flat stands on its cut face to print, so the plane decides how it prints: cut square
 * through the joint, an arm that hangs down from the shoulder stands at an angle and needs support. Here the plane is turned and moved
 * near the joint until the part, standing on the face, needs least support: ideally none, no surface leaning over more than the printer
 * can build. Of planes that are as good, the one nearest the joint, with its seam along a change of colour, is taken.
 *
 * A shell, the largest area of its own colour with its rim, is cut by one flat plane too: fitted to its edge, moved in until the whole
 * edge is on the shell's side. It then stands on that face with the dome up.
 *
 * Planes are judged on the triangles of the model, without cutting: what lies beyond the plane and is joined to the tip is the part.
 */
import type { Plane } from './cut';
import { thinnest, type Limb } from './limbs';
import { neighboursOf } from './regions';
import type { TriMesh, Vec3 } from './types';
import { supportOf } from './wayUp';

export interface FlatCutSizes {
  /** A surface leaning over more than this, from upright, needs support. */
  overhangDeg: number;
  /** The plane is turned by these angles, degrees, to `ways` sides... */
  turns: readonly number[];
  ways: number;
  /** ...and moved along the limb by these, in radii of the joint; less than 0 is toward the body. */
  moves: readonly number[];
  /** The part may have at most this many times the skin of the limb, and has at least `leastLess` of the limb itself. */
  mostMore: number;
  leastLess: number;
  /** The plane meets the limb within this many radii of the joint. */
  reach: number;
  /** The part may reach this far below its own cut face, mm. */
  belowMm: number;
  /** So many planes, the best by a quick estimate, are measured closely. */
  close: number;
  /**
   * What leaving the joint costs, against support: a full turn, a move of one radius toward the tip and skin of the limb left behind (as a
   * share of the limb) each count `stay` times the skin of the limb times the radius of its joint, in mm3 of support. A move of one
   * radius toward the body takes `inGain` of that off again, so that no stub of the limb is left standing on the body, and a seam
   * wholly along a change of colour `colourGain` of it.
   */
  stay: number;
  inGain: number;
  colourGain: number;
  /**
   * A shell: the plane is fitted to its edge, turned by `shellTurns` degrees to `ways` sides, and moved in until one of `shellLefts`, as
   * shares of the shell, stays on the body. The one that costs least is taken, in mm3 of support: `supportShare` of the space under
   * overhangs (what a slicer fills), `visibleTimes` each mm2 of surface resting on support, `shellBite` each mm2 of skin of the body
   * that comes off with the shell and `shellLeft` each mm2 of the shell that stays on the body.
   */
  shellTurns: readonly number[];
  shellLefts: readonly number[];
  shellBite: number;
  shellLeft: number;
  /**
   * For whoever plans with it: an area is cut flat as a shell only when the skin of the body that comes off with it is at most
   * `shellMostBite` of the area; and another large area lying at least `shellSame` on such a shell is a piece of it.
   */
  shellMostBite: number;
  shellSame: number;
  supportShare: number;
  visibleTimes: number;
}

/** What is the same for every plane: the triangle across each side, and the middle, facing and area of each triangle. */
export interface Skin {
  near: Int32Array;
  mid: Float32Array;
  facing: Float32Array;
  area: Float32Array;
}

export function skinFor({ positions: p, indices: x }: TriMesh, near = neighboursOf(x, p.length / 3)): Skin {
  const n = x.length / 3, mid = new Float32Array(3 * n), facing = new Float32Array(3 * n), area = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    area[t] = l / 2;
    facing[3 * t] = l ? nx / l : 0;
    facing[3 * t + 1] = l ? ny / l : 0;
    facing[3 * t + 2] = l ? nz / l : 0;
    for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
  }
  return { near, mid, facing, area };
}

export interface FlatCut {
  /** The plane to cut along: the normal (length 1) points to the part, the point is the middle of the cut. The part prints with the normal up. */
  plane: Plane;
  /** 1 for each triangle of the part. */
  triangles: Uint8Array;
  /** What the part needs standing on its cut face: space under overhangs, mm3, and surface that rests on support, mm2. Estimates. */
  supportMm3: number;
  touchedMm2: number;
  /** The same for the plane as it was given: square through the joint. Null when that plane does not take the part off cleanly. */
  before: { supportMm3: number; touchedMm2: number } | null;
  /** How far the plane was turned, degrees, and moved along the limb, mm. */
  turnDeg: number;
  moveMm: number;
  /** How much of the seam lies along a change of colour, 0 to 1. */
  colourShare: number;
}

interface Piece {
  list: number[];
  area: number;
  own: number;
  quick: number;
  middle: Vec3;
  seamMm: number;
  colourMm: number;
}

const LOW_MM = 0.3;
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function across(n: Vec3): [Vec3, Vec3] {
  const e: Vec3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = unit([n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]);
  return [u, [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]];
}

/**
 * What comes off when the model is cut along a plane through the one place near `point`: from `seed`, over the skin, without going
 * through the plane within `blockMm` of the point. Null when that is more than `most` of skin (the plane does not cut it off), when it
 * is cut off at more than one place, or when it reaches more than `belowMm` under the plane. `stamp`, `id`: marks, a fresh id each call.
 */
function pieceAt({ positions: p, indices: x }: TriMesh, { near, mid, facing, area }: Skin, stamp: Int32Array, id: number, seed: number, n: Vec3, q: Vec3, blockMm: number, most: number, belowMm: number, steep: number, own: Uint8Array | null, paint: Uint8Array | null, wall: Uint8Array | null, keep: Uint8Array | null): Piece | null {
  const base = n[0] * q[0] + n[1] * q[1] + n[2] * q[2], high = (t: number): number => n[0] * mid[3 * t]! + n[1] * mid[3 * t + 1]! + n[2] * mid[3 * t + 2]! - base;
  if (!(high(seed) > 0)) return null;
  const list = [seed], seam: number[] = [], walls: number[] = [], block2 = blockMm * blockMm;
  let sum = 0, mine = 0, quick = 0;
  stamp[seed] = id;
  for (let i = 0; i < list.length; i++) {
    const t = list[i]!, h = high(t), a = area[t]!;
    if (h < -belowMm) return null;
    sum += a;
    if (sum > most) return null;
    if (own?.[t]) mine += a;
    const lean = -(facing[3 * t]! * n[0] + facing[3 * t + 1]! * n[1] + facing[3 * t + 2]! * n[2]);
    if (lean > steep && h > LOW_MM) quick += a * lean * h;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || stamp[o] === id) continue;
      if (wall?.[o]) { walls.push(3 * t + k); continue; }
      if (high(o) > 0 !== h > 0) {
        const va = 3 * x[3 * t + k]!, vb = 3 * x[3 * t + ((k + 1) % 3)]!;
        const dx = (p[va]! + p[vb]!) / 2 - q[0], dy = (p[va + 1]! + p[vb + 1]!) / 2 - q[1], dz = (p[va + 2]! + p[vb + 2]!) / 2 - q[2];
        if (dx * dx + dy * dy + dz * dz < block2) { seam.push(3 * t + k); continue; }
      }
      stamp[o] = id;
      list.push(o);
    }
  }
  // Its edge: one loop, or the plane would have to cut at more than one place. Where something was cut off before (`wall`) the loop
  // may run along that cut.
  const group = new Map<number, number>(), root = (v: number): number => {
    let r = v;
    while (group.get(r) !== r) r = group.get(r)!;
    group.set(v, r);
    return r;
  };
  const join = (h: number): [number, number] => {
    const a = x[h]!, b = x[h - (h % 3) + ((h + 1) % 3)]!;
    if (!group.has(a)) group.set(a, a);
    if (!group.has(b)) group.set(b, b);
    group.set(root(a), root(b));
    return [a, b];
  };
  const middle: Vec3 = [0, 0, 0], ends: number[] = [];
  let seamMm = 0, colourMm = 0;
  for (const h of seam) {
    const t = (h / 3) | 0, o = near[h]!;
    // A side blocked from one triangle and reached from another is no edge.
    if (stamp[o] === id) continue;
    if (keep && (keep[t] || keep[o])) return null;
    const [a, b] = join(h);
    ends.push(a);
    const l = Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    seamMm += l;
    for (let k = 0; k < 3; k++) middle[k]! += (l * (p[3 * a + k]! + p[3 * b + k]!)) / 2;
    if (paint && paint[t] !== paint[o] && paint[t] !== 255 && paint[o] !== 255) colourMm += l;
  }
  if (!(seamMm > 0)) return null;
  for (const h of walls) join(h);
  if (new Set(ends.map(root)).size !== 1) return null;
  return { list, area: sum, own: mine, quick, middle: [middle[0] / seamMm, middle[1] / seamMm, middle[2] / seamMm], seamMm, colourMm };
}

/** The triangles of a piece as a mesh of its own, nothing of it under the plane. */
function meshOf({ positions: p, indices: x }: TriMesh, list: readonly number[], n: Vec3, q: Vec3): TriMesh {
  const at = new Map<number, number>(), points: number[] = [], tris = new Uint32Array(3 * list.length), base = n[0] * q[0] + n[1] * q[1] + n[2] * q[2];
  list.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      let j = at.get(v);
      if (j === undefined) {
        at.set(v, (j = points.length / 3));
        const h = Math.min(0, n[0] * p[3 * v]! + n[1] * p[3 * v + 1]! + n[2] * p[3 * v + 2]! - base);
        points.push(p[3 * v]! - h * n[0], p[3 * v + 1]! - h * n[1], p[3 * v + 2]! - h * n[2]);
      }
      tris[3 * i + k] = j;
    }
  });
  return { positions: Float32Array.from(points), indices: tris };
}

/**
 * The flat cut for a limb that prints best: the plane of its joint, turned and moved until the limb, standing on the cut face, needs
 * least support. Null when no plane near the joint takes the limb off through one place; the joint's own plane then stays.
 * `paint`: a colour for each triangle, 255 for none. `skin`: from `skinFor`, when several limbs of one model are looked at.
 */
export function printablePlane(mesh: TriMesh, limb: Pick<Limb, 'triangles' | 'plane' | 'tip' | 'neckMm2'>, sizes: FlatCutSizes, paint: Uint8Array | null = null, keep: Uint8Array | null = null, skin = skinFor(mesh)): FlatCut | null {
  const count = mesh.indices.length / 3, { mid, area } = skin, on = limb.triangles;
  let seed = -1, least = Infinity, limbArea = 0;
  for (let t = 0; t < count; t++) {
    if (!on[t]) continue;
    limbArea += area[t]!;
    const d = (mid[3 * t]! - limb.tip[0]) ** 2 + (mid[3 * t + 1]! - limb.tip[1]) ** 2 + (mid[3 * t + 2]! - limb.tip[2]) ** 2;
    if (d < least) [seed, least] = [t, d];
  }
  if (seed < 0) return null;
  const n0 = unit(limb.plane.normal), j = limb.plane.point, radius = Math.sqrt(limb.neckMm2 / Math.PI), [u, w] = across(n0), steep = Math.sin((sizes.overhangDeg * Math.PI) / 180);
  const stamp = new Int32Array(count).fill(-1);
  let id = 0;
  interface Try { n: Vec3; turn: number; move: number; piece: Piece; exact?: { supportMm3: number; touchedMm2: number } }
  const tries: Try[] = [];
  for (const turn of [0, ...sizes.turns]) {
    for (let way = 0; way < (turn ? sizes.ways : 1); way++) {
      const f = (way * 2 * Math.PI) / sizes.ways, sin = Math.sin((turn * Math.PI) / 180), cos = Math.cos((turn * Math.PI) / 180), a = Math.cos(f) * sin, b = Math.sin(f) * sin;
      const n = unit([cos * n0[0] + a * u[0] + b * w[0], cos * n0[1] + a * u[1] + b * w[1], cos * n0[2] + a * u[2] + b * w[2]]);
      for (const move of sizes.moves) {
        const q: Vec3 = [j[0] + move * radius * n0[0], j[1] + move * radius * n0[1], j[2] + move * radius * n0[2]];
        const piece = pieceAt(mesh, skin, stamp, id++, seed, n, q, sizes.reach * radius, sizes.mostMore * limbArea, sizes.belowMm, steep, on, paint, null, keep);
        if (piece && piece.own >= sizes.leastLess * limbArea) tries.push({ n, turn, move, piece });
      }
    }
  }
  if (!tries.length) return null;
  const measure = (t: Try): { supportMm3: number; touchedMm2: number } => (t.exact ??= (({ supportMm3, touchedMm2 }) => ({ supportMm3, touchedMm2 }))(supportOf(meshOf(mesh, t.piece.list, t.n, t.piece.middle), [-t.n[0], -t.n[1], -t.n[2]], sizes)));
  // What leaving the joint costs: a turn, a move out, skin of the limb left behind; less for a move in and along a change of colour.
  const one = sizes.stay * limbArea * radius;
  const rest = (t: Try): number => one * (t.turn / Math.max(1, ...sizes.turns) + (t.move > 0 ? t.move : sizes.inGain * t.move) + (limbArea - t.piece.own) / limbArea - (sizes.colourGain * t.piece.colourMm) / t.piece.seamMm);
  const joint = tries.find((t) => !t.turn && !t.move), before = joint ? measure(joint) : null;
  // The best by a quick estimate are measured as a finished part is.
  const closer = tries.slice().sort((a, b) => a.piece.quick + rest(a) - b.piece.quick - rest(b)).slice(0, sizes.close);
  if (joint && !closer.includes(joint)) closer.push(joint);
  const need = (t: Try): number => measure(t).supportMm3 + measure(t).touchedMm2 + rest(t);
  const good = closer.slice().sort((a, b) => need(a) - need(b));
  const pick = good[0]!, { n, piece } = pick, triangles = new Uint8Array(count);
  for (const t of piece.list) triangles[t] = 1;
  return { plane: { normal: n, point: piece.middle }, triangles, ...measure(pick), before, turnDeg: pick.turn, moveMm: pick.move * radius, colourShare: piece.colourMm / piece.seamMm };
}

export interface ShellCut extends Omit<FlatCut, 'before' | 'moveMm' | 'colourShare'> {
  /** Skin of the shell that stays on the body, and skin of the body that comes off with the shell, mm2. */
  leftMm2: number;
  biteMm2: number;
  /** How far the edge of the shell is from flat: the farthest it lies from the plane fitted to it, mm. */
  unevenMm: number;
}

/**
 * The one flat cut that takes a shell off: a plane fitted to the edge of `shell` (1 for each of its triangles), turned a little and moved
 * in until the whole edge lies on the shell's side, so that the shell stands on the cut face with its dome up. What comes off is all
 * that lies beyond the plane and is joined to the shell, so skin of the body between the edge and the plane comes with it: the plane
 * that takes least of it and needs least support is given. `gone`: 1 for each triangle of what is cut off before, such as limbs. Null
 * when the shell has no edge or no plane takes it off through one place.
 */
export function shellPlane(mesh: TriMesh, shell: Uint8Array, sizes: FlatCutSizes, gone: Uint8Array | null = null, keep: Uint8Array | null = null, skin = skinFor(mesh)): ShellCut | null {
  const { positions: p, indices: x } = mesh, count = x.length / 3, { near, mid, area } = skin, on = (t: number): boolean => !!shell[t] && !gone?.[t];
  // The edge of the shell, where it meets the body: its middle, and the plane it lies nearest to.
  const edge: number[] = [], centre = [0, 0, 0], inside = [0, 0, 0];
  let length = 0, shellArea = 0;
  for (let t = 0; t < count; t++) {
    if (!on(t)) continue;
    shellArea += area[t]!;
    for (let k = 0; k < 3; k++) {
      inside[k]! += area[t]! * mid[3 * t + k]!;
      const o = near[3 * t + k]!;
      if (o < 0 || shell[o] || gone?.[o]) continue;
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
      edge.push((p[a]! + p[b]!) / 2, (p[a + 1]! + p[b + 1]!) / 2, (p[a + 2]! + p[b + 2]!) / 2, l);
      length += l;
      for (let j = 0; j < 3; j++) centre[j]! += (l * (p[a + j]! + p[b + j]!)) / 2;
    }
  }
  if (!(length > 0) || !(shellArea > 0)) return null;
  for (let k = 0; k < 3; k++) { centre[k]! /= length; inside[k]! /= shellArea; }
  const sums = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < edge.length; i += 4) {
    const dx = edge[i]! - centre[0]!, dy = edge[i + 1]! - centre[1]!, dz = edge[i + 2]! - centre[2]!, l = edge[i + 3]!;
    sums[0]! += l * dx * dx; sums[1]! += l * dx * dy; sums[2]! += l * dx * dz; sums[3]! += l * dy * dy; sums[4]! += l * dy * dz; sums[5]! += l * dz * dz;
  }
  let n1 = thinnest(sums);
  if ((inside[0]! - centre[0]!) * n1[0] + (inside[1]! - centre[1]!) * n1[1] + (inside[2]! - centre[2]!) * n1[2] < 0) n1 = [-n1[0], -n1[1], -n1[2]];
  let unevenMm = 0;
  for (let i = 0; i < edge.length; i += 4) unevenMm = Math.max(unevenMm, Math.abs((edge[i]! - centre[0]!) * n1[0] + (edge[i + 1]! - centre[1]!) * n1[1] + (edge[i + 2]! - centre[2]!) * n1[2]));
  const [u, w] = across(n1), steep = Math.sin((sizes.overhangDeg * Math.PI) / 180), stamp = new Int32Array(count).fill(-1), list: number[] = [];
  for (let t = 0; t < count; t++) if (on(t)) list.push(t);
  const heights = new Float64Array(list.length), order = Uint32Array.from(list, (_, i) => i);
  // Every plane, judged quickly; then the best of them measured as a finished part is.
  interface Try { n: Vec3; turn: number; piece: Piece; quick: number }
  const tries: Try[] = [], other = (q: Piece): number => sizes.shellBite * (q.area - q.own) + sizes.shellLeft * (shellArea - q.own);
  let id = 0;
  for (const turn of [0, ...sizes.shellTurns]) {
    for (let way = 0; way < (turn ? sizes.ways : 1); way++) {
      const f = (way * 2 * Math.PI) / sizes.ways, sin = Math.sin((turn * Math.PI) / 180), cos = Math.cos((turn * Math.PI) / 180), a = Math.cos(f) * sin, b = Math.sin(f) * sin;
      const n = unit([cos * n1[0] + a * u[0] + b * w[0], cos * n1[1] + a * u[1] + b * w[1], cos * n1[2] + a * u[2] + b * w[2]]);
      list.forEach((t, i) => { heights[i] = n[0] * mid[3 * t]! + n[1] * mid[3 * t + 1]! + n[2] * mid[3 * t + 2]!; });
      order.sort((i, k) => heights[i]! - heights[k]!);
      // The top of the dome is where to start from.
      const seed = list[order[order.length - 1]!]!, c = n[0] * centre[0]! + n[1] * centre[1]! + n[2] * centre[2]!;
      let below = 0, at = 0;
      for (const left of sizes.shellLefts) {
        // In until only this share of the shell is still on the body's side.
        while (at < order.length - 1 && below + area[list[order[at]!]!]! <= left * shellArea) below += area[list[order[at++]!]!]!;
        const d = heights[order[at]!]! - c, q: Vec3 = [centre[0]! + d * n[0], centre[1]! + d * n[1], centre[2]! + d * n[2]];
        const piece = pieceAt(mesh, skin, stamp, id++, seed, n, q, Infinity, Infinity, Infinity, steep, shell, null, gone, keep);
        if (piece) tries.push({ n, turn, piece, quick: sizes.supportShare * piece.quick + other(piece) });
      }
    }
  }
  let best: (Try & { need: number; supportMm3: number; touchedMm2: number }) | null = null;
  for (const t of tries.sort((a, b) => a.quick - b.quick).slice(0, sizes.close)) {
    const { supportMm3, touchedMm2 } = supportOf(meshOf(mesh, t.piece.list, t.n, t.piece.middle), [-t.n[0], -t.n[1], -t.n[2]], sizes);
    const need = sizes.supportShare * supportMm3 + sizes.visibleTimes * touchedMm2 + other(t.piece);
    if (!best || need < best.need) best = { ...t, need, supportMm3, touchedMm2 };
  }
  if (!best) return null;
  const triangles = new Uint8Array(count);
  for (const t of best.piece.list) triangles[t] = 1;
  return { plane: { normal: best.n, point: best.piece.middle }, triangles, supportMm3: best.supportMm3, touchedMm2: best.touchedMm2, turnDeg: best.turn, leftMm2: shellArea - best.piece.own, biteMm2: best.piece.area - best.piece.own, unevenMm };
}

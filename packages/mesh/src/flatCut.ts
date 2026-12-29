/**
 * Flat cuts that print. A part that is cut off flat stands on its cut face to print, so the plane decides how it prints: cut square
 * through the joint, an arm that hangs down from the shoulder stands at an angle and needs support. Here the plane is turned and moved
 * near the joint until the part, standing on the face, needs least support: ideally none, no surface leaning over more than the printer
 * can build. Of planes that print as well, the one is taken whose seam lies in a line the model already has: a crease where a limb
 * goes into the body, a step, a change of colour. There the seam does not show (owner, 2026-12-21, after the KitCut add-on for Blender).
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
import { bestWayUp, supportOf, wayOf, type WayUp } from './wayUp';

export interface FlatCutSizes {
  /** A surface leaning over more than this, from upright, needs support. */
  overhangDeg: number;
  /** The support that is told counts what leans over more than this, as the slicer does; `overhangDeg` without it. The cut is chosen by `overhangDeg` all the same. */
  countDeg?: number;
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
   * wholly along a change of colour, or in a crease, `colourGain` of it.
   */
  stay: number;
  inGain: number;
  colourGain: number;
  /**
   * A line the model already has, for a seam to hide in. A triangle lies in one when a change of colour is within `lineMm` of it (1 on
   * the change, 0 at `lineMm`), or when it lies in a crease: the skin within `lineMm` rises around it by `creaseAt` for each mm away,
   * or more (1; less in proportion). Where such a line goes round the limb (`lineRing`), a seam that lies one radius from it on
   * average costs `lineGain` times what leaving the joint costs (see `stay`), less in proportion; turning and moving cost nothing
   * there. Without such a line, a seam wholly in lines takes `colourGain` times that cost off. The plane found is then turned by
   * `fineTurns` degrees and moved by `fineMoves` radii, each time to where the seam lies better in the line, as long as the part
   * needs at most `freeMm3` more support for it.
   */
  lineMm: number;
  creaseAt: number;
  lineGain: number;
  freeMm3: number;
  fineTurns: readonly number[];
  fineMoves: readonly number[];
  /**
   * The line that goes round a limb where it joins the body (`lineRing`): the skin is followed from `ringOut` radii beyond the joint up
   * to triangles that lie at least `ringAt` in a line; at least `ringShare` of the way round must be line. The plane it lies nearest
   * to is tried as the plane of the joint is, moved along itself by `ringMoves` radii; a line further from that plane than `ringFlat`
   * radii is none that a flat cut can follow.
   */
  ringAt: number;
  ringShare: number;
  ringOut: number;
  ringFlat: number;
  ringMoves: readonly number[];
  /**
   * A plane with its seam in the line is also taken when the part needs support standing on its cut face but none lying another way:
   * the `others` planes nearest the line are looked at so, each way up as closely as `otherCare` says (1 as for a finished part).
   */
  others: number;
  otherCare: number;
  /**
   * A plane is only taken when the line in which it really goes through the skin goes round at most `faceMost` times the area that
   * its seam does, and `faceMm2` more: else the cut would run on through something the limb lies against.
   */
  faceMost: number;
  faceMm2: number;
  /** A part that is to print lying another way than on its cut face must lie on at least this much of itself, mm2. */
  liesMm2: number;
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
  /** How much each triangle lies in a line of the model, as far as it was asked for (`lineOf`): -1 for not yet. */
  line?: { of: Float32Array; stamp: Int32Array; paint: Uint8Array | null; lineMm: number; creaseAt: number };
}

/**
 * How much a triangle lies in a line the model already has, 0 to 1: a change of colour close by, or a crease (see `FlatCutSizes.lineMm`).
 * Worked out when it is first asked for, and kept with the skin.
 */
export function lineOf(skin: Skin, paint: Uint8Array | null, { lineMm, creaseAt }: Pick<FlatCutSizes, 'lineMm' | 'creaseAt'>): (t: number) => number {
  const { near, mid, facing, area } = skin, count = area.length;
  if (!skin.line || skin.line.paint !== paint || skin.line.lineMm !== lineMm || skin.line.creaseAt !== creaseAt) skin.line = { of: new Float32Array(count).fill(-1), stamp: new Int32Array(count).fill(-1), paint, lineMm, creaseAt };
  const { of, stamp } = skin.line, far2 = lineMm * lineMm;
  return (t) => {
    if (of[t]! >= 0) return of[t]!;
    const list = [t], x = mid[3 * t]!, y = mid[3 * t + 1]!, z = mid[3 * t + 2]!, fx = facing[3 * t]!, fy = facing[3 * t + 1]!, fz = facing[3 * t + 2]!;
    let rise = 0, all = 0, colour = Infinity;
    stamp[t] = t;
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!, dx = mid[3 * o]! - x, dy = mid[3 * o + 1]! - y, dz = mid[3 * o + 2]! - z, d = Math.hypot(dx, dy, dz);
      if (d > 0) {
        rise += (area[o]! * (dx * fx + dy * fy + dz * fz)) / d;
        all += area[o]!;
      }
      for (let k = 0; k < 3; k++) {
        const m = near[3 * o + k]!;
        if (m < 0) continue;
        if (paint && paint[m] !== paint[o] && paint[m] !== 255 && paint[o] !== 255) colour = Math.min(colour, d);
        if (stamp[m] === t || (mid[3 * m]! - x) ** 2 + (mid[3 * m + 1]! - y) ** 2 + (mid[3 * m + 2]! - z) ** 2 > far2) continue;
        stamp[m] = t;
        list.push(m);
      }
    }
    return (of[t] = Math.max(0, Math.min(1, Math.max(1 - colour / lineMm, all ? rise / all / creaseAt : 0))));
  };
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
  /** How much of the seam lies in a line the model already has, a crease or a change of colour, 0 to 1; and the same for the plane as it was given. */
  lineShare: number;
  lineBefore: number | null;
  /** The line that goes round the limb where it joins the body, if the model has one (`lineRing`): its length, what of the way round has no line, how far it is from flat, mm. */
  ring: (Pick<LineRing, 'lineMm' | 'openMm' | 'unevenMm'> & { /** How far the seam lies from that line, on average and at most, and on average for the plane as it was given, mm. */ offMm: number; farMm: number; offBefore: number | null }) | null;
  /**
   * Set when the part does not stand on its cut face to print: with the seam in the line it would need support so, and lying this way
   * (what points down) it needs this much. `supportMm3` and `touchedMm2` are then still what it would need standing on the face.
   */
  lies: { down: Vec3; supportMm3: number; touchedMm2: number; contactMm2: number } | null;
}

interface Piece {
  list: number[];
  area: number;
  own: number;
  quick: number;
  middle: Vec3;
  seamMm: number;
  colourMm: number;
  lineMm: number;
  /** Along the seam: x, y, z of the middle of each piece of it, and its length. */
  edge: number[];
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
function pieceAt({ positions: p, indices: x }: TriMesh, { near, mid, facing, area }: Skin, stamp: Int32Array, id: number, seed: number, n: Vec3, q: Vec3, blockMm: number, most: number, belowMm: number, steep: number, own: Uint8Array | null, paint: Uint8Array | null, wall: Uint8Array | null, keep: Uint8Array | null, line: ((t: number) => number) | null = null): Piece | null {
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
  const edge: number[] = [];
  let seamMm = 0, colourMm = 0, lineMm = 0;
  for (const h of seam) {
    const t = (h / 3) | 0, o = near[h]!;
    // A side blocked from one triangle and reached from another is no edge.
    if (stamp[o] === id) continue;
    if (keep && (keep[t] || keep[o])) return null;
    const [a, b] = join(h);
    ends.push(a);
    const l = Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    seamMm += l;
    edge.push((p[3 * a]! + p[3 * b]!) / 2, (p[3 * a + 1]! + p[3 * b + 1]!) / 2, (p[3 * a + 2]! + p[3 * b + 2]!) / 2, l);
    for (let k = 0; k < 3; k++) middle[k]! += (l * (p[3 * a + k]! + p[3 * b + k]!)) / 2;
    if (paint && paint[t] !== paint[o] && paint[t] !== 255 && paint[o] !== 255) colourMm += l;
    if (line) lineMm += l * Math.max(line(t), line(o));
  }
  if (!(seamMm > 0)) return null;
  for (const h of walls) join(h);
  if (new Set(ends.map(root)).size !== 1) return null;
  return { list, area: sum, own: mine, quick, middle: [middle[0] / seamMm, middle[1] / seamMm, middle[2] / seamMm], seamMm, colourMm, lineMm, edge };
}

export interface LineRing {
  /** The plane the ring lies nearest to: the normal (length 1) points to the tip, the point is the middle of the ring. */
  plane: Plane;
  /** How long the ring is, how much of the way round has no line (the limb's skin runs on to the body there), mm. */
  lineMm: number;
  openMm: number;
  /** How far the ring is from flat: the farthest it lies from its plane, mm. */
  unevenMm: number;
  /** Along the ring: x, y, z of the middle of each piece of it, and its length. */
  points: number[];
}

/**
 * The line of the model that goes round a limb where it joins the body: the crease where an arm goes into a shell, the hem of a
 * sleeve, the neck under a jaw. From the limb beyond its joint the skin is followed toward the body until a line (`lineOf`, at least
 * `ringAt`) stops it, or `reach` radii from the joint; lines that do not go round (the creases between toes, an eye) are stepped over, as
 * only what borders on the rest of the model counts. Null when less than `ringShare` of the way round is line, when the line lies
 * further from one plane than `ringFlat` radii (a flat cut cannot follow it), or when the skin
 * followed is more than `mostMore` times the limb: then there is no such line and the plane of the joint is all there is.
 */
export function lineRing(mesh: TriMesh, limb: Pick<Limb, 'triangles' | 'plane' | 'neckMm2'>, sizes: Pick<FlatCutSizes, 'lineMm' | 'creaseAt' | 'ringAt' | 'ringShare' | 'ringOut' | 'ringFlat' | 'reach' | 'mostMore'>, paint: Uint8Array | null = null, skin = skinFor(mesh)): LineRing | null {
  const { positions: p, indices: x } = mesh, { near, mid, area } = skin, count = area.length, on = limb.triangles, line = lineOf(skin, paint, sizes);
  const n0 = unit(limb.plane.normal), j = limb.plane.point, radius = Math.sqrt(limb.neckMm2 / Math.PI), far2 = (sizes.reach * radius) ** 2;
  const high = (t: number): number => (mid[3 * t]! - j[0]) * n0[0] + (mid[3 * t + 1]! - j[1]) * n0[1] + (mid[3 * t + 2]! - j[2]) * n0[2];
  const away2 = (t: number): number => (mid[3 * t]! - j[0]) ** 2 + (mid[3 * t + 1]! - j[1]) ** 2 + (mid[3 * t + 2]! - j[2]) ** 2;
  // 1: the limb's side. Out past the joint all of the limb is; from there over the skin, up to a line.
  const side = new Uint8Array(count), list: number[] = [];
  let limbArea = 0, sum = 0;
  for (let t = 0; t < count; t++) {
    if (!on[t]) continue;
    limbArea += area[t]!;
    if (high(t) > sizes.ringOut * radius) {
      side[t] = 1;
      list.push(t);
    }
  }
  if (!list.length) return null;
  for (let i = 0; i < list.length; i++) {
    const t = list[i]!;
    sum += area[t]!;
    if (sum > sizes.mostMore * limbArea) return null;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || side[o] || line(o) >= sizes.ringAt || (!on[o] && away2(o) > far2)) continue;
      side[o] = 1;
      list.push(o);
    }
  }
  // The rest of the model: the largest piece of what was not reached. What else was not reached lies inside lines on the limb.
  const piece = new Int32Array(count).fill(-1);
  let rest = -1, most = 0;
  for (let t = 0, id = 0; t < count; t++) {
    if (side[t] || piece[t]! >= 0) continue;
    const mine = [t];
    let all = 0;
    piece[t] = id;
    for (let i = 0; i < mine.length; i++) {
      all += area[mine[i]!]!;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * mine[i]! + k]!;
        if (o >= 0 && !side[o] && piece[o]! < 0) {
          piece[o] = id;
          mine.push(o);
        }
      }
    }
    if (all > most) [rest, most] = [id, all];
    id++;
  }
  if (rest < 0) return null;
  const ring: number[] = [];
  let lineMm = 0, openMm = 0;
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || piece[o] !== rest) continue;
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
    if (line(o) < sizes.ringAt) {
      openMm += l;
      continue;
    }
    lineMm += l;
    ring.push((p[a]! + p[b]!) / 2, (p[a + 1]! + p[b + 1]!) / 2, (p[a + 2]! + p[b + 2]!) / 2, l);
  }
  if (!(lineMm > 0) || lineMm < sizes.ringShare * (lineMm + openMm)) return null;
  const c: Vec3 = [0, 0, 0], sums = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < ring.length; i += 4) for (let k = 0; k < 3; k++) c[k]! += (ring[i + 3]! * ring[i + k]!) / lineMm;
  for (let i = 0; i < ring.length; i += 4) {
    const dx = ring[i]! - c[0], dy = ring[i + 1]! - c[1], dz = ring[i + 2]! - c[2], l = ring[i + 3]!;
    sums[0]! += l * dx * dx; sums[1]! += l * dx * dy; sums[2]! += l * dx * dz; sums[3]! += l * dy * dy; sums[4]! += l * dy * dz; sums[5]! += l * dz * dz;
  }
  let n = thinnest(sums);
  if (n[0] * n0[0] + n[1] * n0[1] + n[2] * n0[2] < 0) n = [-n[0], -n[1], -n[2]];
  let unevenMm = 0;
  for (let i = 0; i < ring.length; i += 4) unevenMm = Math.max(unevenMm, Math.abs((ring[i]! - c[0]) * n[0] + (ring[i + 1]! - c[1]) * n[1] + (ring[i + 2]! - c[2]) * n[2]));
  return unevenMm > sizes.ringFlat * radius ? null : { plane: { normal: n, point: c }, lineMm, openMm, unevenMm, points: ring };
}

/** The triangles of a piece as a mesh of its own, nothing of it under the plane. */
/** What is told of a piece that was chosen, counted from the angle of the slicer; nothing without `countDeg`. Standing on its cut face, or `lying` another way. */
function toldOf(mesh: TriMesh, piece: Piece, n: Vec3, { countDeg }: { countDeg?: number }, lying?: Vec3): { supportMm3: number; touchedMm2: number } | null {
  if (countDeg === undefined) return null;
  const part = meshOf(mesh, piece.list, n, piece.middle), { mesh: closed, hidden } = lying ? closedOf(part, piece, n) : { mesh: part, hidden: null };
  const { supportMm3, touchedMm2 } = lying ? wayOf(closed, lying, { overhangDeg: countDeg }, 1, hidden) : supportOf(closed, [-n[0], -n[1], -n[2]], { overhangDeg: countDeg });
  return { supportMm3, touchedMm2 };
}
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
/** The area of the cut face that a piece would have: what its seam goes round, seen along the plane's normal, mm2. */
function faceOf(piece: Piece, n: Vec3): number {
  const [u, w] = across(n), m = piece.middle, e = piece.edge, round: { a: number; x: number; y: number }[] = [];
  for (let i = 0; i < e.length; i += 4) {
    const x = (e[i]! - m[0]) * u[0] + (e[i + 1]! - m[1]) * u[1] + (e[i + 2]! - m[2]) * u[2], y = (e[i]! - m[0]) * w[0] + (e[i + 1]! - m[1]) * w[1] + (e[i + 2]! - m[2]) * w[2];
    round.push({ a: Math.atan2(y, x), x, y });
  }
  round.sort((p, q) => p.a - q.a);
  let twice = 0;
  round.forEach((p, i) => { const q = round[(i + 1) % round.length]!; twice += p.x * q.y - q.x * p.y; });
  return Math.abs(twice) / 2;
}
/**
 * The area inside the line in which a plane really goes through the skin at the seam of a piece, mm2: followed from triangle to
 * triangle, each cut exactly where the plane meets it. Infinity when the line does not close.
 */
function sectionArea({ positions: p, indices: x }: TriMesh, { near, mid }: Skin, n: Vec3, piece: Piece): number {
  const m = piece.middle, base = n[0] * m[0] + n[1] * m[1] + n[2] * m[2], [u, w] = across(n), e = piece.edge;
  const high = (v: number): number => n[0] * p[3 * v]! + n[1] * p[3 * v + 1]! + n[2] * p[3 * v + 2]! - base, up = (v: number): boolean => high(v) >= 0;
  const cut = (t: number, k: number): boolean => up(x[3 * t + k]!) !== up(x[3 * t + ((k + 1) % 3)]!);
  // The triangle the plane goes through that lies nearest the seam: one beside any piece of it.
  let start = -1, least = Infinity;
  for (const t of piece.list) {
    if (!cut(t, 0) && !cut(t, 1) && !cut(t, 2)) continue;
    const d = (mid[3 * t]! - e[0]!) ** 2 + (mid[3 * t + 1]! - e[1]!) ** 2 + (mid[3 * t + 2]! - e[2]!) ** 2;
    if (d < least) [start, least] = [t, d];
  }
  if (start < 0) return Infinity;
  const point = (t: number, k: number): [number, number] => {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, ha = high(a), hb = high(b), f = ha / (ha - hb);
    const q = [0, 1, 2].map((i) => p[3 * a + i]! + f * (p[3 * b + i]! - p[3 * a + i]!) - m[i]!) as Vec3;
    return [q[0] * u[0] + q[1] * u[1] + q[2] * u[2], q[0] * w[0] + q[1] * w[1] + q[2] * w[2]];
  };
  let t = start, from = [0, 1, 2].find((k) => cut(start, k))!, twice = 0;
  const first = point(t, from);
  let last = first;
  for (let step = 0; step < x.length; step++) {
    const out = [0, 1, 2].find((k) => k !== from && cut(t, k));
    if (out === undefined) return Infinity;
    const next = point(t, out), o = near[3 * t + out]!;
    twice += last[0] * next[1] - next[0] * last[1];
    last = next;
    if (o < 0) return Infinity;
    // Into the next triangle through the side they share.
    const a = x[3 * t + out]!, b = x[3 * t + ((out + 1) % 3)]!;
    from = [0, 1, 2].find((k) => x[3 * o + k] === b && x[3 * o + ((k + 1) % 3)] === a) ?? -1;
    if (from < 0) return Infinity;
    t = o;
    if (t === start) return Math.abs(twice + last[0] * first[1] - first[0] * last[1]) / 2;
  }
  return Infinity;
}
/** The same closed by its cut face, as a fan from the middle of the seam: near enough to judge how it prints lying another way. `hidden`: 1 for the cut face. */
function closedOf(skin: TriMesh, piece: Piece, n: Vec3): { mesh: TriMesh; hidden: Uint8Array } {
  const { positions: p, indices: x } = skin, m = piece.middle, lows: number[] = [], count = x.length / 3;
  // The points of the skin that lie on the plane, in order around the middle.
  const [u, w] = across(n), base = n[0] * m[0] + n[1] * m[1] + n[2] * m[2];
  for (let v = 0; v < p.length / 3; v++) if (n[0] * p[3 * v]! + n[1] * p[3 * v + 1]! + n[2] * p[3 * v + 2]! - base < 1e-4) lows.push(v);
  const angle = (v: number): number => Math.atan2((p[3 * v]! - m[0]) * w[0] + (p[3 * v + 1]! - m[1]) * w[1] + (p[3 * v + 2]! - m[2]) * w[2], (p[3 * v]! - m[0]) * u[0] + (p[3 * v + 1]! - m[1]) * u[1] + (p[3 * v + 2]! - m[2]) * u[2]);
  const round = lows.map((v) => ({ v, a: angle(v) })).sort((a, b) => a.a - b.a), positions = new Float32Array(p.length + 3), indices = new Uint32Array(x.length + 3 * round.length), hidden = new Uint8Array(count + round.length);
  positions.set(p);
  positions.set(m, p.length);
  indices.set(x);
  // Seen from outside, from under the plane, the fan runs the other way round.
  round.forEach(({ v }, i) => {
    indices.set([p.length / 3, round[(i + 1) % round.length]!.v, v], x.length + 3 * i);
    hidden[count + i] = 1;
  });
  return { mesh: { positions, indices }, hidden };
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
  const n0 = unit(limb.plane.normal), j = limb.plane.point, radius = Math.sqrt(limb.neckMm2 / Math.PI), steep = Math.sin((sizes.overhangDeg * Math.PI) / 180);
  const stamp = new Int32Array(count).fill(-1), line = lineOf(skin, paint, sizes), mostTurn = Math.max(1, ...sizes.turns), mostMove = Math.max(...sizes.moves.map(Math.abs));
  let id = 0;
  interface Try { n: Vec3; q: Vec3; turn: number; move: number; piece: Piece; exact?: { supportMm3: number; touchedMm2: number }; off?: { mean: number; most: number }; ok?: boolean }
  const tilted = (from: Vec3, a: Vec3, b: Vec3, deg: number, way: number): Vec3 => {
    const f = (way * 2 * Math.PI) / sizes.ways, sin = Math.sin((deg * Math.PI) / 180), cos = Math.cos((deg * Math.PI) / 180), g = Math.cos(f) * sin, h = Math.sin(f) * sin;
    return unit([cos * from[0] + g * a[0] + h * b[0], cos * from[1] + g * a[1] + h * b[1], cos * from[2] + g * a[2] + h * b[2]]);
  };
  /** The part that a plane through `q` takes off: `turn` degrees and `move` radii from the plane it was made from. */
  const tryAt = (n: Vec3, q: Vec3, turn: number, move: number): Try | null => {
    const piece = pieceAt(mesh, skin, stamp, id++, seed, n, q, sizes.reach * radius, sizes.mostMore * limbArea, sizes.belowMm, steep, on, paint, null, keep, line);
    return piece && piece.own >= sizes.leastLess * limbArea ? { n, q, turn, move, piece } : null;
  };
  // Around the plane of the joint, and around the plane of the line that goes round the limb where it joins the body, if there is one.
  const ring = lineRing(mesh, limb, sizes, paint, skin), tries: Try[] = [];
  let joint: Try | null = null as Try | null;
  for (const [m, c, moves] of [[n0, j, sizes.moves], ...(ring ? [[ring.plane.normal, ring.plane.point, sizes.ringMoves]] : [])] as [Vec3, Vec3, readonly number[]][]) {
    const [a, b] = across(m);
    for (const turn of [0, ...sizes.turns]) {
      for (let way = 0; way < (turn ? sizes.ways : 1); way++) {
        const n = tilted(m, a, b, turn, way);
        for (const move of moves) {
          const t = tryAt(n, [c[0] + move * radius * m[0], c[1] + move * radius * m[1], c[2] + move * radius * m[2]], turn, move);
          if (t) tries.push(t);
          if (t && m === n0 && !turn && !move) joint = t;
        }
      }
    }
  }
  if (!tries.length) return null;
  const measure = (t: Try): { supportMm3: number; touchedMm2: number } => (t.exact ??= (({ supportMm3, touchedMm2 }) => ({ supportMm3, touchedMm2 }))(supportOf(meshOf(mesh, t.piece.list, t.n, t.piece.middle), [-t.n[0], -t.n[1], -t.n[2]], sizes)));
  // How far the seam lies from the line that goes round the limb, mm on average and at most.
  const off = (t: Try): { mean: number; most: number } => {
    if (t.off || !ring) return t.off ?? { mean: 0, most: 0 };
    const e = t.piece.edge, g = ring.points;
    let sum = 0, most = 0;
    for (let i = 0; i < e.length; i += 4) {
      let d = Infinity;
      for (let k = 0; k < g.length; k += 4) d = Math.min(d, (e[i]! - g[k]!) ** 2 + (e[i + 1]! - g[k + 1]!) ** 2 + (e[i + 2]! - g[k + 2]!) ** 2);
      sum += e[i + 3]! * Math.sqrt(d);
      most = Math.max(most, Math.sqrt(d));
    }
    return (t.off = { mean: sum / t.piece.seamMm, most });
  };
  // What leaving the joint costs: a turn, a move out, skin of the limb left behind; less for a move in, and for a seam along a change of
  // colour. Where a line goes round the limb, what counts instead is how far the seam lies from that line.
  const one = sizes.stay * limbArea * radius, share = (t: Try): number => t.piece.lineMm / t.piece.seamMm;
  const rest = (t: Try): number => (ring
    ? one * (sizes.lineGain * Math.min(1, off(t).mean / radius) + Math.max(0, (limbArea - t.piece.own) / limbArea))
    : one * (t.turn / mostTurn + (t.move > 0 ? t.move : sizes.inGain * t.move) + (limbArea - t.piece.own) / limbArea - sizes.colourGain * share(t)));
  const before = joint ? measure(joint) : null;
  // The best by a quick estimate are measured as a finished part is: support and what leaving the joint or the line costs, together.
  const closer = tries.slice().sort((a, b) => a.piece.quick + rest(a) - b.piece.quick - rest(b)).slice(0, sizes.close);
  if (joint && !closer.includes(joint)) closer.push(joint);
  const needs = (t: Try): number => measure(t).supportMm3 + measure(t).touchedMm2, cost = (t: Try): number => needs(t) + rest(t);
  const nearest = tries.slice().sort((a, b) => rest(a) - rest(b)).slice(0, sizes.others);
  for (const t of nearest) if (!closer.includes(t)) closer.push(t);
  // Only a plane that cuts the limb off where it was judged: the line in which the plane really goes through the skin there must go
  // round no more than the seam does. Where a limb lies against something, the plane can run on through that as one face.
  const ok = (t: Try): boolean => (t.ok ??= sectionArea(mesh, skin, t.n, t.piece) <= sizes.faceMost * faceOf(t.piece, t.n) + sizes.faceMm2);
  const first = closer.slice().sort((a, b) => cost(a) - cost(b)).find(ok);
  if (!first) return null;
  let pick = first;
  // A plane whose seam lies better in the line is taken instead when the part prints well enough with it: standing on its cut face,
  // or lying another way, a leg on its sole. Only the few that lie best in the line are looked at so closely.
  const other = (t: Try): WayUp => {
    const { mesh: closed, hidden } = closedOf(meshOf(mesh, t.piece.list, t.n, t.piece.middle), t.piece, t.n);
    return bestWayUp(closed, { ...sizes, leastMm3: 0, leastShare: 0 }, sizes.otherCare, hidden).best;
  };
  let lies: WayUp | null = null;
  for (const t of ring ? nearest : []) {
    if (rest(t) >= cost(pick) - sizes.freeMm3) break;
    if (!ok(t)) continue;
    const way = other(t);
    // Lying means lying on something: a way that balances the part on an edge is none.
    if (way.contactMm2 < sizes.liesMm2 || way.supportMm3 + way.touchedMm2 + rest(t) >= cost(pick) - sizes.freeMm3) continue;
    [pick, lies] = [t, way];
    break;
  }
  // Turned and moved a little more, to where the seam lies better in the line, as long as it prints as well.
  const start = pick, startLies = lies;
  for (let k = 0; k < Math.max(sizes.fineTurns.length, sizes.fineMoves.length); k++) {
    for (let round = 0; round < 4; round++) {
      const [a, b] = across(pick.n), turn = sizes.fineTurns[k], move = sizes.fineMoves[k], next: (Try | null)[] = [], { n: m, q } = pick;
      if (turn) for (let way = 0; way < sizes.ways; way++) next.push(tryAt(tilted(m, a, b, turn, way), q, pick.turn + turn, pick.move));
      if (move) for (const d of [-move, move]) next.push(tryAt(m, [q[0] + d * radius * m[0], q[1] + d * radius * m[1], q[2] + d * radius * m[2]], pick.turn, pick.move + d));
      const better = next.filter((t): t is Try => !!t && t.turn <= mostTurn + 1e-6 && Math.abs(t.move) <= mostMove + 1e-6 && (!!lies || t.piece.quick <= pick.piece.quick + sizes.freeMm3) && rest(t) < rest(pick) - 1e-9).sort((x, y) => rest(x) - rest(y))[0];
      if (!better) break;
      pick = better;
    }
  }
  if (pick !== start) {
    const way = lies ? other(pick) : null;
    if (!ok(pick) || (way ? way.contactMm2 < sizes.liesMm2 || way.supportMm3 + way.touchedMm2 > lies!.supportMm3 + lies!.touchedMm2 + sizes.freeMm3 : needs(pick) > needs(start) + sizes.freeMm3)) [pick, lies] = [start, startLies];
    else lies = way;
  }
  const { n, piece } = pick, triangles = new Uint8Array(count);
  for (const t of piece.list) triangles[t] = 1;
  return {
    plane: { normal: n, point: piece.middle }, triangles, ...measure(pick), ...toldOf(mesh, piece, n, sizes), before,
    turnDeg: Math.round((Math.acos(Math.max(-1, Math.min(1, n[0] * n0[0] + n[1] * n0[1] + n[2] * n0[2]))) * 1800) / Math.PI) / 10,
    moveMm: (piece.middle[0] - j[0]) * n0[0] + (piece.middle[1] - j[1]) * n0[1] + (piece.middle[2] - j[2]) * n0[2],
    colourShare: piece.colourMm / piece.seamMm, lineShare: share(pick), lineBefore: joint ? share(joint) : null,
    ring: ring ? { lineMm: ring.lineMm, openMm: ring.openMm, unevenMm: ring.unevenMm, offMm: off(pick).mean, farMm: off(pick).most, offBefore: joint ? off(joint).mean : null } : null,
    lies: lies ? { down: lies.down, supportMm3: lies.supportMm3, touchedMm2: lies.touchedMm2, ...toldOf(mesh, piece, n, sizes, lies.down), contactMm2: lies.contactMm2 } : null,
  };
}

export interface ShellCut extends Omit<FlatCut, 'before' | 'moveMm' | 'colourShare' | 'lineShare' | 'lineBefore' | 'ring' | 'lies'> {
  /** Skin of the shell that stays on the body, and skin of the body that comes off with the shell, mm2. */
  leftMm2: number;
  biteMm2: number;
  /** How far the edge of the shell is from flat: the farthest it lies from the plane fitted to it, mm. */
  unevenMm: number;
  /** How far the seam lies from the edge of the shell, on average and at most, mm: one plane cannot follow an edge that bends. */
  offMm: number;
  farMm: number;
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
  const triangles = new Uint8Array(count), seam = best.piece.edge;
  for (const t of best.piece.list) triangles[t] = 1;
  let off = 0, farMm = 0;
  for (let i = 0; i < seam.length; i += 4) {
    let d = Infinity;
    for (let k = 0; k < edge.length; k += 4) d = Math.min(d, (seam[i]! - edge[k]!) ** 2 + (seam[i + 1]! - edge[k + 1]!) ** 2 + (seam[i + 2]! - edge[k + 2]!) ** 2);
    off += seam[i + 3]! * Math.sqrt(d);
    farMm = Math.max(farMm, Math.sqrt(d));
  }
  return { plane: { normal: best.n, point: best.piece.middle }, triangles, supportMm3: best.supportMm3, touchedMm2: best.touchedMm2, ...toldOf(mesh, best.piece, best.n, sizes), turnDeg: best.turn, leftMm2: shellArea - best.piece.own, biteMm2: best.piece.area - best.piece.own, unevenMm, offMm: off / best.piece.seamMm, farMm };
}

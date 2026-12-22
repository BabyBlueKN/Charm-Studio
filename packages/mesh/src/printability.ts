/**
 * Where a part prints badly without support, as it stands or with another side down (W-62a): surfaces that lean over too far,
 * bridges that are too long, and islands that start in mid-air. Advisory, like `wayUp`: an estimate on the mesh that is exported,
 * never a manufacturing measurement, and not compared with a slicer. It changes nothing; pure and synchronous, for a worker.
 *
 * The part is built along `-down`. Heights are measured along it from the lowest point, which lies on the plate. Lean is measured
 * from upright, as in `wayUp`: a wall leans 0°, a ceiling 90°. `mesh` should be closed and connected (`connect`); a mesh whose
 * triangles each have corners of their own (as from STL) is joined by position first, when that loses no triangle.
 *
 * How:
 * - Overhang: a triangle that faces down and leans over more than `overhangDeg`, and does not lie on the plate, on another body
 *   (within `onPlateMm`) or inside one. Touching ones form one patch. A patch fails when it holds at least `minIslandMm2` of
 *   nearly flat surface (`flatDeg`) that is not a bridge; smaller patches are not listed.
 * - Bridge: a nearly flat patch facing down. Straight lines are laid across it in many directions (every 5°, and square to its
 *   longest held sides). A line is held where it leaves the patch if the surface beyond goes on downwards, into material below:
 *   a wall going down from the side, or a surface sloping down along the line. The patch is a bridge when, in some direction,
 *   lines held at both ends make up `BRIDGE_SHARE` of it. Its span is the longest such line in the direction where that is
 *   shortest: the narrowest way across between holds. Spans up to `bridgeWarnMm` are fine and not listed.
 * - Island: slices `layerMm` apart, through the middle of each layer, joined from one slice to the next through the surface between them.
 *   An outline that the surface joins to nothing in the slice below, that does not lie on the plate and does not overlap the
 *   material of the slice below (parts that only touch), starts in mid-air. What grows from it stays one island until it joins
 *   something held from below; it is listed when its outline reaches `minIslandMm2`.
 */
import { MeshError, type TriMesh, type Vec3 } from './types';
import { edges, volumes, weld } from './topology';

export interface PrintCheckSizes {
  /** A surface leaning over more than this from upright needs support. */
  overhangDeg: number;
  /** A surface leaning over at least this far is nearly flat: it prints only as a bridge, held on two sides. */
  flatDeg: number;
  /** Height of the slices that look for islands. */
  layerMm: number;
  /** A bridge longer than this may sag: a warning. */
  bridgeWarnMm: number;
  /** A bridge longer than this sags: a failure. */
  bridgeMaxMm: number;
  /** Islands, flat patches and overhangs smaller than this are specks: none of them is listed, and a smaller flat patch fails nothing. */
  minIslandMm2: number;
  /** What lies this near to the lowest point lies on the plate. */
  onPlateMm: number;
}

/** Per triangle: 0 fine, 1 overhang, 2 bridge, 3 where an island starts, 4 on the plate (it faces down, and the plate holds it). */
export type TriClass = 0 | 1 | 2 | 3 | 4;
export const TRI_CLASS = { fine: 0, overhang: 1, bridge: 2, island: 3, onPlate: 4 } as const satisfies Record<string, TriClass>;

export interface PrintIssue {
  kind: 'overhang' | 'bridge' | 'island';
  severity: 'warn' | 'fail';
  /** Surface of its triangles, mm2; for an island, the largest outline it has before it joins anything held from below. */
  areaMm2: number;
  /** A bridge: the narrowest way across, between the places that hold it, mm. */
  spanMm?: number;
  /** Its lowest point, above the plate along the build direction. */
  zMm: number;
  /** The middle of its triangles, in the coordinates of the mesh. */
  centre: Vec3;
  triangles: Uint32Array;
  /** What it means, in plain words. */
  note: string;
  /** It lies in a closed room inside the part, where support could not be taken out. */
  inside: boolean;
}

export interface PrintCheck {
  /** One `TriClass` per triangle. */
  classes: Uint8Array;
  /** Failures first, then the largest. */
  issues: PrintIssue[];
  /** Surface of the triangles of class 1, and of class 2. */
  overhangMm2: number;
  bridgeMm2: number;
  /** Islands listed. */
  islands: number;
  /** Nothing fails. Warnings may remain. */
  ok: boolean;
}

/** A surface at the limit is fine; this allows for coordinates rounded to float32, degrees. */
const SLACK_DEG = 1e-3;
/** A corner this much lower than an edge holds the edge, mm. */
const BELOW_MM = 1e-4;
/** A flat patch is a bridge when, in one direction, lines that are held at both ends make up this share of it. */
const BRIDGE_SHARE = 0.9;
/** Directions tried across a flat patch, evenly over half a turn, and square to this many of its longest held edges. */
const TURNS = 36;
const HELD_TURNS = 8;
/** Lines across a flat patch in each direction. */
const LINES = 32;
/** Points tested for overlap lie this far inside an outline, mm. */
const INSET_MM = 1e-3;
/** More slices than this would take too long. */
const MOST_LAYERS = 100000;
/** What an outline in a slice stands on: held from below, or a hole (material outside it). Islands are numbered from 0. */
const HELD = -1;
const HOLE = -2;
/** Triangles that are nearly flat, before they are sorted into bridges and overhangs. */
const FLAT = 5;
/** What lies beyond a side of a flat patch: nothing that holds it, a wall going down, or a surface that goes on outwards. */
const FREE_EDGE = 0;
const HELD_EDGE = 1;
const SLOPE_EDGE = 2;

interface Part {
  p: Float32Array;
  x: Uint32Array;
  tris: number;
  /** Per corner: height along the build direction, and two directions across it. */
  h: Float64Array;
  u: Float64Array;
  v: Float64Array;
  h0: number;
  h1: number;
  /** Per triangle: how much it faces down (1: straight down), area, lowest and highest corner. */
  lean: Float64Array;
  area: Float64Array;
  lo: Float64Array;
  hi: Float64Array;
  /** Per side of a triangle (3 * triangle + corner, the side from that corner to the next): the triangle across, or -1. */
  nbr: Int32Array;
  /** Of a closed room inside: a shell that is turned inside out. */
  inner: Uint8Array;
  shells: number;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;
const mm = (q: number): string => q.toFixed(1);

/** Where `mesh` prints badly when `down` points to the plate. See the top of this file. */
export function printCheck(mesh: TriMesh, down: Vec3, sizes: PrintCheckSizes): PrintCheck {
  const { overhangDeg, flatDeg, onPlateMm, minIslandMm2, bridgeWarnMm, bridgeMaxMm, layerMm } = sizes;
  if (!(layerMm > 0) || !Number.isFinite(layerMm)) throw new MeshError('bad-pick', 'The layer height has to be more than 0 mm.');
  const part = prepare(mesh, down), { tris, lean, area, hi, h0, inner } = part, classes = new Uint8Array(tris), issues: PrintIssue[] = [];
  const found = islandsOf(part, sizes);
  for (const island of found) {
    for (const t of island.tris) classes[t] = 3;
    const issue = issueOf(part, 'island', 'fail', island.tris, `Starts in mid-air ${mm(island.zMm)} mm above the plate: it needs support under it.`);
    issue.areaMm2 = island.areaMm2;
    issue.zMm = island.zMm;
    issues.push(issue);
  }
  const steep = overhangDeg + SLACK_DEG >= 90 ? Infinity : Math.sin(rad(overhangDeg + SLACK_DEG)), flat = Math.sin(rad(Math.min(90, flatDeg) - SLACK_DEG));
  for (let t = 0; t < tris; t++) {
    if (classes[t] || !(lean[t]! > steep)) continue;
    classes[t] = !inner[t] && hi[t]! - h0 <= onPlateMm ? 4 : lean[t]! >= flat ? FLAT : 1;
  }
  // What lies on another body, or inside one, is held there.
  if (part.shells > 1) {
    const hanging: number[] = [];
    for (let t = 0; t < tris; t++) if (classes[t] === 1 || classes[t] === FLAT) hanging.push(t);
    if (hanging.length) for (const t of resting(part, hanging, onPlateMm)) classes[t] = 0;
  }
  // Nearly flat patches: a bridge, or an overhang with nothing under it.
  const free = new Uint8Array(tris), flats = regions(part, (t) => classes[t] === FLAT);
  flats.list.forEach((region, r) => {
    let sum = 0;
    for (const t of region) sum += area[t]!;
    const span = sum >= minIslandMm2 ? spanOf(part, region, flats.id, r) : null;
    if (span === null) {
      for (const t of region) {
        classes[t] = 1;
        free[t] = 1;
      }
      return;
    }
    for (const t of region) classes[t] = 2;
    if (span <= bridgeWarnMm) return;
    const fails = span > bridgeMaxMm;
    issues.push(issueOf(part, 'bridge', fails ? 'fail' : 'warn', region, fails ? `Bridge of ${mm(span)} mm, longer than ${bridgeMaxMm} mm: it sags without support.` : `Bridge of ${mm(span)} mm, longer than ${bridgeWarnMm} mm: it may sag.`, span));
  });
  for (const region of regions(part, (t) => classes[t] === 1).list) {
    let sum = 0, loose = 0;
    for (const t of region) {
      sum += area[t]!;
      if (free[t]) loose += area[t]!;
    }
    if (sum < minIslandMm2) continue;
    const fails = loose >= minIslandMm2;
    issues.push(issueOf(part, 'overhang', fails ? 'fail' : 'warn', region, fails ? 'Nearly flat with nothing under it: it droops without support.' : `Leans over more than ${overhangDeg}°: it may droop or print rough without support.`));
  }
  let overhangMm2 = 0, bridgeMm2 = 0;
  for (let t = 0; t < tris; t++) {
    if (classes[t] === 1) overhangMm2 += area[t]!;
    else if (classes[t] === 2) bridgeMm2 += area[t]!;
  }
  issues.sort((a, b) => Number(b.severity === 'fail') - Number(a.severity === 'fail') || b.areaMm2 - a.areaMm2);
  return { classes, issues, overhangMm2, bridgeMm2, islands: found.length, ok: !issues.some((i) => i.severity === 'fail') };
}

function prepare(mesh: TriMesh, down: Vec3): Part {
  const tris = mesh.indices.length / 3, length = Math.hypot(down[0], down[1], down[2]);
  if (!tris) throw new MeshError('bad-file', 'This part is empty.');
  if (mesh.indices.length % 3) throw new MeshError('bad-file', 'This part has a triangle without three corners.');
  if (!(length > 0) || !Number.isFinite(length)) throw new MeshError('bad-pick', 'Choose which way is down.');
  let p = mesh.positions, x = mesh.indices, e = edges(x);
  if (e.open.length) {
    const w = weld(mesh);
    if (w.indices.length === x.length) {
      const f = edges(w.indices);
      if (f.open.length < e.open.length) {
        p = w.positions;
        x = w.indices;
        e = f;
      }
    }
  }
  const points = p.length / 3, up: Vec3 = [-down[0] / length, -down[1] / length, -down[2] / length], [a, b] = across(up);
  const h = new Float64Array(points), u = new Float64Array(points), v = new Float64Array(points);
  for (let i = 0; i < points; i++) {
    const X = p[3 * i]!, Y = p[3 * i + 1]!, Z = p[3 * i + 2]!;
    h[i] = X * up[0] + Y * up[1] + Z * up[2];
    u[i] = X * a[0] + Y * a[1] + Z * a[2];
    v[i] = X * b[0] + Y * b[1] + Z * b[2];
  }
  let h0 = Infinity, h1 = -Infinity;
  for (let i = 0; i < x.length; i++) {
    if (x[i]! >= points) throw new MeshError('bad-file', 'This part refers to corners it does not have.');
    const q = h[x[i]!]!;
    if (q < h0) h0 = q;
    if (q > h1) h1 = q;
  }
  if (!Number.isFinite(h0) || !Number.isFinite(h1)) throw new MeshError('bad-file', 'This part has corners that are not numbers.');
  const lean = new Float64Array(tris), area = new Float64Array(tris), lo = new Float64Array(tris), hi = new Float64Array(tris), inner = new Uint8Array(tris);
  for (let t = 0; t < tris; t++) {
    const i = x[3 * t]!, j = x[3 * t + 1]!, k = x[3 * t + 2]!, A = 3 * i, B = 3 * j, C = 3 * k;
    const ux = p[B]! - p[A]!, uy = p[B + 1]! - p[A + 1]!, uz = p[B + 2]! - p[A + 2]!, vx = p[C]! - p[A]!, vy = p[C + 1]! - p[A + 1]!, vz = p[C + 2]! - p[A + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    area[t] = l / 2;
    lean[t] = l ? -(nx * up[0] + ny * up[1] + nz * up[2]) / l : 0;
    lo[t] = Math.min(h[i]!, h[j]!, h[k]!);
    hi[t] = Math.max(h[i]!, h[j]!, h[k]!);
  }
  if (e.shells > 1) {
    const space = volumes({ positions: p, indices: x }, e.shell, e.shells);
    for (let t = 0; t < tris; t++) inner[t] = Number(space[e.shell[t]!]! < 0);
  }
  return { p, x, tris, h, u, v, h0, h1, lean, area, lo, hi, nbr: neighbours(x), inner, shells: e.shells };
}

/** Two directions across `up`, so that the first, the second and `up` turn as x, y and z do. */
function across(up: Vec3): [Vec3, Vec3] {
  const k = Math.abs(up[0]) < 0.6 ? 0 : 1, e: Vec3 = k ? [0, 1, 0] : [1, 0, 0], d = up[k]!, w = e.map((q, i) => q - d * up[i]!) as Vec3, l = Math.hypot(...w);
  const a = w.map((q) => q / l) as Vec3;
  return [a, [up[1] * a[2] - up[2] * a[1], up[2] * a[0] - up[0] * a[2], up[0] * a[1] - up[1] * a[0]]];
}

/** The triangle across each side, where the two run along it in opposite directions. */
function neighbours(x: Uint32Array): Int32Array {
  const half = x.length, nbr = new Int32Array(half).fill(-1), end = (g: number): number => x[g % 3 === 2 ? g - 2 : g + 1]!;
  let size = 16;
  while (size < 2 * half) size *= 2;
  const table = new Int32Array(size).fill(-1);
  for (let g = 0; g < half; g++) {
    const a = x[g]!, b = end(g), lo = Math.min(a, b), hi = Math.max(a, b);
    let k = Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca6b);
    k = (k ^ (k >>> 15)) & (size - 1);
    for (;;) {
      const o = table[k]!;
      if (o < 0) {
        table[k] = g;
        break;
      }
      if (nbr[o]! < 0 && x[o] === b && end(o) === a) {
        nbr[o] = (g / 3) | 0;
        nbr[g] = (o / 3) | 0;
        break;
      }
      k = (k + 1) & (size - 1);
    }
  }
  return nbr;
}

/** Touching triangles that `pick` takes, each set once. */
function regions({ tris, nbr }: Part, pick: (t: number) => boolean): { list: number[][]; id: Int32Array } {
  const id = new Int32Array(tris).fill(-1), list: number[][] = [];
  for (let s = 0; s < tris; s++) {
    if (id[s] !== -1 || !pick(s)) continue;
    const r = list.length, region = [s];
    id[s] = r;
    for (let i = 0; i < region.length; i++) {
      const t = region[i]!;
      for (let c = 0; c < 3; c++) {
        const n = nbr[3 * t + c]!;
        if (n >= 0 && id[n] === -1 && pick(n)) {
          id[n] = r;
          region.push(n);
        }
      }
    }
    list.push(region);
  }
  return { list, id };
}

function issueOf(P: Part, kind: PrintIssue['kind'], severity: PrintIssue['severity'], list: readonly number[], note: string, spanMm?: number): PrintIssue {
  const { p, x, area, lo, h0, inner } = P, centre: Vec3 = [0, 0, 0];
  let sum = 0, weight = 0, low = Infinity, inside = false;
  for (const t of list) {
    const a = area[t]!, w = a || 1e-12;
    sum += a;
    weight += w;
    if (lo[t]! < low) low = lo[t]!;
    if (inner[t]) inside = true;
    for (let c = 0; c < 3; c++) {
      const i = 3 * x[3 * t + c]!;
      for (let k = 0; k < 3; k++) centre[k]! += (w * p[i + k]!) / 3;
    }
  }
  const issue: PrintIssue = {
    kind,
    severity,
    areaMm2: sum,
    zMm: low - h0,
    centre: centre.map((q) => q / (weight || 1)) as Vec3,
    triangles: Uint32Array.from(list),
    note: inside ? `${note} It lies in a closed room inside, where support could not be taken out.` : note,
    inside,
  };
  if (spanMm !== undefined) issue.spanMm = spanMm;
  return issue;
}

/**
 * The narrowest way across a nearly flat patch between the places that hold it, or null when it is not held on two sides. A line
 * across it is held where it leaves the patch if the surface beyond goes on downwards: a wall that goes down from the edge, or
 * a surface that slopes down along the line.
 */
function spanOf({ x, h, u, v, nbr }: Part, region: readonly number[], id: Int32Array, r: number): number | null {
  // Its outline: au, av, bu, bv per side, and what lies beyond: HELD, FREE, or SLOPE with the rise of that surface per mm, gu and gv.
  const ends: number[] = [], mode: number[] = [], rise: number[] = [], holds: [number, number, number][] = [];
  for (const t of region) {
    for (let c = 0; c < 3; c++) {
      const n = nbr[3 * t + c]!;
      if (n >= 0 && id[n] === r) continue;
      const a = x[3 * t + c]!, b = x[3 * t + ((c + 1) % 3)]!, q = x[3 * t + ((c + 2) % 3)]!, eu = u[b]! - u[a]!, ev = v[b]! - v[a]!, length = Math.hypot(eu, ev);
      let m = FREE_EDGE, gu = 0, gv = 0;
      if (n >= 0) {
        let w = x[3 * n]!;
        for (let k = 1; k < 3 && (w === a || w === b); k++) w = x[3 * n + k]!;
        const wu = u[w]! - u[a]!, wv = v[w]! - v[a]!, beyond = eu * wv - ev * wu, inside = eu * (v[q]! - v[a]!) - ev * (u[q]! - u[a]!);
        if (length > 0 && beyond * inside < 0 && Math.abs(beyond) > BELOW_MM * length) {
          // It goes on outwards: the plane through the side and the corner beyond.
          const db = h[b]! - h[a]!, dw = h[w]! - h[a]!;
          m = SLOPE_EDGE;
          gu = (db * wv - ev * dw) / beyond;
          gv = (eu * dw - db * wu) / beyond;
        } else if (h[w]! < Math.min(h[a]!, h[b]!) - BELOW_MM) m = HELD_EDGE; // a wall or a fold that goes down
        // Square to the side, outwards: does it go down that way?
        const ou = inside > 0 ? ev : -ev, ov = inside > 0 ? -eu : eu;
        if (m === HELD_EDGE || (m === SLOPE_EDGE && gu * ou + gv * ov < 0)) holds.push([eu, ev, length]);
      }
      ends.push(u[a]!, v[a]!, u[b]!, v[b]!);
      mode.push(m);
      rise.push(gu, gv);
    }
  }
  if (!holds.length) return null;
  const heldTo = (e: number, du: number, dv: number): boolean => mode[e] === HELD_EDGE || (mode[e] === SLOPE_EDGE && rise[2 * e]! * du + rise[2 * e + 1]! * dv < -1e-9);
  const turns: number[] = [];
  for (let i = 0; i < TURNS; i++) turns.push((Math.PI * i) / TURNS);
  holds.sort((a, b) => b[2] - a[2]);
  for (const [du, dv] of holds.slice(0, HELD_TURNS)) {
    const turn = ((Math.atan2(du, -dv) % Math.PI) + Math.PI) % Math.PI;
    if (!turns.some((q) => Math.abs(q - turn) < 1e-6 || Math.abs(q - turn) > Math.PI - 1e-6)) turns.push(turn);
  }
  let best: number | null = null;
  for (const turn of turns) {
    // Lines along (cx, cy), placed across it at s.
    const cx = Math.cos(turn), cy = Math.sin(turn);
    let s0 = Infinity, s1 = -Infinity;
    for (let i = 0; i < ends.length; i += 2) {
      const s = -cy * ends[i]! + cx * ends[i + 1]!;
      if (s < s0) s0 = s;
      if (s > s1) s1 = s;
    }
    const step = (s1 - s0) / LINES;
    if (!(step > 0)) continue;
    const hits: { at: number; edge: number }[][] = Array.from({ length: LINES }, () => []);
    for (let e = 0; e < mode.length; e++) {
      const au = ends[4 * e]!, av = ends[4 * e + 1]!, bu = ends[4 * e + 2]!, bv = ends[4 * e + 3]!, sa = -cy * au + cx * av, sb = -cy * bu + cx * bv;
      if (sa === sb) continue;
      const lo = Math.min(sa, sb), hi = Math.max(sa, sb), j0 = Math.max(0, Math.ceil((lo - s0) / step - 0.5) - 1), j1 = Math.min(LINES - 1, Math.ceil((hi - s0) / step - 0.5));
      for (let j = j0; j <= j1; j++) {
        const s = s0 + (j + 0.5) * step;
        if (s < lo || s >= hi) continue;
        const f = (s - sa) / (sb - sa);
        hits[j]!.push({ at: cx * (au + f * (bu - au)) + cy * (av + f * (bv - av)), edge: e });
      }
    }
    let all = 0, bridged = 0, longest = 0;
    for (const line of hits) {
      line.sort((a, b) => a.at - b.at);
      for (let i = 0; i + 1 < line.length; i += 2) {
        const a = line[i]!, b = line[i + 1]!, length = b.at - a.at;
        all += length;
        // Entered going along the line, left going on along it.
        if (heldTo(a.edge, -cx, -cy) && heldTo(b.edge, cx, cy)) {
          bridged += length;
          if (length > longest) longest = length;
        }
      }
    }
    if (all > 0 && bridged >= BRIDGE_SHARE * all && (best === null || longest < best)) best = longest;
  }
  return best;
}

/** Points on a triangle, as shares of its corners: the middle, and three that no straight edge of a simple part runs through. */
const SAMPLES = [[1 / 3, 1 / 3, 1 / 3], [0.62, 0.23, 0.15], [0.15, 0.62, 0.23], [0.23, 0.15, 0.62]] as const;

/**
 * Of `list`, the triangles that lie on another body (a surface facing up at most `nearMm` under them) or inside one (more
 * surfaces facing down than up under them), at every point of `SAMPLES`. A vertical line from each point is met with the
 * triangles in a grid across the build direction.
 */
function resting({ x, u, v, h, lean, tris }: Part, list: readonly number[], nearMm: number): number[] {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < x.length; i++) {
    const q = x[i]!;
    if (u[q]! < u0) u0 = u[q]!;
    if (u[q]! > u1) u1 = u[q]!;
    if (v[q]! < v0) v0 = v[q]!;
    if (v[q]! > v1) v1 = v[q]!;
  }
  const n = Math.min(512, Math.max(16, Math.ceil(Math.sqrt(tris)))), cell = Math.max(u1 - u0, v1 - v0, 1e-9) / n;
  const cols = Math.floor((u1 - u0) / cell) + 1, rows = Math.floor((v1 - v0) / cell) + 1, start = new Int32Array(cols * rows + 1);
  const col = (q: number): number => Math.min(cols - 1, Math.max(0, Math.floor((q - u0) / cell)));
  const row = (q: number): number => Math.min(rows - 1, Math.max(0, Math.floor((q - v0) / cell)));
  const grid: Grid = { u0, v0, cell, cols, rows };
  const cellsOf = (t: number, use: (c: number) => void): void => {
    const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!;
    coveredCells(grid, [u[a]!, u[b]!, u[c]!], [v[a]!, v[b]!, v[c]!], use);
  };
  // Upright triangles never lie across a vertical line.
  for (let t = 0; t < tris; t++) {
    if (lean[t]) cellsOf(t, (c) => {
      start[c + 1]!++;
    });
  }
  for (let c = 0; c < cols * rows; c++) start[c + 1]! += start[c]!;
  const bins = new Int32Array(start[cols * rows]!), fill = start.slice(0, cols * rows);
  for (let t = 0; t < tris; t++) {
    if (lean[t]) cellsOf(t, (c) => {
      bins[fill[c]!++] = t;
    });
  }
  const heightAt = (o: number, pu: number, pv: number): number => {
    const i = x[3 * o]!, j = x[3 * o + 1]!, k = x[3 * o + 2]!, au = u[j]! - u[i]!, av = v[j]! - v[i]!, bu = u[k]! - u[i]!, bv = v[k]! - v[i]!, d = au * bv - bu * av;
    if (!d) return NaN;
    const s = ((pu - u[i]!) * bv - bu * (pv - v[i]!)) / d, q = (au * (pv - v[i]!) - (pu - u[i]!) * av) / d;
    return s < 0 || q < 0 || s + q > 1 ? NaN : h[i]! + s * (h[j]! - h[i]!) + q * (h[k]! - h[i]!);
  };
  const out: number[] = [];
  for (const t of list) {
    const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!;
    let all = true;
    for (const [wa, wb, wc] of SAMPLES) {
      const pu = wa * u[a]! + wb * u[b]! + wc * u[c]!, pv = wa * v[a]! + wb * v[b]! + wc * v[c]!, ph = wa * h[a]! + wb * h[b]! + wc * h[c]!, at = row(pv) * cols + col(pu);
      let wind = 0, near = false;
      for (let i = start[at]!; i < start[at + 1]! && !near; i++) {
        const o = bins[i]!, z = o === t ? NaN : heightAt(o, pu, pv);
        if (!(z <= ph + BELOW_MM)) continue;
        if (lean[o]! < 0 && z >= ph - nearMm) near = true;
        else if (z < ph - BELOW_MM) wind += lean[o]! > 0 ? 1 : -1;
      }
      if (!near && wind <= 0) {
        all = false;
        break;
      }
    }
    if (all) out.push(t);
  }
  return out;
}

/** A grid of square cells across the build direction, from `u0`, `v0`. */
export interface Grid { u0: number; v0: number; cell: number; cols: number; rows: number }

/**
 * The cells of `grid` that a triangle with corners at `pu`, `pv` covers, row by row (exported for its test): the part of it
 * between the lines of a row reaches from the least to the most u of its corners in the row and of where its sides cross
 * those lines. A long slanted triangle so takes a band of cells, not its whole box. A little slack keeps a point on a side in
 * a cell of the triangle. Points beyond the grid count in its edge cells.
 */
export function coveredCells({ u0, v0, cell, cols, rows }: Grid, pu: readonly number[], pv: readonly number[], use: (c: number) => void): void {
  const pad = cell * 1e-6, col = (q: number): number => Math.min(cols - 1, Math.max(0, Math.floor((q - u0) / cell)));
  const row = (q: number): number => Math.min(rows - 1, Math.max(0, Math.floor((q - v0) / cell)));
  const r0 = row(Math.min(pv[0]!, pv[1]!, pv[2]!) - pad), r1 = row(Math.max(pv[0]!, pv[1]!, pv[2]!) + pad);
  for (let r = r0; r <= r1; r++) {
    // The row's lines, open at the first and last row of the triangle.
    const lo = r === r0 ? -Infinity : v0 + r * cell - pad, hi = r === r1 ? Infinity : v0 + (r + 1) * cell + pad;
    let uLo = Infinity, uHi = -Infinity;
    for (let i = 0; i < 3; i++) {
      const ua = pu[i]!, va = pv[i]!, ub = pu[(i + 1) % 3]!, vb = pv[(i + 1) % 3]!;
      if (va >= lo && va <= hi) {
        if (ua < uLo) uLo = ua;
        if (ua > uHi) uHi = ua;
      }
      if (va === vb) continue;
      for (let side = 0; side < 2; side++) {
        const line = side ? hi : lo;
        if (!Number.isFinite(line) || (line - va) * (line - vb) > 0) continue;
        const q = ua + ((line - va) / (vb - va)) * (ub - ua);
        if (q < uLo) uLo = q;
        if (q > uHi) uHi = q;
      }
    }
    if (uLo > uHi) continue;
    const k1 = col(uHi + pad);
    for (let k = col(uLo - pad); k <= k1; k++) use(r * cols + k);
  }
}

/** One slice: its outlines as u, v points, each the end of the step through triangle `tri` of the same number. */
interface Layer {
  pts: number[];
  tri: number[];
  /** First point of each outline, and one past its last. */
  start: number[];
  end: number[];
  /** Positive around material, negative around a hole. */
  area: number[];
  /** u0, v0, u1, v1 per outline. */
  box: number[];
  /** HELD, HOLE, or the island it belongs to. */
  state: number[];
}
/** Surface between two slices that hangs together. */
interface Comp { held: boolean; chains: number[]; low: number; down: number[]; fresh: number }
interface Chain { parent: number; mostMm2: number; zMm: number; tris: number[] }
interface Island { tris: number[]; zMm: number; areaMm2: number }

function islandsOf(P: Part, { layerMm, minIslandMm2, onPlateMm }: PrintCheckSizes): Island[] {
  const { x, tris, h, u, v, h0, h1, lo, hi, nbr, lean } = P, at = (k: number): number => h0 + (k + 0.5) * layerMm;
  if ((h1 - h0) / layerMm > MOST_LAYERS) throw new MeshError('bad-pick', `This part is too tall for slices of ${layerMm} mm.`);
  let layers = Math.max(0, Math.ceil((h1 - h0) / layerMm - 0.5));
  while (layers > 0 && at(layers - 1) > h1) layers--;
  while (at(layers) <= h1) layers++;
  // Triangles by the first slice that passes through them.
  const offset = new Int32Array(layers + 1), first = new Int32Array(tris);
  for (let t = 0; t < tris; t++) {
    const l = lo[t]!;
    let s = Math.max(0, Math.floor((l - h0) / layerMm - 0.5) + 1);
    while (s > 0 && at(s - 1) > l) s--;
    while (at(s) <= l) s++;
    first[t] = s < layers && at(s) <= hi[t]! ? s : -1;
    if (first[t]! >= 0) offset[s + 1]!++;
  }
  for (let k = 0; k < layers; k++) offset[k + 1]! += offset[k]!;
  const order = new Int32Array(offset[layers]!), fill = offset.slice(0, layers);
  for (let t = 0; t < tris; t++) if (first[t]! >= 0) order[fill[first[t]!]!++] = t;

  const mark = [new Int32Array(tris).fill(-1), new Int32Array(tris).fill(-1)], loopOf = [new Int32Array(tris), new Int32Array(tris)];
  const compK = new Int32Array(tris).fill(-1), compOf = new Int32Array(tris), chains: Chain[] = [], active: number[] = [];
  const find = (c: number): number => {
    while (chains[c]!.parent !== c) c = chains[c]!.parent = chains[chains[c]!.parent]!.parent;
    return c;
  };
  const join = (list: readonly number[], area: number): number => {
    const root = find(list[0]!), top = chains[root]!;
    for (const c of list) {
      const r = find(c);
      if (r === root) continue;
      chains[r]!.parent = root;
      top.mostMm2 = Math.max(top.mostMm2, chains[r]!.mostMm2);
    }
    top.mostMm2 = Math.max(top.mostMm2, area);
    return root;
  };
  let below: Layer | null = null;
  for (let k = 0; k < layers; k++) {
    const z = at(k), zb = k ? at(k - 1) : -Infinity, me = mark[k & 1]!, myLoop = loopOf[k & 1]!, was = mark[(k & 1) ^ 1]!, wasLoop = loopOf[(k & 1) ^ 1]!;
    let w = 0;
    for (const t of active) if (hi[t]! >= z) active[w++] = t;
    active.length = w;
    for (let i = offset[k]!; i < offset[k + 1]!; i++) active.push(order[i]!);
    // Outlines: from the side where a triangle is entered (going down) to the side where it is left (going up), material on the left.
    const L: Layer = { pts: [], tri: [], start: [], end: [], area: [], box: [], state: [] };
    for (const t0 of active) {
      if (me[t0] === k) continue;
      const loop = L.start.length;
      L.start.push(L.tri.length);
      for (let t = t0; ;) {
        me[t] = k;
        myLoop[t] = loop;
        let c = 0;
        while (c < 2 && !(h[x[3 * t + c]!]! < z && h[x[3 * t + ((c + 1) % 3)]!]! >= z)) c++;
        const i = x[3 * t + c]!, j = x[3 * t + ((c + 1) % 3)]!, f = (z - h[i]!) / (h[j]! - h[i]!);
        L.pts.push(u[i]! + f * (u[j]! - u[i]!), v[i]! + f * (v[j]! - v[i]!));
        L.tri.push(t);
        const n = nbr[3 * t + c]!;
        if (n < 0 || me[n] === k || !(lo[n]! < z && hi[n]! >= z)) break;
        t = n;
      }
      const s = L.start[loop]!, e = L.tri.length;
      L.end.push(e);
      let A = 0, u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
      for (let q = s; q < e; q++) {
        const r = q + 1 < e ? q + 1 : s, au = L.pts[2 * q]!, av = L.pts[2 * q + 1]!;
        A += au * L.pts[2 * r + 1]! - L.pts[2 * r]! * av;
        if (au < u0) u0 = au;
        if (au > u1) u1 = au;
        if (av < v0) v0 = av;
        if (av > v1) v1 = av;
      }
      L.area.push(A / 2);
      L.box.push(u0, v0, u1, v1);
    }
    // The surface between this slice and the one below, from triangle t0 on: what it reaches in the slice below.
    const comps: Comp[] = [];
    const compAt = (t0: number): Comp => {
      if (compK[t0] === k) return comps[compOf[t0]!]!;
      const c: Comp = { held: false, chains: [], low: Infinity, down: [], fresh: -1 }, id = comps.length, stack = [t0];
      comps.push(c);
      compK[t0] = k;
      compOf[t0] = id;
      while (stack.length) {
        const t = stack.pop()!;
        if (lo[t]! < c.low) c.low = lo[t]!;
        if (lean[t]! > 0) c.down.push(t);
        if (lo[t]! < zb && was[t] === k - 1) {
          const s = below?.state[wasLoop[t]!];
          if (s === HELD) c.held = true;
          else if (s !== undefined && s >= 0) {
            const r = find(s);
            if (!c.chains.includes(r)) c.chains.push(r);
          }
        }
        for (let e = 0; e < 3; e++) {
          const n = nbr[3 * t + e]!;
          if (n < 0 || compK[n] === k) continue;
          const a = h[x[3 * t + e]!]!, b = h[x[3 * t + ((e + 1) % 3)]!]!;
          if (Math.max(a, b) < zb || Math.min(a, b) >= z) continue;
          compK[n] = k;
          compOf[n] = id;
          stack.push(n);
        }
      }
      return c;
    };
    for (let l = 0; l < L.start.length; l++) {
      const area = L.area[l]!, s = L.start[l]!, e = L.end[l]!;
      if (!(area > 0)) {
        L.state.push(HOLE);
        continue;
      }
      // Quickly: a triangle that the slice below passes through too, in an outline held from below.
      let held = false;
      for (let q = s; q < e && !held; q++) {
        const t = L.tri[q]!;
        held = lo[t]! < zb && was[t] === k - 1 && below?.state[wasLoop[t]!] === HELD;
      }
      if (held) {
        L.state.push(HELD);
        continue;
      }
      const c = compAt(L.tri[s]!);
      if (!c.held && !c.chains.length && c.fresh < 0) {
        if (c.low - h0 <= onPlateMm || (below !== null && overlaps(L, l, below))) c.held = true;
        else {
          c.fresh = chains.length;
          chains.push({ parent: c.fresh, mostMm2: area, zMm: c.low - h0, tris: c.down.length ? c.down : L.tri.slice(s, e) });
        }
      }
      L.state.push(c.held ? HELD : join(c.fresh >= 0 ? [c.fresh, ...c.chains] : c.chains, area));
    }
    below = L;
  }
  // Islands that grew together are one.
  const groups = new Map<number, Island>(), seen = new Uint8Array(tris);
  for (let c = 0; c < chains.length; c++) {
    const r = find(c), chain = chains[c]!;
    let g = groups.get(r);
    if (!g) {
      g = { tris: [], zMm: chain.zMm, areaMm2: chains[r]!.mostMm2 };
      groups.set(r, g);
    }
    g.zMm = Math.min(g.zMm, chain.zMm);
    for (const t of chain.tris) {
      if (seen[t]) continue;
      seen[t] = 1;
      g.tris.push(t);
    }
  }
  return [...groups.values()].filter((g) => g.areaMm2 >= minIslandMm2);
}

/** Outline `l` of `L` and the material of slice `B` below it overlap: for parts that only touch. */
function overlaps(L: Layer, l: number, B: Layer): boolean {
  for (const [pu, pv] of insidePoints(L, l, 8)) if (materialAt(B, pu, pv)) return true;
  for (let q = 0; q < B.start.length; q++) {
    if (!(B.area[q]! > 0) || !boxesMeet(L, l, B, q)) continue;
    for (const [pu, pv] of insidePoints(B, q, 1)) if (innermost(L, pu, pv) === l) return true;
  }
  return crosses(L, l, B);
}

/**
 * Up to `most` points just inside outline `l`, spread along it. From each of `most` places along it, the first segment long
 * enough to step inside from is used; on a fine mesh many are too short. An outline of only short segments gives its own
 * corners instead, which lie on it and so are only as good as `materialAt` near an edge.
 */
function insidePoints(L: Layer, l: number, most: number): [number, number][] {
  const s = L.start[l]!, e = L.end[l]!, n = e - s, out: [number, number][] = [], step = Math.max(1, Math.floor(n / most));
  for (let q0 = s; q0 < e && out.length < most; q0 += step) {
    for (let q = q0; q < Math.min(e, q0 + step); q++) {
      const r = q + 1 < e ? q + 1 : s, au = L.pts[2 * q]!, av = L.pts[2 * q + 1]!, du = L.pts[2 * r]! - au, dv = L.pts[2 * r + 1]! - av, d = Math.hypot(du, dv);
      if (d > 4 * INSET_MM) {
        out.push([au + du / 2 - (dv / d) * INSET_MM, av + dv / 2 + (du / d) * INSET_MM]);
        break;
      }
    }
  }
  if (!out.length) for (let q = s; q < e && out.length < most; q += step) out.push([L.pts[2 * q]!, L.pts[2 * q + 1]!]);
  return out;
}

/** How often outline `l` winds around a point. */
function winding(L: Layer, l: number, pu: number, pv: number): number {
  const s = L.start[l]!, e = L.end[l]!;
  if (pu < L.box[4 * l]! || pv < L.box[4 * l + 1]! || pu > L.box[4 * l + 2]! || pv > L.box[4 * l + 3]!) return 0;
  let w = 0;
  for (let q = s; q < e; q++) {
    const r = q + 1 < e ? q + 1 : s, au = L.pts[2 * q]!, av = L.pts[2 * q + 1]!, bu = L.pts[2 * r]!, bv = L.pts[2 * r + 1]!;
    const side = (bu - au) * (pv - av) - (pu - au) * (bv - av);
    if (av <= pv) {
      if (bv > pv && side > 0) w++;
    } else if (bv <= pv && side < 0) w--;
  }
  return w;
}

function materialAt(L: Layer, pu: number, pv: number): boolean {
  let w = 0;
  for (let l = 0; l < L.start.length; l++) w += winding(L, l, pu, pv);
  return w > 0;
}

/** The smallest outline of `L` around a point, or -1. */
function innermost(L: Layer, pu: number, pv: number): number {
  let best = -1;
  for (let l = 0; l < L.start.length; l++) if (winding(L, l, pu, pv) !== 0 && (best < 0 || Math.abs(L.area[l]!) < Math.abs(L.area[best]!))) best = l;
  return best;
}

function boxesMeet(L: Layer, l: number, B: Layer, q: number): boolean {
  return L.box[4 * l]! <= B.box[4 * q + 2]! && B.box[4 * q]! <= L.box[4 * l + 2]! && L.box[4 * l + 1]! <= B.box[4 * q + 3]! && B.box[4 * q + 1]! <= L.box[4 * l + 3]!;
}

/** Outline `l` of `L` crosses an outline of `B`. */
function crosses(L: Layer, l: number, B: Layer): boolean {
  const side = (au: number, av: number, bu: number, bv: number, pu: number, pv: number): number => (bu - au) * (pv - av) - (pu - au) * (bv - av);
  const s = L.start[l]!, e = L.end[l]!;
  for (let q = 0; q < B.start.length; q++) {
    if (!boxesMeet(L, l, B, q)) continue;
    const t = B.start[q]!, f = B.end[q]!;
    for (let i = s; i < e; i++) {
      const i2 = i + 1 < e ? i + 1 : s, au = L.pts[2 * i]!, av = L.pts[2 * i + 1]!, bu = L.pts[2 * i2]!, bv = L.pts[2 * i2 + 1]!;
      for (let j = t; j < f; j++) {
        const j2 = j + 1 < f ? j + 1 : t, cu = B.pts[2 * j]!, cv = B.pts[2 * j + 1]!, du = B.pts[2 * j2]!, dv = B.pts[2 * j2 + 1]!;
        if (side(au, av, bu, bv, cu, cv) * side(au, av, bu, bv, du, dv) < 0 && side(cu, cv, du, dv, au, av) * side(cu, cv, du, dv, bu, bv) < 0) return true;
      }
    }
  }
  return false;
}

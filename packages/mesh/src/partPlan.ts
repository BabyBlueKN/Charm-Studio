/**
 * Plans a split of a part for printing: of all the cuts that could be made (straight across, a limb at its joint, an area of one colour
 * with what lies inside it) the one that helps most. Printing comes first: what a cut saves is support, above all support that rests on the
 * finished surface, and the filament changes of a part of several colours. What it costs is the seam that is seen and one part more to glue.
 * Every number is an estimate, judged on a copy with far fewer triangles; the cut itself is made and checked like any other.
 */
import type { Manifold } from 'manifold-3d';
import { prepare, read, type Local, type Plane } from './cut';
import { withSolids, type Engine } from './engine';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';
import { bestWayUp } from './wayUp';
import { fitsStanding, seamsOf, suggestCut, type PlateBox, type SplitSizes } from './autoSplit';

export interface PlanSizes extends SplitSizes {
  /** How much more support counts that rests on the finished surface than on a face that will be hidden. */
  visibleTimes: number;
  /** What one change of filament costs, in mm3 of support: the filament flushed, and the time. */
  changeMm3: number;
  /** Layer height that changes are counted at, mm. */
  layerMm: number;
  /** A seam along the edge of a colour shows less than one through a colour: this share of it. */
  colourSeamShare: number;
  /** An area of colours smaller than this is not split off by itself, mm2. */
  leastAreaMm2: number;
  /** Nor one larger than this share of the part. */
  mostAreaShare: number;
  /** What share of the space under overhangs a slicer fills with support. */
  supportShare: number;
  /** Teeth in the outline of an area of colour smaller than this are smoothed away before it is cut, mm. */
  outlineMm: number;
  /** Patches of colour smaller than this take the colour around them when the parts are saved, mm2. */
  leastPatchMm2: number;
  /** At most so many areas of colour are looked at, the largest. */
  mostAreas: number;
  /** At most so many plans are judged; the search stops there with the best so far. */
  mostTries: number;
  /** An area whose faces turn more than this between two groups, each at least `turnShare` of it, is cut in two where it turns, degrees. */
  turnDeg: number;
  turnShare: number;
  /** Only where one of the two faces straight down or up, at least this much (1 is straight), and the other sideways: */
  turnFlat: number;
  /** at most this much down or up. */
  turnSide: number;
  /** An area that turns this much across the line as over it, 1 for a ball, is round, and stays whole. */
  turnRound: number;
  /** A small area (under `smallShare` of the part) takes in what lies within this of its edge in a hue unlike the hue around it, such as the silver rim of an eye, mm. */
  rimMm: number;
  /** How unlike: distance between hues (colour over brightness), 0 to about 0.8. */
  rimHue: number;
  /**
   * Natural parts first (owner, 2026-12-21): the plan always takes each limb, each small area lying at least `inlayShare` on one limb
   * (eyes and mouth on a head), and one shell: the largest area of its own colour, with at most `shellMainShare` of the main colour in
   * it, and its other piece if it was cut in two where it turns (a belly going on under a tail). The estimates then add what else pays.
   */
  natural: boolean;
  inlayShare: number;
  shellMainShare: number;
  smallShare: number;
  /** A straight cut through the whole part may be planned to print better, not only to fit. Off: such a seam looks unnatural. */
  straightToo?: boolean;
  /** How thick an area of colour is taken to be, to judge how it prints, mm. */
  skinMm: number;
}

/** Something that could be cut off a part along its own edge: a limb, or an area of colours. 1 for each triangle of the part. */
export interface PartCandidate {
  kind: 'limb' | 'colour';
  name: string;
  triangles: Uint8Array;
  /** A limb's joint: the cut is flat there, its normal toward the limb. */
  plane?: Plane;
  /**
   * An area of colour that is cut flat along `plane` like a limb, and not along its own edge: a shell (`shellPlane`). `triangles` is then
   * all that comes off, and it is one of the parts the figure is made of.
   */
  flat?: boolean;
  /** For an area of colour: what of it, once its outline is smoothed, is too small to print in its own colour, and the colour of the area. */
  slivers?: { toMain: Uint32Array; toPiece: Uint32Array; colour: number };
  /** Candidates with the same pair are a mirrored pair, two arms or two eyes: the plan takes both or neither. */
  pair?: string;
  /** The pieces of one area cut in two where it turns (`wrapped`) share this. */
  whole?: number;
  /** An area that bends round without a corner to cut it at: a knob, or the back of a shell. */
  round?: boolean;
  /** One of the parts the figure is made of, whatever else is: a thing of its own colour on a figure whose body stays in one piece (`oneBody`). */
  own?: boolean;
  /** An area on a limb in another colour than the rest of it, such as a glove, a boot or the light end of a tail: in the plan only when it pays. */
  pays?: boolean;
  /** A limb of the colour of the body: it is offered, but the plan leaves it on (`oneBody`). */
  stays?: boolean;
}

export interface PartIdea {
  kind: 'plane' | 'limb' | 'colour';
  name: string;
  /** `natural`: a part the figure is made of, taken whatever the estimates say (owner, 2026-12-21). `same`: it has the colour of the body and stays on it. */
  why: 'size' | 'support' | 'colours' | 'natural' | 'same';
  plane?: Plane;
  triangles?: Uint8Array;
  /** Of an area of colour: cut flat along `plane`, as the candidate had it. */
  flat?: boolean;
  /** What printing the part costs now, and its pieces after the cut, in mm3 of support: estimates. */
  beforeMm3: number;
  afterMm3: number;
  /** What is saved after the seam and the extra part are paid. */
  gainMm3: number;
  /** Its mirrored pair, as the candidate had it: the two go in or out together. */
  pair?: string;
  /** In the plan; else it is offered, but does not pay. What it saves is that of it and its pair, if it has one. */
  chosen: boolean;
  /** Of that, support, and filament changes. */
  supportBeforeMm3: number;
  supportAfterMm3: number;
  changesBefore: number;
  changesAfter: number;
}

/** The copy keeps the shape to about this share of its size. */
const COARSE = 1 / 400;
/** How closely the best ways up are looked for. */
const CLOSE = 0.5;
/** A limb is taken with this much room around it, mm, so that its own surface is inside. */
const ROOM_MM = 1.5;
/** At most this many points of a limb make its outline. */
const POINTS = 4000;

/**
 * Filament changes when these triangles are printed as one piece with `down` to the plate: in each layer, one change fewer than the
 * colours in it. `paint`: a colour for each triangle, 255 for none (a cut face takes whatever is next to it).
 */
export function colourChanges({ positions: p, indices: x }: TriMesh, paint: Uint8Array, on: ((t: number) => boolean) | null, down: Vec3, layerMm: number): number {
  let lo = Infinity;
  const tris = x.length / 3, h = (v: number): number => -(p[3 * v]! * down[0] + p[3 * v + 1]! * down[1] + p[3 * v + 2]! * down[2]);
  for (let t = 0; t < tris; t++) if (!on || on(t)) for (let k = 0; k < 3; k++) lo = Math.min(lo, h(x[3 * t + k]!));
  if (!Number.isFinite(lo)) return 0;
  const layers = new Map<number, number>();
  for (let t = 0; t < tris; t++) {
    const c = paint[t]!;
    if (c === 255 || (on && !on(t))) continue;
    const a = h(x[3 * t]!), b = h(x[3 * t + 1]!), d = h(x[3 * t + 2]!), from = Math.floor((Math.min(a, b, d) - lo) / layerMm), to = Math.floor((Math.max(a, b, d) - lo) / layerMm);
    for (let l = from; l <= to; l++) layers.set(l, (layers.get(l) ?? 0) | (1 << (c % 31)));
  }
  let changes = 0;
  for (const bits of layers.values()) {
    let n = 0;
    for (let b = bits; b; b &= b - 1) n++;
    changes += Math.max(0, n - 1);
  }
  return changes;
}

/**
 * Areas of colours that could be split off: what is not the main colour, joined where it touches, so that an eye comes with its pupil and
 * its light and a shell with its rim. Too small, too large, or the cut faces of earlier cuts, and it is left; of the rest, the `mostAreas`
 * largest. Each outline is smoothed (`outlineMm`); the slivers that leaves, under `leastPatchMm2`, take the colour around them when the parts
 * are saved, and are given with it so that the plan counts them so.
 */
export function colourCandidates(mesh: Local, paint: Uint8Array, sizes: Pick<PlanSizes, 'leastAreaMm2' | 'mostAreaShare' | 'outlineMm' | 'leastPatchMm2' | 'mostAreas' | 'turnDeg' | 'turnShare' | 'turnFlat' | 'turnSide' | 'turnRound' | 'rimMm' | 'rimHue' | 'smallShare'>, rgb?: (t: number) => readonly [number, number, number] | null): PartCandidate[] {
  const { positions: p, indices: x } = mesh, n = x.length / 3, near = neighboursOf(x, p.length / 3);
  let all = 0;
  for (let t = 0; t < n; t++) all += triangleArea(p, x, t);
  const main = mainColour(mesh, paint), seen = new Uint8Array(n), found: { triangles: number[]; area: number }[] = [];
  const other = (t: number): boolean => paint[t] !== 255 && paint[t] !== main;
  for (let t = 0; t < n; t++) {
    if (seen[t] || !other(t)) continue;
    const todo = [t];
    let sum = 0;
    seen[t] = 1;
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]!;
      sum += triangleArea(p, x, u);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && !seen[o] && other(o)) {
          seen[o] = 1;
          todo.push(o);
        }
      }
    }
    if (sum >= sizes.leastAreaMm2 && sum <= sizes.mostAreaShare * all) found.push({ triangles: todo, area: sum });
    // A large area of several colours, such as a shell with its rim, can also come off by parts: each piece of one colour with the smaller
    // pieces it touches, such as the back of a shell with its white edge, leaving the front plates on the body.
    if (sum > sizes.smallShare * all) found.push(...piecesOf(mesh, paint, near, todo).filter((q) => q.area >= sizes.leastAreaMm2 && q.area < sum - 1e-6 && q.area <= sizes.mostAreaShare * all));
  }
  let wholes = 0;
  return found.sort((a, b) => b.area - a.area).slice(0, sizes.mostAreas).flatMap(({ triangles, area }) => {
    const raw = new Uint8Array(n);
    for (const t of triangles) raw[t] = 1;
    const smooth = smoothOutline(mesh, raw, sizes.outlineMm, near);
    // A small area, such as an eye, also takes a rim beside it in another hue, which the palette gave the main colour: its silver rim.
    // After the smoothing, which would take a thin rim away again; its own edge is a line between colours.
    if (rgb && area < sizes.smallShare * all) withRim(mesh, smooth, paint, rgb, near, sizes.rimMm, sizes.rimHue);
    const whole = withoutHoles(mesh, smooth, near), colour = mainColour(mesh, paint, raw, main);
    // Left on the rest, of the area's colours: what is small takes the main colour.
    const toMain = small(mesh, near, (t) => !!raw[t] && !mask(t), sizes.leastPatchMm2);
    function mask(t: number): boolean { return !!whole[t]; }
    // An area that wraps round a corner, such as the yellow of a belly that goes on under a tail, is two parts, met where it turns: one
    // piece would print with support on its finished face (owner, 2026-12-21).
    // A small one never is: an eye, a mouth or the end of a tail is one part.
    const turn = area < sizes.smallShare * all ? null : facings(mesh, whole, sizes), pieces = turn ? wrapped(mesh, whole, sizes, near, turn) : [whole], id = wholes++;
    return pieces.map((on) => {
      // Taken with it, of the main colour: what is small takes the colour of this piece. Left on the rest: only what is beside this piece.
      const toPiece = small(mesh, near, (t) => !!on[t] && paint[t] === main, sizes.leastPatchMm2), mine = pieces.length > 1 ? mainColour(mesh, paint, on, main) : colour;
      const left = pieces.length > 1 ? touching(near, toMain, on, whole) : toMain;
      return { kind: 'colour' as const, name: '', triangles: on, ...(pieces.length > 1 && { whole: id }), ...(turn && pieces.length < 2 && { round: true }), ...(mine >= 0 && { slivers: { toMain: left, toPiece, colour: mine } }) };
    });
  });
}

type Facings = { ts: number[]; group: Uint8Array; ends: [Vec3, Vec3]; total: number; /** How much the faces turn across the line between the groups, against how much they turn over it: 0 for a plain edge, 1 for a ball. */ round: number };
/** The two groups the faces of an area fall in by the way they face; null when they are not more than `turnDeg` apart, or one has under `turnShare` of the area. */
function facings({ positions: p, indices: x }: TriMesh, on: Uint8Array, sizes: Pick<PlanSizes, 'turnDeg' | 'turnShare'>): Facings | null {
  const ts: number[] = [], normals: Vec3[] = [], areas: number[] = [];
  on.forEach((v, t) => {
    if (!v) return;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, d = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
    const m: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...m);
    if (!l) return;
    ts.push(t);
    normals.push(m.map((q) => q / l) as Vec3);
    areas.push(l / 2);
  });
  if (ts.length < 8) return null;
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Two groups by the way they face: start from the two that face most apart, then settle.
  let big = 0;
  areas.forEach((a, i) => { if (a > areas[big]!) big = i; });
  const first = normals[big]!;
  let ends: [Vec3, Vec3] = [first, normals.reduce((w, q) => (dot(q, first) < dot(w, first) ? q : w), first)];
  const group = new Uint8Array(ts.length);
  for (let round = 0; round < 12; round++) {
    const sum: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];
    normals.forEach((q, i) => {
      const g = dot(q, ends[1]) > dot(q, ends[0]) ? 1 : 0;
      group[i] = g;
      for (let k = 0; k < 3; k++) sum[g][k]! += areas[i]! * q[k]!;
    });
    ends = sum.map((v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l) as Vec3; }) as [Vec3, Vec3];
  }
  const total = areas.reduce((s, a) => s + a, 0), share = [0, 0];
  group.forEach((g, i) => { share[g]! += areas[i]!; });
  if (dot(ends[0], ends[1]) > Math.cos((sizes.turnDeg * Math.PI) / 180) || Math.min(share[0]!, share[1]!) < sizes.turnShare * total) return null;
  const [e, f] = ends, spread = (way: Vec3): number => {
    const s = normals.map((n) => dot(n, way) / (Math.hypot(...way) || 1)), mean = s.reduce((sum, v, i) => sum + v * areas[i]!, 0) / total;
    return Math.sqrt(s.reduce((sum, v, i) => sum + areas[i]! * (v - mean) ** 2, 0) / total);
  };
  return { ts, group, ends, total, round: spread([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]) / (spread([f[0] - e[0], f[1] - e[1], f[2] - e[2]]) || 1) };
}

/**
 * An area as one piece, or as two when it wraps round a corner: its faces fall in two groups by the way they face, more than `turnDeg` apart,
 * each with at least `turnShare` of the area, one of them straight down or up (`turnFlat`) and the other sideways (`turnSide`), as a belly that goes on
 * underneath. A back round from left to right, a knob or a boot is one part, and a cut down its middle would only be seen. The line between them is smoothed as an outline is.
 */
export function wrapped({ positions: p, indices: x }: TriMesh, on: Uint8Array, sizes: Pick<PlanSizes, 'turnDeg' | 'turnShare' | 'turnFlat' | 'turnSide' | 'turnRound' | 'outlineMm' | 'leastAreaMm2'>, near = neighboursOf(x, p.length / 3), turn = facings({ positions: p, indices: x }, on, sizes)): Uint8Array[] {
  if (!turn) return [on];
  const { ts, group, ends, total, round } = turn;
  // A corner is where the area goes over to an underside or a top. Halves of a round thing, a knob or a boot, both lie aslant: it stays whole.
  const steep = ends.map((v) => Math.abs(v[2])).sort((a, b) => a - b) as [number, number];
  // A knob that points slanted down has one half below and one to the side, but it turns as much across the line as over it.
  if (steep[0] > sizes.turnSide || steep[1] < sizes.turnFlat || round > sizes.turnRound) return [on];
  const one = new Uint8Array(on.length);
  group.forEach((g, i) => { if (g) one[ts[i]!] = 1; });
  // Smoothed, and kept within the area.
  const a = smoothOutline({ positions: p, indices: x }, one, sizes.outlineMm, near), b = Uint8Array.from(on, (v, t) => v & (1 - a[t]!));
  a.forEach((v, t) => { a[t] = v & on[t]!; });
  // Two whole pieces, each large enough, or the area stays one: the turn alone does not make two printable parts.
  const ok = (q: Uint8Array): boolean => { const all = areaOf(p, x, q); return all >= Math.max(sizes.turnShare * total, sizes.leastAreaMm2) && largestPiece(p, x, near, q) >= 0.98 * all; };
  return ok(a) && ok(b) ? [b, a] : [on];
}

/**
 * `on` with the holes it surrounds taken in, such as the white light in an eye: left on the rest, it would stand as an island in the
 * middle of the seat. A hole is what of the rest touches nothing but `on` and is smaller than `on` itself.
 */
export function withoutHoles({ positions: p, indices: x }: TriMesh, on: Uint8Array, near = neighboursOf(x, p.length / 3)): Uint8Array {
  const n = x.length / 3, out = on.slice(), seen = new Uint8Array(n), most = areaOf(p, x, on);
  for (let t = 0; t < n; t++) {
    if (on[t] || seen[t]) continue;
    const group = [t];
    let sum = 0, open = false, touches = false;
    seen[t] = 1;
    for (let i = 0; i < group.length; i++) {
      const u = group[i]!;
      sum += triangleArea(p, x, u);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o < 0) open = true;
        else if (on[o]) touches = true;
        else if (!seen[o]) { seen[o] = 1; group.push(o); }
      }
    }
    // A loose shell elsewhere touches nothing of `on`: it is no hole in it.
    if (!open && touches && sum < most) for (const u of group) out[u] = 1;
  }
  return out;
}

/**
 * The candidates the figure is made of, by index, as `PlanSizes.natural` says: every limb, the small areas on a limb (eyes, a mouth), and
 * one shell: the largest area of its own colour, with its other piece if it was cut in two where it turns.
 */
export function naturalParts(part: TriMesh, candidates: readonly PartCandidate[], paint: Uint8Array | null, sizes: Pick<PlanSizes, 'smallShare' | 'inlayShare' | 'shellMainShare'>): Set<number> {
  const { positions: p, indices: x } = part, n = x.length / 3, main = paint ? mainColour(part, paint) : -1;
  let all = 0;
  for (let t = 0; t < n; t++) all += triangleArea(p, x, t);
  const out = new Set<number>(), areas = candidates.map((c) => areaOf(p, x, c.triangles));
  const share = (a: Uint8Array, b: Uint8Array, of: number): number => {
    let both = 0;
    for (let t = 0; t < n; t++) if (a[t] && b[t]) both += triangleArea(p, x, t);
    return of > 0 ? both / of : 0;
  };
  candidates.forEach((c, i) => { if (c.kind === 'limb' && !c.stays) out.add(i); });
  const limbs = [...out];
  candidates.forEach((c, i) => { if (c.own) out.add(i); });
  const order = candidates.map((_, i) => i).filter((i) => candidates[i]!.kind === 'colour').sort((a, b) => areas[b]! - areas[a]!);
  // A shell that is already given its flat cut is the shell.
  let shell: PartCandidate | null = candidates.find((c) => c.kind === 'colour' && c.flat) ?? null;
  candidates.forEach((c, i) => { if (c.kind === 'colour' && c.flat) out.add(i); });
  for (const i of order) {
    const c = candidates[i]!, area = areas[i]!;
    if (c.pays) continue;
    if (area < sizes.smallShare * all) {
      if (limbs.some((l) => share(c.triangles, candidates[l]!.triangles, area) >= sizes.inlayShare)) out.add(i);
      continue;
    }
    if (c.flat) continue;
    let ofMain = 0;
    if (paint && main >= 0) for (let t = 0; t < n; t++) if (c.triangles[t] && paint[t] === main) ofMain += triangleArea(p, x, t);
    if (ofMain > sizes.shellMainShare * area || (shell && (shell.whole === undefined || c.whole !== shell.whole))) continue;
    shell ??= c;
    out.add(i);
  }
  return out;
}

/** Of an area, each joined piece of one colour with the smaller pieces it touches. */
function piecesOf({ positions: p, indices: x }: TriMesh, paint: Uint8Array, near: Int32Array, area: readonly number[]): { triangles: number[]; area: number }[] {
  const id = new Map<number, number>(), lists: number[][] = [], sums: number[] = [], inside = new Uint8Array(x.length / 3);
  for (const t of area) inside[t] = 1;
  for (const t of area) {
    if (id.has(t)) continue;
    const k = lists.length, todo = [t];
    let sum = 0;
    id.set(t, k);
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]!;
      sum += triangleArea(p, x, u);
      for (let j = 0; j < 3; j++) {
        const o = near[3 * u + j]!;
        if (o >= 0 && !id.has(o) && paint[o] === paint[t] && inside[o]) { id.set(o, k); todo.push(o); }
      }
    }
    lists.push(todo);
    sums.push(sum);
  }
  if (lists.length < 2) return [];
  const touch = lists.map(() => new Set<number>());
  for (const t of area) for (let j = 0; j < 3; j++) { const o = near[3 * t + j]!, a = id.get(t)!, b = o >= 0 ? id.get(o) : undefined; if (b !== undefined && b !== a) touch[a]!.add(b); }
  return lists.flatMap((own, k) => {
    const with_ = [...touch[k]!].filter((o) => sums[o]! < sums[k]!);
    return with_.length ? [{ triangles: [...own, ...with_.flatMap((o) => lists[o]!)], area: sums[k]! + with_.reduce((s, o) => s + sums[o]!, 0) }] : [];
  });
}

/**
 * Adds to `on`, in place, what lies within `rimMm` of it in a hue unlike the hue just around it (the median over a band from `rimMm` to twice
 * that outside), joined to it through such triangles: the silver rim and white light of an eye, which the palette took for the head's colour.
 * Hue is the colour with its brightness taken out, so shading does not count; `contrast` is the least distance in it, 0 to about 0.8.
 */
function withRim({ positions: p, indices: x }: TriMesh, on: Uint8Array, paint: Uint8Array, rgb: (t: number) => readonly [number, number, number] | null, near: Int32Array, rimMm: number, contrast: number): void {
  const n = x.length / 3, mid = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  const hue = (t: number): Vec3 | null => {
    const c = rgb(t), sum = c ? c[0] + c[1] + c[2] : 0;
    return c && sum > 30 ? [c[0] / sum, c[1] / sum, c[2] / sum] : null;
  };
  // How far outside the area, over the surface, out to twice `rimMm`.
  const far = new Map<number, number>(), todo: number[] = [];
  for (let t = 0; t < n; t++) if (on[t]) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o] && !far.has(o)) { far.set(o, 0); todo.push(o); } }
  for (let i = 0; i < todo.length; i++) {
    const u = todo[i]!, d = far.get(u)!, c = mid(u);
    for (let k = 0; k < 3; k++) {
      const o = near[3 * u + k]!;
      if (o < 0 || on[o]) continue;
      const e = mid(o), step = d + Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]);
      if (step > 2 * rimMm || (far.has(o) && far.get(o)! <= step)) continue;
      if (!far.has(o)) todo.push(o);
      far.set(o, step);
    }
  }
  const band: [number[], number[], number[]] = [[], [], []];
  for (const [t, d] of far) {
    const h = d >= rimMm ? hue(t) : null;
    if (h) for (let k = 0; k < 3; k++) band[k]!.push(h[k]!);
  }
  if (band[0].length < 8) return;
  const local = band.map((v) => v.sort((a, b) => a - b)[v.length >> 1]!);
  const unlike = (t: number): boolean => {
    const h = paint[t] !== 255 && (far.get(t) ?? Infinity) < rimMm ? hue(t) : null;
    return !!h && Math.hypot(h[0] - local[0]!, h[1] - local[1]!, h[2] - local[2]!) > contrast;
  };
  const grow = [...far.keys()].filter((t) => unlike(t) && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && on[o]; }));
  for (const t of grow) on[t] = 1;
  for (let i = 0; i < grow.length; i++) {
    const u = grow[i]!;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * u + k]!;
      if (o >= 0 && !on[o] && unlike(o)) { on[o] = 1; grow.push(o); }
    }
  }
}

/** The area of the largest joined piece of `on`, mm2. */
function largestPiece(p: Float32Array, x: Uint32Array, near: Int32Array, on: Uint8Array): number {
  const seen = new Uint8Array(on.length);
  let most = 0;
  for (let t = 0; t < on.length; t++) {
    if (!on[t] || seen[t]) continue;
    const todo = [t];
    let sum = 0;
    seen[t] = 1;
    while (todo.length) {
      const u = todo.pop()!;
      sum += triangleArea(p, x, u);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && on[o] && !seen[o]) { seen[o] = 1; todo.push(o); }
      }
    }
    most = Math.max(most, sum);
  }
  return most;
}
const areaOf = (p: Float32Array, x: Uint32Array, on: Uint8Array): number => {
  let sum = 0;
  on.forEach((v, t) => { if (v) sum += triangleArea(p, x, t); });
  return sum;
};
/** Of the triangles in `list`, the joined groups that touch `on` or touch nothing of the area at all. */
function touching(near: Int32Array, list: Uint32Array, on: Uint8Array, area: Uint8Array): Uint32Array {
  const inList = new Uint8Array(on.length), seen = new Uint8Array(on.length), out: number[] = [];
  for (const t of list) inList[t] = 1;
  for (const t of list) {
    if (seen[t]) continue;
    const group = [t];
    let mine = false, any = false;
    seen[t] = 1;
    for (let i = 0; i < group.length; i++) {
      const u = group[i]!;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o < 0) continue;
        if (on[o]) mine = true;
        if (area[o]) any = true;
        if (inList[o] && !seen[o]) { seen[o] = 1; group.push(o); }
      }
    }
    if (mine || !any) for (const u of group) out.push(u);
  }
  return Uint32Array.from(out);
}

/** The triangles where `inside` holds that lie in joined pieces smaller than `leastMm2`. */
function small({ positions: p, indices: x }: TriMesh, near: Int32Array, inside: (t: number) => boolean, leastMm2: number): Uint32Array {
  const n = x.length / 3, seen = new Uint8Array(n), out: number[] = [];
  for (let t = 0; t < n; t++) {
    if (seen[t] || !inside(t)) continue;
    const todo = [t];
    let sum = 0;
    seen[t] = 1;
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]!;
      sum += triangleArea(p, x, u);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && !seen[o] && inside(o)) { seen[o] = 1; todo.push(o); }
      }
    }
    if (sum < leastMm2) for (const u of todo) out.push(u);
  }
  return Uint32Array.from(out);
}

/**
 * A choice with its outline smoothed: teeth and notches smaller than about `radiusMm` are taken away, so the cut along it looks clean even
 * where the colours of the model meet in a ragged line. The choice is blurred over the surface and taken where it is more than half; of
 * what that gives, the piece with most of the choice in it is kept. Nothing smaller than one triangle changes when `radiusMm` is 0.
 */
export function smoothOutline({ positions: p, indices: x }: TriMesh, on: Uint8Array, radiusMm: number, near = neighboursOf(x, p.length / 3)): Uint8Array {
  const n = x.length / 3;
  if (!(radiusMm > 0)) return on;
  // Only near the edge can anything change: work on the triangles within reach of it.
  let edge = 0, count = 0;
  for (let t = 0; t < n; t++) {
    if (!on[t]) continue;
    for (let k = 0; k < 3; k++) {
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
      edge += Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
      count++;
    }
  }
  if (!count) return on;
  const h = edge / count, steps = Math.min(400, Math.ceil((radiusMm / h) ** 2)), reach = Math.ceil(2 * Math.sqrt(steps)) + 2;
  const depth = new Int32Array(n).fill(-1), todo: number[] = [];
  for (let t = 0; t < n; t++) {
    if (!on[t]) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && !on[o]) { depth[t] = 0; todo.push(t); break; }
    }
  }
  for (let i = 0; i < todo.length; i++) {
    const u = todo[i]!;
    if (depth[u]! >= reach) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * u + k]!;
      if (o >= 0 && depth[o]! < 0) { depth[o] = depth[u]! + 1; todo.push(o); }
    }
  }
  // Only the triangles near the edge, numbered among themselves; the rest keep their value.
  const local = new Int32Array(n).fill(-1);
  todo.forEach((t, i) => { local[t] = i; });
  const m = todo.length, area = new Float32Array(m);
  let v = new Float32Array(m), w = new Float32Array(m);
  todo.forEach((t, i) => { area[i] = triangleArea(p, x, t); v[i] = on[t]!; });
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < m; i++) {
      const t = todo[i]!;
      let sum = area[i]! * v[i]!, weight = area[i]!;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) continue;
        const j = local[o]!, a = j >= 0 ? area[j]! : area[i]!;
        sum += a * (j >= 0 ? v[j]! : on[o]!);
        weight += a;
      }
      w[i] = sum / weight;
    }
    [v, w] = [w, v];
  }
  const out = Uint8Array.from(on);
  todo.forEach((t, i) => { out[t] = Number(v[i]! > 0.5); });
  // The piece that holds most of the choice; specks the blur left go.
  const seen = new Int32Array(n).fill(-1), share: number[] = [];
  for (let t = 0; t < n; t++) {
    if (!out[t] || seen[t]! >= 0) continue;
    const id = share.length, stack = [t];
    let mine = 0;
    seen[t] = id;
    while (stack.length) {
      const u = stack.pop()!;
      if (on[u]) mine++;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && out[o] && seen[o]! < 0) { seen[o] = id; stack.push(o); }
      }
    }
    share.push(mine);
  }
  if (!share.length) return on;
  let best = 0;
  share.forEach((v, i) => { if (v > share[best]!) best = i; });
  return Uint8Array.from(out, (q, t) => Number(q && seen[t] === best));
}

/** The colour with most area, of all or of `on`; `not` is left out. -1 when there is none. */
function mainColour({ positions: p, indices: x }: TriMesh, paint: Uint8Array, on?: Uint8Array, not = -1): number {
  const area = new Map<number, number>();
  for (let t = 0; t < x.length / 3; t++) if ((!on || on[t]) && paint[t] !== 255 && paint[t] !== not) area.set(paint[t]!, (area.get(paint[t]!) ?? 0) + triangleArea(p, x, t));
  let best = -1, most = 0;
  for (const [c, a] of area) if (a > most) [best, most] = [c, a];
  return best;
}

/** Length of the edge of a choice on the finished surface, mm, the front (-y) counting `frontTimes`. `share`: how much an edge between two triangles counts. */
function edgeOf({ positions: p, indices: x, source }: Local, mask: Uint8Array, frontTimes: number, share: (t: number, o: number) => number = () => 1): number {
  const near = neighboursOf(x, p.length / 3);
  let sum = 0;
  for (let t = 0; t < x.length / 3; t++) {
    if (!mask[t]) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || mask[o] || source[o] === -1 || source[t] === -1) continue;
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, c = 3 * x[3 * t + ((k + 2) % 3)]!;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vz = p[c + 2]! - p[a + 2]!;
      // How much the triangle looks to the front.
      const ny = uz * vx - ux * vz, l = Math.hypot(uy * (p[c + 2]! - p[a + 2]!) - uz * (p[c + 1]! - p[a + 1]!), ny, ux * (p[c + 1]! - p[a + 1]!) - uy * vx) || 1;
      sum += Math.hypot(ux, uy, uz) * (ny < 0 ? 1 + ((frontTimes - 1) * -ny) / l : 1) * share(t, o);
    }
  }
  return sum;
}

/**
 * The cuts that together make a part print best, in no particular order; none when none pays. A part too big for the printer gets the
 * straight cut that helps it fit, and only that. Parts are judged together, as they help together: an arm cut off does little while the
 * other arm still needs support, an eye cut off saves no changes while the mouth keeps its colour in the same layers. So all of them are
 * taken, and then, one at a time, the move (a candidate, or a mirrored pair) whose leaving out saves most is left out, until leaving out any
 * costs more; and the same from none, adding; the better plan is given. A straight cut through the whole part is not planned to print
 * better (only with `straightToo`): its seam would look unnatural.
 */
export function planCuts(engine: Engine, part: Local, plate: PlateBox, sizes: PlanSizes, paint: Uint8Array | null, candidates: readonly PartCandidate[], rgb?: Uint8Array | null): { ideas: PartIdea[]; fits: boolean } {
  // One that fits as it stands needs no straight cut to be looked for: that is worked out from all of the model, and takes long.
  const straight = !sizes.straightToo && fitsStanding(part.positions, plate) ? { fits: true, idea: null } : suggestCut(engine, part, plate, sizes, rgb);
  if (!straight.fits) {
    const i = straight.idea;
    return { fits: false, ideas: !i ? [] : [{ kind: 'plane', name: '', chosen: true, why: 'size', plane: i.plane, beforeMm3: i.beforeMm3, afterMm3: i.afterMm3, gainMm3: Infinity, supportBeforeMm3: i.beforeMm3, supportAfterMm3: i.afterMm3, changesBefore: 0, changesAfter: 0 }] };
  }
  const n = part.indices.length / 3, P = part.positions, X = part.indices;
  const change = (on: ((t: number) => boolean) | null, down: Vec3, colours = paint): number => (colours ? colourChanges(part, colours, on, down, sizes.layerMm) : 0);
  const main = paint ? mainColour(part, paint) : -1;
  const ways = { ...sizes, leastMm3: 0, leastShare: 0 };
  // Every solid made here is let go at the end, also when something fails on the way.
  return withSolids((keep) => {
    const coarse = keep(withSolids((own) => {
      const all = prepare(engine, part, own), whole = own(engine.Manifold.union(all.bodies.map((b) => b.solid()))), box = whole.boundingBox();
      return own(whole.asOriginal()).simplify(Math.hypot(...[0, 1, 2].map((k) => box.max[k]! - box.min[k]!)) * COARSE);
    }));
    const coarseId = coarse.originalID();
    /** What printing a piece costs, as the way-up search counts it (finished surface touched counting `visibleTimes`, too little to stand on), but only the share of the space under overhangs that a slicer fills. */
    /** Support of a piece laid its best way, the faces of its cuts hidden. */
    const judge = (solid: Manifold): { cost: number; support: number; down: Vec3 } => {
      if (solid.isEmpty()) return { cost: 0, support: 0, down: [0, 0, -1] };
      const mesh = read(solid, coarseId), hidden = Uint8Array.from(mesh.source, (s) => Number(s === -1)), { best } = bestWayUp(mesh, ways, CLOSE, hidden);
      return { cost: best.costMm3, support: best.supportMm3, down: best.down };
    };
    // What each candidate is on its own: the room a limb takes out of the part, or the cap an area of colour comes off as.
    const pieces = candidates.map((c) => {
      const line = edgeOf(part, c.triangles, sizes.frontTimes) * sizes.seamMm3 * (c.kind === 'colour' ? sizes.colourSeamShare : 1);
      // Cut flat, a limb or a shell: what the plane takes off, standing as it prints best.
      if (c.plane && (c.kind === 'limb' || c.flat)) {
        const room = roomOf(engine, part, c);
        if (!room) return null;
        keep(room);
        const seen = withSolids((own) => {
          const limb = own(coarse.intersect(room));
          return limb.isEmpty() || limb.volume() < 1e-3 * coarse.volume() ? null : judge(limb);
        });
        return seen && { c, line, room, cost: seen.cost, support: seen.support, down: seen.down };
      }
      const skin = skinOf(part, c.triangles, sizes.skinMm);
      if (!skin) return null;
      const { best } = bestWayUp(skin.mesh, ways, CLOSE, skin.hidden);
      return { c, line, room: null, cost: best.costMm3, support: best.supportMm3, down: best.down };
    }).filter((x): x is NonNullable<typeof x> => !!x);
    // A straight cut right through the body is never made only to print better: it leaves a seam where the figure has none (owner,
    // 2026-12-21). It is made only to fit the printer, above. Kept here, off, should a choice ever ask for it.
    const across = !sizes.straightToo || !straight.idea ? null : (() => {
      const { normal, point } = straight.idea!.plane, k = normal.findIndex((v) => Math.abs(v) > 0.999);
      return { plane: straight.idea!.plane, at: normal[0] * point[0] + normal[1] * point[1] + normal[2] * point[2], line: k < 0 ? 0 : seamsOf(part, rgb ?? null, sizes)(k, point[k]!) * sizes.seamMm3 };
    })();
    const ACROSS = pieces.length, side = new Uint8Array(n);
    if (across) for (let t = 0; t < n; t++) {
      let h = 0;
      for (let k = 0; k < 3; k++) { const v = 3 * X[3 * t + k]!; h += P[v]! * across.plane.normal[0] + P[v + 1]! * across.plane.normal[1] + P[v + 2]! * across.plane.normal[2]; }
      side[t] = h / 3 > across.at ? 1 : 0;
    }
    interface Total { cost: number; support: number; changes: number }
    const memo = new Map<string, Total>();
    // Worked out once: how what is left prints is the same whatever comes off by its colour alone, and the changes of a piece are the
    // same whatever comes off elsewhere.
    const judged = new Map<string, { cost: number; support: number; down: Vec3 }[]>(), changed = new Map<string, number>(), over = pieces.map((a, i) => pieces.map((b, j) => j < i && a.c.triangles.some((v, t) => v && b.c.triangles[t])));
    /** All of printing the part with these cut off. A triangle in two of them goes with the first. */
    let tries = 0;
    const total = (take: readonly number[]): Total => {
      const name = take.join(',');
      const known = memo.get(name);
      if (known) return known;
      tries++;
      const owner = new Int16Array(n).fill(-1);
      const cut = take.includes(ACROSS) && across, some = take.filter((k) => k !== ACROSS);
      for (const k of some) pieces[k]!.c.triangles.forEach((v, t) => { if (v && owner[t]! < 0) owner[t] = k; });
      // Where a smoothed outline left a sliver of one colour in the other, the sliver is too small to print and takes the colour around it, as it does when the parts are saved.
      let colours = paint;
      if (paint && some.some((k) => pieces[k]!.c.slivers)) {
        colours = paint.slice();
        for (const k of some) {
          const sl = pieces[k]!.c.slivers;
          if (!sl) continue;
          for (const t of sl.toPiece) if (owner[t] === k) colours[t] = sl.colour;
          for (const t of sl.toMain) if (owner[t]! < 0 && main >= 0) colours[t] = main;
        }
      }
      const rooms = [...some.filter((k) => pieces[k]!.room), ...(cut ? ['cut'] : [])].join(','), rests = judged.get(rooms) ?? withSolids((own) => {
        let r = coarse;
        for (const k of some) if (pieces[k]!.room) r = own(r.subtract(pieces[k]!.room!));
        return cut ? r.splitByPlane(cut.plane.normal, cut.at).map(own).map(judge) : [judge(r)];
      });
      judged.set(rooms, rests);
      let cost = sizes.partMm3 * take.length + (cut ? cut.line : 0), support = 0, changes = 0;
      rests.forEach((r, i) => {
        cost += r.cost;
        support += r.support;
        changes += change((t) => owner[t]! < 0 && (!cut || side[t] === 1 - i), r.down, colours);
      });
      for (const k of some) {
        const q = pieces[k]!, same = `${k}:${some.filter((j) => over[k]![j]).join(',')}`, ch = (colours === paint ? changed.get(same) : undefined) ?? change((t) => owner[t] === k, q.down, colours);
        if (colours === paint) changed.set(same, ch);
        cost += q.cost + q.line;
        support += q.support;
        changes += ch;
      }
      const out = { cost: cost + changes * sizes.changeMm3, support, changes };
      memo.set(name, out);
      return out;
    };
    // What stays on is only judged at the end, for what taking it off would save.
    const none = total([]), every = [...pieces.map((_, k) => k), ...(across ? [ACROSS] : [])], all = every.filter((k) => k === ACROSS || !pieces[k]!.c.stays);
    // The parts the figure is made of are in every plan; the search only adds or leaves out the others.
    const naturalOf = sizes.natural ? naturalParts(part, candidates, paint, sizes) : new Set<number>();
    const fixed = pieces.map((q, k) => (naturalOf.has(candidates.indexOf(q.c)) ? k : -1)).filter((k) => k >= 0);
    // The search leaves room for saying afterwards what each one adds: two plans each.
    const budget = Math.max(2, sizes.mostTries - 2 * every.length - 2);
    // What goes in or out of the plan in one move: a candidate, or a mirrored pair of them.
    const moves: number[][] = [], paired = new Map<string, number[]>();
    for (const k of all) {
      if (fixed.includes(k)) continue;
      const pair = k === ACROSS ? undefined : pieces[k]!.c.pair;
      if (pair === undefined) moves.push([k]);
      else if (paired.has(pair)) paired.get(pair)!.push(k);
      else { const m = [k]; paired.set(pair, m); moves.push(m); }
    }
    // From all of them, leaving out one move at a time; and from none, adding one at a time. Parts help each other, so either can stop short.
    const search = (start: number[]): number[] => {
      let take = start, now = total(take);
      for (;;) {
        let best: number[] | null = null, bestCost = now.cost;
        for (const m of moves) {
          // Past the budget, only plans already judged are weighed.
          const t = take.includes(m[0]!) ? take.filter((j) => !m.includes(j)) : [...take, ...m].sort((a, b) => a - b);
          if (tries >= budget && !memo.has(t.join(','))) continue;
          const c = total(t).cost;
          if (c < bestCost - 1e-6) [best, bestCost] = [t, c];
        }
        if (!best) return take;
        take = best;
        now = total(take);
      }
    };
    const fromAll = search(all), fromNone = search(fixed);
    const take = total(fromAll).cost <= total(fromNone).cost ? fromAll : fromNone, now = total(take);
    const least = Math.max(sizes.leastSavedMm3, sizes.leastSavedShare * none.cost);
    const pays = fixed.length > 0 || none.cost - now.cost > least, plan = pays ? take : [];
    const ideas: PartIdea[] = every.map((k) => {
      // What this one adds to the rest of the plan, or would add to it.
      const m = moves.find((g) => g.includes(k)) ?? [k], chosen = plan.includes(k);
      const [a, b] = chosen ? [total(plan.filter((j) => !m.includes(j))), total(plan)] : [total(plan), total([...plan, ...m].sort((x, y) => x - y))], q = k === ACROSS ? null : pieces[k]!;
      const why = q?.c.stays ? 'same' as const : fixed.includes(k) ? 'natural' as const : a.changes - b.changes > (sizes.supportShare * (a.support - b.support)) / sizes.changeMm3 ? 'colours' as const : 'support' as const;
      const common = { chosen, why, beforeMm3: a.cost, afterMm3: b.cost, gainMm3: a.cost - b.cost, supportBeforeMm3: a.support, supportAfterMm3: b.support, changesBefore: a.changes, changesAfter: b.changes };
      return q ? { kind: q.c.kind, name: q.c.name, ...(q.c.plane && { plane: q.c.plane }), ...(q.c.flat && { flat: true }), ...(q.c.pair && { pair: q.c.pair }), triangles: q.c.triangles, ...common } : { kind: 'plane' as const, name: '', plane: across!.plane, ...common };
    });
    return { ideas, fits: true };
  });
}

/**
 * Of the ideas that pay, those that are made when only `room` parts may come off; a mirrored pair both or neither. Limbs first: a figure
 * is made of them, and what one saves is no measure of that (a head saves support but has a long seam, so a patch on it can seem to save
 * more). Then what saves most. A pair that does not fit leaves its places to what comes after it.
 */
export function withinRoom<T extends Pick<PartIdea, 'kind' | 'gainMm3' | 'pair' | 'chosen'>>(ideas: readonly T[], room: number, face: (i: T) => boolean = () => false): Set<T> {
  const groups = new Map<string | T, T[]>(), taken = new Set<T>();
  for (const i of ideas) if (i.chosen) groups.set(i.pair ?? i, [...(groups.get(i.pair ?? i) ?? []), i]);
  const rank = (g: T[]): number => (g[0]!.kind === 'limb' ? 2 : face(g[0]!) ? 1 : 0);
  // Not the difference: two that must be made have no end to what they save.
  const order = [...groups.values()].sort((a, b) => rank(b) - rank(a) || (a[0]!.gainMm3 === b[0]!.gainMm3 ? 0 : a[0]!.gainMm3 < b[0]!.gainMm3 ? 1 : -1));
  for (const g of order) {
    if (g.length > room) continue;
    for (const i of g) taken.add(i);
    room -= g.length;
  }
  return taken;
}

/** The solid a limb takes: its own surface a little larger all round, cut flat at the joint. Null when it has too few points. */
function roomOf(engine: Engine, part: Local, c: PartCandidate): Manifold | null {
  const points: Vec3[] = [], count = c.triangles.reduce((s, v) => s + v, 0), every = Math.max(1, Math.floor((count * 3) / POINTS)), { normal, point } = c.plane!, l = Math.hypot(...normal), nn = normal.map((v) => v / l) as Vec3;
  let i = 0;
  for (let t = 0; t < part.indices.length / 3; t++) {
    if (!c.triangles[t]) continue;
    for (let k = 0; k < 3; k++) {
      if (i++ % every) continue;
      const v = 3 * part.indices[3 * t + k]!;
      points.push([part.positions[v]! + ROOM_MM * nn[0], part.positions[v + 1]! + ROOM_MM * nn[1], part.positions[v + 2]! + ROOM_MM * nn[2]]);
    }
  }
  if (points.length < 4) return null;
  const mid = points.reduce((m, q) => m.map((v, k) => v + q[k]! / points.length) as Vec3, [0, 0, 0] as Vec3);
  const grown = points.map((q) => { const d = Math.hypot(...q.map((v, k) => v - mid[k]!)) || 1; return q.map((v, k) => v + ((v - mid[k]!) / d) * ROOM_MM) as Vec3; });
  return withSolids((own) => own(engine.Manifold.hull(grown)).trimByPlane(nn, nn[0] * point[0] + nn[1] * point[1] + nn[2] * point[2]));
}

/**
 * An area of colours as the piece it comes off as, for judging its printing: its own surface with a skin `depthMm` thick behind it. The back
 * and the sides are hidden faces (`hidden`). Only an estimate: the real piece is filled where it sat, and gets a connector.
 */
export function skinOf({ positions: p, indices: x }: TriMesh, on: Uint8Array, depthMm: number): { mesh: TriMesh; hidden: Uint8Array } | null {
  const at = new Map<number, number>(), normal: number[] = [], points: number[] = [], tris: number[] = [], hidden: number[] = [];
  const near = neighboursOf(x, p.length / 3);
  on.forEach((v, t) => {
    if (!v) return;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, d = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
    const m = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) {
      const q = x[3 * t + k]!;
      let i = at.get(q);
      if (i === undefined) {
        at.set(q, (i = points.length / 3));
        points.push(p[3 * q]!, p[3 * q + 1]!, p[3 * q + 2]!);
        normal.push(0, 0, 0);
      }
      for (let j = 0; j < 3; j++) normal[3 * i + j]! += m[j]!;
    }
  });
  const count = points.length / 3;
  if (!count) return null;
  for (let i = 0; i < count; i++) {
    const l = Math.hypot(normal[3 * i]!, normal[3 * i + 1]!, normal[3 * i + 2]!) || 1;
    for (let j = 0; j < 3; j++) points.push(points[3 * i + j]! - (depthMm * normal[3 * i + j]!) / l);
  }
  on.forEach((v, t) => {
    if (!v) return;
    const [a, b, c] = [0, 1, 2].map((k) => at.get(x[3 * t + k]!)!) as [number, number, number];
    tris.push(a, b, c, a + count, c + count, b + count);
    hidden.push(0, 1);
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && on[o]) continue;
      const u = at.get(x[3 * t + k]!)!, w = at.get(x[3 * t + ((k + 1) % 3)]!)!;
      tris.push(w, u, u + count, w, u + count, w + count);
      hidden.push(1, 1);
    }
  });
  return { mesh: { positions: Float32Array.from(points), indices: Uint32Array.from(tris) }, hidden: Uint8Array.from(hidden) };
}

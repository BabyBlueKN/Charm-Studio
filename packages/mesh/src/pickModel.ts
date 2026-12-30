/**
 * What a person can mean when they point at a model, worked out once (CX-56a): pointing at a thigh they mean the leg to its joint, at the
 * black of an eye the whole eye, at a claw that claw and not its foot, and in the middle of a back nothing they could name. `pickPart`
 * looks up what is found here.
 *
 * There are three grounds on which something is a thing of its own:
 *  - it has a colour of its own with a sharp edge: a belly, a blue arm in a yellow shell. Small areas that touch are one thing, an eye;
 *  - it is a limb, which sticks out of the figure even where it runs into the body smoothly and in the same colour (`findLimbs`), taken on
 *    to where its colour ends (`limbAtColour`);
 *  - it stands out behind a short edge or a crease: a claw, an ear, the flame on a tail (`regionTree`).
 * All are weighed by one measure: how much skin lies behind an edge of that cost, where a mm of edge in a crease or between two colours
 * costs next to nothing. What was found on two grounds is one thing: the find with a single edge comes first, for that can be cut along,
 * then the one with the clearer edge.
 */
import { edgeLoops, wayOffLoop, type EdgeLoop, type EdgeLoopSizes } from './edgeLoop';
import { limbAtColour, wholeTail, type LimbEdgeSizes, type LimbLoopSizes } from './limbEdge';
import { findLimbs, sideOf, type Limb, type LimbKind, type LimbSizes } from './limbs';
import { paletteOf } from './palette';
import { regionTree, snapEdge, type RegionTree } from './regions';
import { distance } from './topology';
import type { TriMesh, Vec3 } from './types';
import { cutFrom, edgeAlong, mostlyMade, nearFace, sureKind, type WholeFigure, type WholeSizes } from './wholeFigure';

/** Lengths and areas are for a model 150 mm tall or wide; others are measured as if they were. Only `limbEdge` and `loop` are in true mm. */
export interface PickSizes {
  /** At most so many colours are told apart. */
  mostColours: number;
  /** An area of colour smaller than this (mm2), narrower than this (mm), or with more than this share of its edge soft belongs to what is around it: a speck, the dark line in a groove, light and shade. */
  leastMm2: number;
  thinMm: number;
  softShare: number;
  /** ...and to the small area it lies on, when at least this share of its edge does: the white rim of an eye. */
  rimShare: number;
  /** Areas of colour with less than this share of the skin each that touch are one thing: the black, the white and the light of an eye. */
  smallShare: number;
  /** A thing has at most this share of the skin; what has more is the body. */
  mostShare: number;
  /** A hole in a thing, up to this share of it, comes along: the eyes in a head. */
  holeShare: number;
  /** How much skin a thing has for what its edge costs: at least this many times that of a flat round patch in smooth skin. Half a ball has 2. */
  clear: number;
  /** ...and how much for the flat face it would leave behind: a flat patch has 1, half a ball 2. */
  stands: number;
  /** On a model without colours, an area whose edge lies in a crease but for this share is a thing too, however flat. */
  flushShare: number;
  /** Two finds are one thing when they have this much of the larger in common. */
  same: number;
  /** A limb is still that limb when it goes on to the edge of a colour with up to this many times its skin. */
  root: number;
  /** What sits on a thing with a neck at least this share of the thing's own is a part of it: a tine of an antler, a foot on its leg. */
  branch: number;
  /** The edge of an area goes this far to its crease, that of a limb this far, mm. */
  snapMm: number;
  jointMm: number;
  /** Teeth and waves about this long are evened out of an edge in smooth skin, mm. */
  evenMm: number;
  /** Going over a crease or an edge of colours counts as going this much farther, mm. */
  overMm: number;
  /** A point on the body as near as this to what is chosen makes it reach out to there, mm. */
  reachMm: number;
  /** What has a name for sure on one part of a figure that was cut. */
  cut: WholeSizes;
  limbs: Partial<LimbSizes>;
  limbEdge: LimbEdgeSizes & Pick<LimbLoopSizes, 'tailColourShare' | 'rootMost'>;
  loop: EdgeLoopSizes;
}

/** `area`: it has a colour of its own; `other`: it stands out. No more is known of either. `tip`: what a limb ends in, a flame on a tail. */
export type PickKind = LimbKind | 'eye' | 'mouth' | 'belly' | 'claw' | 'tip' | 'area';

/** Something to choose, or what was chosen: one piece, ready to be cut out. */
export interface PickedArea {
  kind: PickKind;
  side: 'Left' | 'Right' | null;
  /** "Left arm", "Right eye", "Tail"; null when no more is known than that it is there. */
  name: string | null;
  /** It looks like something with a name, but on this part of a cut figure that is not sure: a name by its colour and its place is better. */
  unsure?: true;
  /** Its triangles, ascending. */
  triangles: Uint32Array;
  areaMm2: number;
  /** How clearly it stands out: its skin, in times that of a flat round patch in smooth skin with an edge of the same cost. */
  clear: number;
  /**
   * Its closed edge lines, the longest first, each ready for `placeDots` and `cutAlongLoop`. Nearly always one. A belly that a tail comes
   * out of has two; none means that it hangs on nothing.
   */
  edges: EdgeLoop[];
  /** The way it comes off along its first edge, length 1, and how much of that edge its skin leans out over (`wayOffLoop`). */
  way: Vec3;
  awayShare: number;
}

/** What is worked out once per model. */
export interface PickModel {
  /** All that one click can take, the smallest first. */
  things: readonly PickedArea[];
  /** Why nothing can be chosen on this model, or null. */
  reason: 'bad-mesh' | null;
  /** The way the figure faces: from its eyes, else from its shape. Undefined when nothing tells, and on a part of a cut figure. */
  front?: Vec3;
  /** For `pickPart` and `thingAt` only. */
  inner: PickInner | null;
}

export interface PickInner {
  mesh: TriMesh;
  sizes: PickSizes;
  tree: RegionTree;
  /** Lengths times this are those of a model of the usual size. */
  unit: number;
  skinMm2: number;
  net: PatchNet;
  things: PickedArea[];
  /** The things as their grounds found them, before their edges were moved: neighbours of one colour touch. */
  raw: Uint32Array[];
  /** The smallest thing at each triangle, by its place in `things`, or -1. */
  at: Int32Array;
  /** 1 for each triangle on a face that a cut left, or null when there is none. */
  made: Uint8Array | null;
}

/** The patches of the region tree and their borders: a few thousand of them, soon gone through. Lengths and costs for the usual size. */
export interface PatchNet {
  count: number;
  areaMm2: Float64Array;
  /** The middle of each, and its triangles added up as arrows out of the skin as long as their areas: x, y, z. */
  mid: Float64Array;
  arrow: Float64Array;
  /** Borders of patch r from start[r] to start[r + 1]: to which patch, how long, what an edge along it costs, how far to go over it. */
  start: Int32Array;
  to: Int32Array;
  long: Float64Array;
  cost: Float64Array;
  far: Float64Array;
  /** Triangles of patch r from first[r] to first[r + 1] in `tris`, and how far they reach from its middle, mm. */
  first: Int32Array;
  tris: Uint32Array;
  reach: Float64Array;
}

/** As in `regionTree`. */
const USUAL_MM = 150;
/** What a mm of edge costs in smooth skin of one colour (`regionTree`), and in a perfect crease. */
const SMOOTH = 1.04, CREASED = 0.04;
/** An edge that costs nothing, or none at all, is as clear as this. */
const CLEAREST = 1e4;

/** An area for the cost of its edge; a flat round patch in smooth skin has a little less than 1. */
export const clearness = (areaMm2: number, cost: number, unit: number): number => Math.min(CLEAREST, (4 * Math.PI * areaMm2 * unit * unit) / Math.max(1e-6, cost * cost));

/**
 * Works out what can be chosen on a model: some seconds on a large one, so once, away from the screen. `mesh` has to be connected
 * (`connect`); triangles with source -1 are faces that a cut left. `colours`: red, green, blue from 0 to 255 for each triangle. What is
 * known already can be handed in: the region tree of the same mesh and colours, its limbs, the way the figure faces. `parts`: the areas of a
 * figure of several large colours (`figureParts`): each is a thing, the dress too, and nothing else is, so that a click on hair takes the hair.
 */
export function pickModel(mesh: TriMesh, sizes: PickSizes, known: { colours?: Uint8Array | null; tree?: RegionTree; limbs?: readonly Limb[]; front?: Vec3; /** What this is a part of. */ whole?: WholeFigure; parts?: readonly { triangles: Uint8Array; name: string | null }[] | null } = {}): PickModel {
  if (!isModel(mesh)) return { things: [], reason: 'bad-mesh', inner: null };
  const { positions: p, indices: x } = mesh, n = x.length / 3, made = mesh.source?.includes(-1) ? Uint8Array.from(mesh.source, (s) => (s === -1 ? 1 : 0)) : null;
  // A face that a cut left has a colour like no other.
  const given = known.colours?.length === 3 * n ? known.colours : null, rgb = given?.slice() ?? (made ? new Uint8Array(3 * n).fill(204) : undefined);
  made?.forEach((v, t) => { if (v) rgb!.set([255, 0, 255], 3 * t); });
  const tree = known.tree?.patch.length === n ? known.tree : regionTree(mesh, rgb), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { low[i % 3] = Math.min(low[i % 3]!, p[i]!); high[i % 3] = Math.max(high[i % 3]!, p[i]!); }
  const unit = USUAL_MM / Math.max(...high.map((v, k) => v - low[k]!)), net = netOf(mesh, tree, unit, sizes.overMm);
  const m: PickInner = { mesh, sizes, tree, unit, net, made, skinMm2: net.areaMm2.reduce((a, b) => a + b, 0), things: [], raw: [], at: new Int32Array(n).fill(-1) };
  if (known.parts?.length) {
    const found = known.parts.map(({ triangles, name }) => ({ raw: listed(triangles), name })).filter((q) => q.raw.length).map(({ raw, name }) => ({ raw, thing: { ...pickedOf(m, raw), kind: 'area' as const, name } })).sort((a, b) => a.thing.areaMm2 - b.thing.areaMm2);
    m.raw = found.map((q) => q.raw);
    m.things = found.map((q) => q.thing);
    for (let i = found.length - 1; i >= 0; i--) for (const t of found[i]!.raw) m.at[t] = i;
    return { things: m.things, reason: null, inner: m };
  }
  const paint = given ? paletteOf(mesh, rgb!, sizes.mostColours).of : null;
  made?.forEach((v, t) => { if (v && paint) paint[t] = 255; });
  const areas = paint ? colourThings(m, paint) : [], cut = cutFrom(mesh, known.whole, sizes.cut), floor = low[2]!, tall = high[2]! - floor;
  // The way a part faces is the way the figure faced; when that is not known any more, the way it is seen from in front.
  const front = known.front ?? known.whole?.front ?? (cut ? [0, -1, 0] : frontFromEyes(m, areas, floor, tall)) as Vec3 | undefined;
  const limbs = known.limbs ?? findLimbs(mesh, { ...sizes.limbs, ...(front && { front }) });
  const things = sorted(m, areas, limbs.map((limb) => ({ limb, atColour: () => (!paint ? null : limb.kind === 'tail' ? wholeTail(mesh, paint, limb, sizes.limbEdge, tree.neighbours) : limbAtColour(mesh, paint, limb, sizes.limbEdge, tree.neighbours)?.triangles) ?? limb.triangles })), shapeThings(m, !!given));
  m.raw = things.map((t) => t.raw);
  m.things = things.map(({ list, limb, own }) => ({ ...pickedOf(m, list), kind: limb?.kind ?? (own ? 'area' : 'other') }));
  nameThings(m, things.map((t) => t.limb), front ?? limbs[0]?.front ?? [0, -1, 0], floor, tall, cut);
  // The smallest last, so that it stays.
  for (let i = things.length - 1; i >= 0; i--) for (const t of things[i]!.list) m.at[t] = i;
  const faces = cut ? undefined : front ?? limbs[0]?.front;
  return { things: m.things, reason: null, ...(faces && { front: faces }), inner: m };
}

function isModel({ positions: p, indices: x }: TriMesh): boolean {
  const count = p.length / 3;
  if (x.length < 12 || x.length % 3 || p.length % 3 || x.some((v) => v >= count)) return false;
  let least = Infinity, most = -Infinity;
  for (const v of p) { if (!Number.isFinite(v)) return false; least = Math.min(least, v); most = Math.max(most, v); }
  return most > least;
}

/** The marked triangles as an ascending list, and back. */
export function listed(on: Uint8Array): Uint32Array {
  let count = 0;
  for (let t = 0; t < on.length; t++) if (on[t]) count++;
  const out = new Uint32Array(count);
  for (let t = 0, i = 0; t < on.length; t++) if (on[t]) out[i++] = t;
  return out;
}
export function marked(n: number, list: Iterable<number>): Uint8Array {
  const on = new Uint8Array(n);
  for (const t of list) on[t] = 1;
  return on;
}
/** Whether an ascending list has a triangle in it. */
export function holds(list: Uint32Array, t: number): boolean {
  let a = 0, b = list.length;
  while (a < b) { const c = (a + b) >> 1; if (list[c]! < t) a = c + 1; else b = c; }
  return list[a] === t;
}

/** Adds the arrow out of a triangle, as long as its area, to three numbers of `sum` from `at` on. */
function addArrow({ positions: p, indices: x }: TriMesh, t: number, sum: Float64Array | number[], at: number): void {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  sum[at]! += (uy * vz - uz * vy) / 2;
  sum[at + 1]! += (uz * vx - ux * vz) / 2;
  sum[at + 2]! += (ux * vy - uy * vx) / 2;
}
/** The length of side k of a triangle, mm. */
function sideMm({ positions: p, indices: x }: TriMesh, t: number, k: number): number {
  const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
  return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
}

function netOf(mesh: TriMesh, { patch, neighbours, sideCost, triangleMm2 }: RegionTree, unit: number, overMm: number): PatchNet {
  const { positions: p, indices: x } = mesh, n = patch.length, count = patch.reduce((a, b) => Math.max(a, b), -1) + 1;
  const areaMm2 = new Float64Array(count), mid = new Float64Array(3 * count), arrow = new Float64Array(3 * count), first = new Int32Array(count + 1), tris = new Uint32Array(n), reach = new Float64Array(count);
  const borders = Array.from({ length: count }, () => new Map<number, { long: number; cost: number }>());
  for (let t = 0; t < n; t++) {
    const r = patch[t]!, w = Math.max(1e-12, triangleMm2[t]!);
    areaMm2[r]! += w;
    first[r + 1]!++;
    addArrow(mesh, t, arrow, 3 * r);
    for (let k = 0; k < 3; k++) {
      for (let j = 0; j < 3; j++) mid[3 * r + k]! += (w * p[3 * x[3 * t + j]! + k]!) / 3;
      const o = neighbours[3 * t + k]!;
      if (o < 0 || patch[o]! <= r) continue;
      const border = borders[r]!.get(patch[o]!) ?? { long: 0, cost: 0 };
      border.long += unit * sideMm(mesh, t, k);
      border.cost += sideCost[3 * t + k]!;
      borders[r]!.set(patch[o]!, border);
      borders[patch[o]!]!.set(r, border);
    }
  }
  const start = new Int32Array(count + 1), from = (r: number): number[] => [mid[3 * r]!, mid[3 * r + 1]!, mid[3 * r + 2]!];
  for (let r = 0; r < count; r++) { first[r + 1]! += first[r]!; start[r + 1] = start[r]! + borders[r]!.size; for (let k = 0; k < 3; k++) mid[3 * r + k]! /= areaMm2[r]!; }
  const next = first.slice(), all = start[count]!, to = new Int32Array(all), long = new Float64Array(all), cost = new Float64Array(all), far = new Float64Array(all);
  for (let t = 0; t < n; t++) {
    const r = patch[t]!;
    tris[next[r]!++] = t;
    for (let k = 0; k < 3; k++) { const v = 3 * x[3 * t + k]!; reach[r] = Math.max(reach[r]!, Math.hypot(p[v]! - mid[3 * r]!, p[v + 1]! - mid[3 * r + 1]!, p[v + 2]! - mid[3 * r + 2]!)); }
  }
  borders.forEach((b, r) => [...b].sort((q, s) => q[0] - s[0]).forEach(([o, border], i) => {
    const e = start[r]! + i, [q, s] = [from(r), from(o)];
    to[e] = o;
    long[e] = border.long;
    cost[e] = border.cost;
    far[e] = unit * Math.hypot(q[0]! - s[0]!, q[1]! - s[1]!, q[2]! - s[2]!) + overMm * Math.max(0, 1 - border.cost / (SMOOTH * border.long || 1));
  }));
  return { count, areaMm2, mid, arrow, start, to, long, cost, far, first, tris, reach };
}

// --------------------------------------------------------------------------------------------------------------------- the three grounds

/** Areas of one colour, and of several small ones that touch, as lists of triangles. */
function colourThings({ mesh, tree: { neighbours: near, sideCost, triangleMm2 }, sizes, unit, skinMm2 }: PickInner, paint: Uint8Array): Uint32Array[] {
  const n = paint.length, of = new Int32Array(n).fill(-1), stack: number[] = [], area: number[] = [];
  for (let s = 0; s < n; s++) {
    if (of[s]! >= 0 || paint[s] === 255) continue;
    const id = area.push(0) - 1;
    of[s] = id;
    stack.push(s);
    for (let t = stack.pop(); t !== undefined; t = stack.pop()) {
      area[id]! += triangleMm2[t]! * unit * unit;
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o]! < 0 && paint[o] === paint[s]) { of[o] = id; stack.push(o); } }
    }
  }
  // The edge of each, and how much of it lies along which other. Along a face that a cut left lies no other.
  const around = area.map(() => new Map<number, { long: number; cost: number }>()), long = area.map(() => 0), cost = area.map(() => 0);
  const add = (a: number, b: number, l: number, c: number): void => { const e = around[a]!.get(b); around[a]!.set(b, { long: (e?.long ?? 0) + l, cost: (e?.cost ?? 0) + c }); };
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!, a = of[t]!;
    if (o < 0 || a < 0 || of[o] === a) continue;
    const l = unit * sideMm(mesh, t, k), c = sideCost[3 * t + k]!;
    long[a]! += l;
    cost[a]! += c;
    if (of[o]! >= 0) add(a, of[o]!, l, c);
  }
  // What is no area of its own goes to a neighbour, the smallest first: a thin one to the small area it is the rim of, else to that where the least divides them.
  const skin = skinMm2 * unit * unit, small = (i: number): boolean => area[i]! < sizes.smallShare * skin, up = area.map((_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let round = 0, more = true; round < 10 && more; round++) {
    more = false;
    for (const i of area.map((_, j) => j).filter((j) => up[j] === j).sort((a, b) => area[a]! - area[b]! || a - b)) {
      const soft = cost[i]! > sizes.softShare * SMOOTH * long[i]!, speck = area[i]! < sizes.leastMm2;
      if (!soft && !speck && 2 * area[i]! >= sizes.thinMm * long[i]!) continue;
      const beside = [...around[i]!].sort((a, b) => a[0] - b[0]), rims = soft || speck ? [] : beside.filter(([o, e]) => small(o) && e.long >= sizes.rimShare * long[i]!);
      const to = rims.reduce((a, b) => (b[1].long > a[1].long ? b : a), rims[0] ?? beside.reduce((a, b) => (b[1].cost > a[1].cost ? b : a), beside[0]!));
      if (!to) continue;
      const [o, between] = to;
      more = true;
      up[i] = o;
      area[o]! += area[i]!;
      long[o]! += long[i]! - 2 * between.long;
      cost[o]! += cost[i]! - 2 * between.cost;
      for (const [q, e] of beside) { around[q]!.delete(i); if (q !== o) { add(o, q, e.long, e.cost); add(q, o, e.long, e.cost); } }
      around[i]!.clear();
    }
  }
  const alive = area.map((_, i) => i).filter((i) => up[i] === i), group = area.map((_, i) => i), groupOf = (i: number): number => { while (group[i] !== i) i = group[i]!; return i; };
  for (const i of alive) if (small(i)) for (const [o, e] of around[i]!) if (small(o) && e.long >= sizes.thinMm) { const [a, b] = [groupOf(i), groupOf(o)]; group[Math.max(a, b)] = Math.min(a, b); }
  const things = new Map<number, number[]>(), tris = new Map(alive.map((i): [number, number[]] => [i, []])), found: Uint32Array[] = [];
  for (const i of alive) things.set(groupOf(i), [...(things.get(groupOf(i)) ?? []), i]);
  for (let t = 0; t < n; t++) if (of[t]! >= 0) tris.get(root(of[t]!))!.push(t);
  for (const mine of things.values()) {
    const size = mine.reduce((s, i) => s + area[i]!, 0), took = new Set(mine), seen = new Set(mine);
    if (size < sizes.leastMm2 || size > sizes.mostShare * skin) continue;
    // With the holes in it: what lies in it and touches nothing else.
    for (const i of mine) for (const o of around[i]!.keys()) {
      if (seen.has(o)) continue;
      const hole = [o];
      let sum = 0;
      seen.add(o);
      for (let h = 0; h < hole.length; h++) { sum += area[hole[h]!]!; for (const q of around[hole[h]!]!.keys()) if (!seen.has(q)) { seen.add(q); hole.push(q); } }
      if (sum <= sizes.holeShare * size) for (const h of hole) took.add(h);
    }
    found.push(Uint32Array.from([...took].flatMap((i) => tris.get(i)!)).sort());
  }
  return found;
}

/** What stands out by its shape, from the tree of regions: much skin behind an edge that is short, or lies in a crease. And bodies that hang on nothing. */
function shapeThings(m: PickInner, coloured: boolean): Uint32Array[] {
  const { tree: { parent }, net, sizes, unit, skinMm2 } = m, count = parent.length, deep = new Int32Array(count), long = new Float64Array(count), cost = new Float64Array(count), area = new Float64Array(count), arrow = new Float64Array(3 * count);
  for (let r = count - 1; r >= 0; r--) deep[r] = parent[r]! < 0 ? 0 : deep[parent[r]!]! + 1;
  area.set(net.areaMm2);
  arrow.set(net.arrow);
  for (let r = 0; r < net.count; r++) for (let e = net.start[r]!; e < net.start[r + 1]!; e++) {
    long[r]! += net.long[e]!;
    cost[r]! += net.cost[e]!;
    if (net.to[e]! < r) continue;
    // In the region where the two patches come together their border is no edge any more, from either side.
    let a = r, b = net.to[e]!;
    while (a !== b) if (deep[a]! >= deep[b]!) a = parent[a]!; else b = parent[b]!;
    long[a]! -= 2 * net.long[e]!;
    cost[a]! -= 2 * net.cost[e]!;
  }
  for (let r = 0; r < count; r++) {
    const u = parent[r]!;
    if (u < 0) continue;
    long[u]! += long[r]!;
    cost[u]! += cost[r]!;
    area[u]! += area[r]!;
    for (let k = 0; k < 3; k++) arrow[3 * u + k]! += arrow[3 * r + k]!;
  }
  const clear = area.map((a, r) => (parent[r]! < 0 ? CLEAREST : clearness(a, Math.max(0, cost[r]!), unit))), good = new Set<number>();
  for (let r = 0; r < count; r++) {
    if (area[r]! * unit * unit < sizes.leastMm2 || area[r]! > sizes.mostShare * skinMm2 || clear[r]! < sizes.clear) continue;
    const stands = area[r]! >= sizes.stands * Math.hypot(arrow[3 * r]!, arrow[3 * r + 1]!, arrow[3 * r + 2]!);
    if (stands || (!coloured && cost[r]! <= sizes.flushShare * SMOOTH * long[r]!)) good.add(r);
  }
  // Of regions that are nearly the same, one inside the other, only the clearest.
  for (const r of [...good]) for (let u = parent[r]!; u >= 0 && area[u]! < 2.5 * area[r]!; u = parent[u]!) if (good.has(u) && good.has(r)) good.delete(clear[u]! >= clear[r]! ? r : u);
  return [...good].flatMap((r) => {
    // A region has a higher number than what it is made of.
    const inside = new Uint8Array(count);
    for (let q = r; q >= 0; q--) inside[q] = q === r || (parent[q]! >= 0 && inside[parent[q]!]) ? 1 : 0;
    return withHoles(m, inside.subarray(0, net.count)) ?? [];
  });
}

/** The triangles of some patches and of the holes between them; null when more than one edge is left even so: that is what remains between things, not a thing. */
function withHoles({ net, sizes }: PickInner, inside: Uint8Array): Uint32Array | null {
  const seen = inside.slice(), all: number[] = [];
  let size = 0, edges = 0;
  for (let r = 0; r < net.count; r++) if (inside[r]) { all.push(r); size += net.areaMm2[r]!; }
  for (let s = 0; s < net.count; s++) {
    if (seen[s]) continue;
    const hole = [s];
    let sum = 0, touches = false;
    seen[s] = 1;
    for (const r of hole) {
      sum += net.areaMm2[r]!;
      for (let e = net.start[r]!; e < net.start[r + 1]!; e++) { const o = net.to[e]!; if (inside[o]) touches = true; else if (!seen[o]) { seen[o] = 1; hole.push(o); } }
    }
    if (touches && sum > sizes.holeShare * size) edges++;
    else if (touches) for (const r of hole) all.push(r);
  }
  return edges > 1 ? null : Uint32Array.from(all.flatMap((r) => [...net.tris.subarray(net.first[r]!, net.first[r + 1]!)])).sort();
}

/** Something found on one of the grounds; `own`: by its colour. `raw`: as it was found, `list`: with its edge where it belongs. */
interface Find { raw: Uint32Array; limb: Limb | null; own: boolean; list: Uint32Array; on: Uint8Array; areaMm2: number; long: number; clear: number; rings: number }

/** What was found as things, the smallest first: each with its edge where it belongs, and each thing once, on however many grounds it was found. */
function sorted(m: PickInner, areas: readonly Uint32Array[], limbs: readonly { limb: Limb; atColour: () => Uint8Array }[], shapes: readonly Uint32Array[]): Find[] {
  const n = m.at.length, { sizes, tree: { triangleMm2 }, unit } = m, all: Find[] = [], kept: Find[] = [];
  const take = (raw: Uint32Array, limb: Limb | null, own: boolean): void => {
    let on = marked(n, raw), facts = factsOf(m, raw, on), list = raw;
    // An edge that lies in creases and changes of colour all along is where it belongs.
    if (limb || facts.cost > 0.1 * facts.long) {
      // That of a limb was a flat cut: it may go farther to a crease, and lies in smooth skin where there is none.
      on = snapEdge(m.tree, on, Math.min(limb ? sizes.jointMm : sizes.snapMm, (facts.areaMm2 * unit * unit) / (2 * facts.long)));
      if (limb) on = evened(m, on, sizes.evenMm);
      list = listed(on);
      facts = factsOf(m, list, on);
    }
    const { areaMm2, long, cost, rings } = facts;
    if (areaMm2 * unit * unit >= sizes.leastMm2 && areaMm2 <= sizes.mostShare * m.skinMm2) all.push({ raw, limb, own, list, on, areaMm2, long, clear: clearness(areaMm2, cost, unit), rings });
  };
  const common = (a: Find, on: Uint8Array): number => { let both = 0; for (const t of a.list) if (on[t]) both += triangleMm2[t]!; return both; };
  for (const raw of areas) take(raw, null, true);
  for (const { limb, atColour } of limbs) {
    // A limb that goes on to where its colour ends all round is that area of colour.
    const area = all.find((a) => { if (a.limb || a.rings > 1 || a.areaMm2 > sizes.root * limb.areaMm2) return false; return common(a, limb.triangles) >= 0.9 * limb.areaMm2; });
    if (area) area.limb = limb; else take(listed(atColour()), limb, false);
  }
  for (const raw of shapes) take(raw, null, false);
  // One edge before several, then the clearest; of equals the one that was found first.
  for (const f of all.map((v, i) => ({ v, i })).sort((a, b) => Number(a.v.rings > 1) - Number(b.v.rings > 1) || b.v.clear - a.v.clear || a.i - b.i).map(({ v }) => v)) {
    let both = 0;
    const twin = kept.find((o) => {
      const [few, many] = f.areaMm2 < o.areaMm2 ? [f, o] : [o, f];
      if (few.areaMm2 < sizes.same * many.areaMm2) return false;
      both = common(few, many.on);
      return both >= sizes.same * many.areaMm2;
    });
    if (!twin) { kept.push(f); continue; }
    twin.own ||= f.own;
    twin.limb ??= f.limb;
    // What the other has beyond a second edge is there to be pointed at as well: a tail that goes on under a shell.
    if (f.own && f.rings > twin.rings && f.areaMm2 - both > 0.05 * f.areaMm2) kept.push({ ...f, limb: null });
  }
  // A branch of a thing is a part of it, unless it has a colour of its own.
  return kept.filter((f) => f.own || !kept.some((o) => o !== f && !o.own && o.areaMm2 > f.areaMm2 && f.long >= sizes.branch * o.long && f.list.every((t) => o.on[t])))
    .sort((a, b) => a.areaMm2 - b.areaMm2 || a.list[0]! - b.list[0]!);
}

// ----------------------------------------------------------------------------------------------------------------------- areas and edges

interface Facts { areaMm2: number; /** Of its edge, for the usual size. */ long: number; cost: number; /** How many closed edges. */ rings: number; arrow: Vec3 }
export function factsOf({ mesh, tree: { neighbours: near, sideCost, triangleMm2 }, unit }: PickInner, list: Uint32Array, on: Uint8Array): Facts {
  const arrow: Vec3 = [0, 0, 0], up = new Map<number, number>(), root = (v: number): number => { let u = up.get(v) ?? v; while (u !== v) { v = u; u = up.get(v) ?? v; } return v; };
  let areaMm2 = 0, long = 0, cost = 0, rings = 0;
  for (const t of list) {
    areaMm2 += triangleMm2[t]!;
    addArrow(mesh, t, arrow, 0);
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || on[o]) continue;
      cost += sideCost[3 * t + k]!;
      long += unit * sideMm(mesh, t, k);
      // Sides that share a corner are of one edge.
      const v = mesh.indices[3 * t + k]!, w = mesh.indices[3 * t + ((k + 1) % 3)]!;
      for (const q of [v, w]) if (!up.has(q)) { up.set(q, q); rings++; }
      const [a, b] = [root(v), root(w)];
      if (a !== b) { up.set(a, b); rings--; }
    }
  }
  return { areaMm2, long, cost, rings, arrow };
}

/**
 * An area with its edge evened out: teeth and waves up to about `mm` long go, and an edge that runs beside a crease or a change of colour
 * comes to lie in it. The area is spread over the skin like heat, which hardly crosses a crease, and taken where more than half is left;
 * a few times over, so that what has moved can move on. An edge that the area `was` has already stays as it is.
 */
export function evened({ tree: { neighbours: near, sideCost, across, triangleMm2 }, mesh, unit }: PickInner, on: Uint8Array, mm: number, was: Uint8Array | null = null): Uint8Array {
  const out = on.slice(), far = new Map<number, number>(), heat = (mm / 2) ** 2;
  let todo: number[] = [];
  for (let t = 0; t < on.length; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || on[o] === on[t] || (was && was[o] !== was[t])) continue;
    far.set(t, 0);
    todo.push(t);
    break;
  }
  while (todo.length) {
    const next: number[] = [];
    for (const t of todo) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, d = far.get(t)! + across[3 * t + k]!;
      if (o < 0 || d > 2 * mm || d >= (far.get(o) ?? Infinity) || (was && was[o] !== was[t])) continue;
      far.set(o, d);
      next.push(o);
    }
    todo = next;
  }
  const list = [...far.keys()], place = new Map(list.map((t, i) => [t, i])), pass = new Float64Array(3 * list.length), beside = new Int32Array(3 * list.length).fill(-1), area = Float64Array.from(list, (t) => Math.max(1e-6, triangleMm2[t]! * unit * unit));
  list.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, long = unit * sideMm(mesh, t, k);
      if (o < 0 || !long || (was && was[o] !== was[t] && !on[o])) continue;
      pass[3 * i + k] = (heat * Math.max(0.001, Math.min(1, sideCost[3 * t + k]! / long - CREASED)) * long) / Math.max(0.01, across[3 * t + k]!);
      beside[3 * i + k] = place.get(o) ?? -1;
    }
  });
  const warm = new Float64Array(list.length);
  for (let round = 0, moved = 1; round < 4 && moved; round++) {
    list.forEach((t, i) => { warm[i] = out[t]!; });
    for (let sweep = 0; sweep < 16; sweep++) for (let j = 0; j < list.length; j++) {
      // There and back, so that nothing drifts one way.
      const i = sweep % 2 ? list.length - 1 - j : j, t = list[i]!;
      let sum = area[i]! * out[t]!, weight = area[i]!;
      for (let k = 3 * i; k < 3 * i + 3; k++) if (pass[k]) { sum += pass[k]! * (beside[k]! >= 0 ? warm[beside[k]!]! : out[near[3 * t + k - 3 * i]!]!); weight += pass[k]!; }
      warm[i] = sum / weight;
    }
    moved = 0;
    list.forEach((t, i) => { const v = warm[i]! > 0.5 ? 1 : 0; if (v !== out[t]) { out[t] = v; moved++; } });
  }
  return out;
}

/** An area with its edge lines and the way it comes off, or without both when they are not wanted. */
export function pickedOf(m: PickInner, triangles: Uint32Array, lines = true): PickedArea {
  const { mesh, tree: { neighbours: near }, sizes, unit } = m, on = marked(m.at.length, triangles), { areaMm2, long, cost, arrow } = factsOf(m, triangles, on), l = Math.hypot(...arrow);
  // Skin that lies flush is cut along its own edge; what stands up from it a little outside. In smooth skin no one sees where the edge was, but every wave in it.
  const smooth = Math.min(2 * sizes.evenMm, long / 10) * (cost / (long || 1) - CREASED) / unit;
  const edges = !lines ? [] : edgeLoops(mesh, on, { ...sizes.loop, outMm: areaMm2 < sizes.stands * l ? 0 : sizes.loop.outMm, evenMm: Math.max(sizes.loop.evenMm, smooth) }, near), toward: Vec3 = l ? [arrow[0] / l, arrow[1] / l, arrow[2] / l] : [0, 0, 1];
  let off = { way: toward, awayShare: 0 };
  if (edges.length) {
    // Only its skin near the edge counts, and that is looked through in no time.
    const beside = [...beyond(m, (t) => !!on[t], triangles, (o) => !on[o], 2 * sizes.loop.bandMm * unit).keys()], indices = new Uint32Array(3 * beside.length);
    beside.forEach((t, i) => { for (let k = 0; k < 3; k++) indices[3 * i + k] = mesh.indices[3 * t + k]!; });
    off = wayOffLoop({ positions: mesh.positions, indices }, edges[0]!, new Uint8Array(beside.length).fill(1), toward, sizes.loop);
  }
  return { kind: 'other', side: null, name: null, triangles, areaMm2, clear: clearness(areaMm2, cost, unit), edges, ...off };
}

/** How far the middles of triangles `inside` lie from the edge to those `outside`, over the skin, as far as `mm` of the usual size. `list`: where to look for that edge, on the inside. */
export function beyond({ tree: { neighbours: near, across } }: PickInner, inside: (t: number) => boolean, list: Iterable<number>, outside: (t: number) => boolean, mm: number): Map<number, number> {
  const far = new Map<number, number>();
  let todo: number[] = [];
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!, d = across[3 * t + k]! / 2;
    if (o < 0 || !outside(o) || d > mm || d >= (far.get(t) ?? Infinity)) continue;
    far.set(t, d);
    todo.push(t);
  }
  while (todo.length) {
    const next: number[] = [];
    for (const t of todo) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, d = far.get(t)! + across[3 * t + k]!;
      if (o < 0 || d > mm || d >= (far.get(o) ?? Infinity) || !inside(o)) continue;
      far.set(o, d);
      next.push(o);
    }
    todo = next;
  }
  return far;
}

/** The triangle nearest to a place, or -1 when that is nowhere near the skin. */
export function nearestTo({ mesh: { positions: p, indices: x }, net, unit }: PickInner, at: Vec3): number {
  let best = -1, least = (0.05 * USUAL_MM) / unit;
  // How near each patch can come at least: none is looked at that cannot come nearer than what is found.
  const from = Float64Array.from(net.reach, (reach, r) => Math.hypot(net.mid[3 * r]! - at[0], net.mid[3 * r + 1]! - at[1], net.mid[3 * r + 2]! - at[2]) - reach);
  for (const r of Uint32Array.from(from.keys()).filter((q) => from[q]! <= least).sort((a, b) => from[a]! - from[b]! || a - b)) {
    if (from[r]! > least) break;
    for (let i = net.first[r]!; i < net.first[r + 1]!; i++) {
      const t = net.tris[i]!, d = distance(at, 0, p, x, t);
      if (d < least || (d === least && t < best)) [best, least] = [t, d];
    }
  }
  return best;
}

// -------------------------------------------------------------------------------------------------------------------------------- names

interface Look { mid: Vec3; facing: Vec3; areaMm2: number }
/** Where an area lies, and which way it looks. */
function lookOf({ mesh, mesh: { positions: p, indices: x }, tree: { triangleMm2 } }: PickInner, list: Uint32Array): Look {
  const mid: Vec3 = [0, 0, 0], arrow: Vec3 = [0, 0, 0];
  let areaMm2 = 0;
  for (const t of list) {
    areaMm2 += triangleMm2[t]!;
    addArrow(mesh, t, arrow, 0);
    for (let k = 0; k < 9; k++) mid[k % 3]! += (triangleMm2[t]! * p[3 * x[3 * t + Math.floor(k / 3)]! + (k % 3)]!) / 3;
  }
  const l = Math.hypot(...arrow) || 1, a = areaMm2 || 1;
  return { mid: [mid[0] / a, mid[1] / a, mid[2] / a], facing: [arrow[0] / l, arrow[1] / l, arrow[2] / l], areaMm2 };
}

/** The way a figure faces, from its eyes: two alike small areas side by side in its upper half that look the same way. Undefined when it has none. */
function frontFromEyes(m: PickInner, areas: readonly Uint32Array[], floor: number, tall: number): Vec3 | undefined {
  const looks = areas.map((a) => lookOf(m, a)).filter((a) => a.areaMm2 < 0.05 * m.skinMm2 && a.mid[2] > floor + tall / 2);
  let best: Vec3 | undefined, least = 0.35;
  looks.forEach((a, i) => looks.slice(i + 1).forEach((b) => {
    if (Math.max(a.areaMm2, b.areaMm2) > 1.6 * Math.min(a.areaMm2, b.areaMm2) || Math.abs(a.mid[2] - b.mid[2]) > 0.1 * tall) return;
    const w = [a.facing[0] + b.facing[0], a.facing[1] + b.facing[1]] as const, flat = Math.hypot(...w), d = [b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]] as const;
    if (flat < 1) return;
    const across = Math.abs(d[0] * w[0] + d[1] * w[1]) / (flat * (Math.hypot(...d) || 1));
    if (across < least) { least = across; best = [w[0] / flat, w[1] / flat, 0]; }
  }));
  return best;
}

/** Says what each thing is, in the words that the plan of a split has for its parts. What nothing more is known of keeps no name. */
function nameThings(m: PickInner, limbOf: readonly (Limb | null)[], front: Vec3, floor: number, tall: number, cut: WholeFigure | null): void {
  const looks = m.things.map((t) => lookOf(m, t.triangles));
  if (!cut) return nameBy(m, looks, limbOf, front, floor, tall, null);
  // What the part alone would say, and of that what the whole figure says too.
  const had = m.things.map(({ kind }) => kind), S = m.sizes.cut;
  nameBy(m, looks, limbOf, front, floor, tall, null);
  const alone = m.things.map((t) => t.name);
  m.things.forEach((t, i) => Object.assign(t, { kind: had[i], side: null, name: null }));
  nameBy(m, looks, limbOf.map((l) => l && { ...l, kind: sureKind(l, cut, front, S, nearFace(m.mesh, m.made, l.tip, S.nearCut * (cut.high[2] - cut.low[2]))), centre: cut.centre }), front, cut.low[2], cut.high[2] - cut.low[2], cut);
  faceAndHead(m, limbOf, S.leg.foot, cut);
  m.things.forEach((t, i) => { if (!t.name && alone[i]) Object.assign(t, { kind: t.kind === 'area' ? 'area' : 'other', unsure: true }); });
}
/** On a part of a cut figure: what both eyes lie in is the face, a head is one only with eyes in it, and a leg of which only the end is there is a foot. */
function faceAndHead(m: PickInner, limbOf: readonly (Limb | null)[], foot: number, { low, high }: WholeFigure): void {
  const { things, tree: { neighbours: near } } = m, eyes = things.filter((g) => g.kind === 'eye');
  things.forEach((g) => {
    if (g.kind === 'head' && !(eyes.length && eyes.every((e) => holds(g.triangles, e.triangles[0]!)))) Object.assign(g, { kind: 'other', name: null });
    if (g.kind === 'leg' && topOf(m, g.triangles) < low[2] + foot * (high[2] - low[2])) g.name = `${g.side} foot`;
  });
  if (!eyes.length) return;
  const face = things.filter((g, i) => !g.name && !limbOf[i] && g.kind === 'area' && eyes.every((e) => e.areaMm2 < g.areaMm2 && edgeAlong(near, e.triangles, (t) => holds(e.triangles, t), (t) => holds(g.triangles, t)) > 0.5)).sort((a, b) => a.areaMm2 - b.areaMm2)[0];
  if (face) face.name = 'Face';
  // The holes that eyes came out of tell the face too, but are no eyes.
  for (const e of eyes) if (mostlyMade(m.mesh, e.triangles)) Object.assign(e, { kind: 'other', side: null, name: null });
}
const topOf = ({ mesh: { positions: p, indices: x } }: PickInner, list: Uint32Array): number => list.reduce((s, t) => Math.max(s, p[3 * x[3 * t]! + 2]!, p[3 * x[3 * t + 1]! + 2]!, p[3 * x[3 * t + 2]! + 2]!), -Infinity);
/** From its lowest to its highest point, in times its width from left to right. */
function tallShare({ mesh: { positions: p, indices: x } }: PickInner, list: Uint32Array, left: Vec3): number {
  let [low, high, from, to] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const t of list) for (let k = 0; k < 3; k++) { const q = 3 * x[3 * t + k]!, d = p[q]! * left[0] + p[q + 1]! * left[1]; low = Math.min(low, p[q + 2]!); high = Math.max(high, p[q + 2]!); from = Math.min(from, d); to = Math.max(to, d); }
  return (high - low) / (to - from || 1);
}
const leastEye = (m: PickInner, { low, high }: WholeFigure): number => m.sizes.cut.eyes.least * (high[2] - low[2]) ** 2;
function nameBy(m: PickInner, looks: readonly Look[], limbOf: readonly (Limb | null)[], front: Vec3, floor: number, tall: number, cut: WholeFigure | null): void {
  const { things, skinMm2 } = m, left: Vec3 = [-front[1], front[0], 0], on = (t: number, i: number): boolean => holds(things[i]!.triangles, t);
  const centre = cut?.centre ?? limbOf.find((l) => l)?.centre ?? lookOf(m, Uint32Array.from(m.at.keys())).mid, all = things.map((_, i) => i), size = (i: number): number => things[i]!.areaMm2;
  const call = (i: number, kind: PickKind, side: 'Left' | 'Right' | null, what: string): void => { Object.assign(things[i]!, { kind, side, name: side ? `${side} ${what}` : what[0]!.toUpperCase() + what.slice(1) }); };
  /** Where a thing lies as the figure sees it: to its left, ahead, how high up (0 to 1), and whether it looks ahead. */
  const at = all.map((i) => {
    const { mid: q, facing: f } = looks[i]!, d = [q[0] - centre[0], q[1] - centre[1]] as const;
    return { left: d[0] * left[0] + d[1] * left[1], ahead: d[0] * front[0] + d[1] * front[1], high: (q[2] - floor) / tall, front: f[0] * front[0] + f[1] * front[1] > 0.5 };
  });
  const limbs = all.filter((i) => limbOf[i] && limbOf[i].kind !== 'other');
  for (const i of limbs) { const { kind, tip } = limbOf[i]!; call(i, kind, kind === 'head' || kind === 'tail' ? null : sideOf(tip, centre, front), kind); }
  for (const i of limbs) {
    const { kind, side } = things[i]!;
    if (kind !== 'arm' && kind !== 'leg' && kind !== 'tail') continue;
    // What a limb ends in: a hand, a flame.
    const tip = nearestTo(m, limbOf[i]!.tip), end = all.find((j) => !things[j]!.name && tip >= 0 && on(tip, j));
    if (end !== undefined && end < i && size(end) > 0.05 * size(i) && on(things[end]!.triangles[0]!, i)) call(end, 'tip', side, kind === 'arm' ? 'hand' : kind === 'leg' ? 'foot' : 'tail tip');
    if (kind === 'tail') continue;
    // Small ones that stand out at its end are claws, counted from the middle of the figure outward; a spot where it begins is none.
    const { plane: { normal: n, point: o }, tip: far } = limbOf[i]!, along = (q: Vec3): number => (q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1] + (q[2] - o[2]) * n[2];
    const claws = all.filter((j) => !things[j]!.name && along(looks[j]!.mid) > along(far) / 3 && things[j]!.kind === 'other' && size(j) < 0.05 * size(i) && on(things[j]!.triangles[0]!, i)).sort((a, b) => Math.abs(at[a]!.left) - Math.abs(at[b]!.left));
    claws.forEach((j, k) => call(j, 'claw', side, claws.length > 1 ? `claw ${k + 1}` : 'claw'));
  }
  // Two alike on the front of the upper half, one to the left and one to the right, are the eyes: of several such pairs the largest.
  const free = (): number[] => all.filter((i) => !things[i]!.name && !limbOf[i]), small = (i: number): boolean => size(i) < 0.05 * skinMm2, middle = (i: number, share: number): boolean => at[i]!.front && Math.abs(at[i]!.left) < share * tall;
  const pairs = free().flatMap((i) => free().filter((j) => {
    const [a, b] = [at[i]!, at[j]!];
    return a.left > 0 && b.left < 0 && a.front && b.front && small(i) && small(j) && !(cut && (Math.min(size(i), size(j)) < leastEye(m, cut) || Math.min(a.ahead, b.ahead) < 0)) && Math.min(a.high, b.high) > (cut ? m.sizes.cut.eyes.above : 0.5) && Math.max(size(i), size(j)) < 1.6 * Math.min(size(i), size(j))
      && Math.abs(a.left + b.left) < (cut ? 2 * m.sizes.cut.eyes.middle : 0.15) * (a.left - b.left) && Math.abs(a.high - b.high) < (cut ? m.sizes.cut.eyes.level : 0.1) && Math.abs(a.ahead - b.ahead) < (cut ? m.sizes.cut.eyes.level : 0.1) * tall;
  }).map((j) => [i, j] as const));
  const eyes = pairs.reduce<readonly [number, number] | null>((a, b) => (!a || size(b[0]) + size(b[1]) > size(a[0]) + size(a[1]) ? b : a), null);
  if (eyes) { call(eyes[0], 'eye', 'Left', 'eye'); call(eyes[1], 'eye', 'Right', 'eye'); }
  const below = eyes ? Math.min(at[eyes[0]]!.high, at[eyes[1]]!.high) : 1;
  const mouth = free().filter((i) => things[i]!.kind === 'area' && small(i) && middle(i, 0.05) && at[i]!.high > 0.5 && at[i]!.high < below && !(cut && (!eyes || size(i) < leastEye(m, cut))) && !(eyes && topOf(m, things[i]!.triangles) > floor + below * tall)).at(-1);
  if (mouth !== undefined) call(mouth, 'mouth', null, 'mouth');
  const belly = free().filter((i) => things[i]!.kind === 'area' && size(i) > 0.03 * skinMm2 && middle(i, 0.1) && at[i]!.high < 0.6 && !(cut && (at[i]!.high < 0.2 || size(i) < m.sizes.cut.belly.least * tall ** 2 || tallShare(m, things[i]!.triangles, left) < m.sizes.cut.belly.tall))).at(-1);
  if (belly !== undefined) call(belly, 'belly', null, 'belly');
}

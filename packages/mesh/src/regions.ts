/**
 * Finding the objects on a model that is one solid, such as an apple in a hand: its surface is divided into small patches of one colour without
 * a crease, and neighbours are joined, the weakest border first, until one is left. That gives a tree. A click is a patch; the larger regions
 * around it are the steps up the tree, and the one that resists being joined the most stands out as the object.
 */
import { SmallestCut } from './minCut';
import type { TriMesh } from './types';

export interface RegionTree {
  /** Patch of each triangle. Regions are numbered on from the patches; the last one is everything. */
  patch: Int32Array;
  /** The region each one becomes part of, -1 for a last one. */
  parent: Int32Array;
  areaMm2: Float64Array;
  /** How strongly the two halves of a region were divided, 0 for a patch. */
  strength: Float64Array;
  /** Neighbour across each side of each triangle, -1 for none. */
  neighbours: Int32Array;
  /** Area of each triangle, mm2. */
  triangleMm2: Float32Array;
  /** What it costs an edge to run along each side of each triangle: its length, and far less of it in a crease or where the colour changes. */
  sideCost: Float32Array;
  /** Distance across each side to the middle of the neighbour, in mm of a model of the usual size. */
  across: Float32Array;
}

/** Sizes below are for a model this tall or wide; others are measured as if they were. */
const USUAL_MM = 150;
/** A patch may grow to this, mm2. */
const PATCH_MM2 = 40;
/** How much a patch may differ within itself: more while it is small. */
const LOOSE = 0.6;
/** How far an edge may move to find its crease, mm. */
const SNAP_MM = 2;
/** How much a body that touches nothing stands out. */
const LOOSE_BODY = 600;
/** Weight of a crease against a difference in colour (CIE Lab). */
const CREASE = 40;

/** `mesh` has to be connected (`connect`). `colours`: red, green, blue from 0 to 255 for each triangle. */
export function regionTree(mesh: TriMesh, colours?: Uint8Array): RegionTree {
  const { positions: p, indices: x } = mesh, n = x.length / 3, unit = scaleOf(p);
  const neighbours = neighboursOf(x, p.length / 3), area = new Float32Array(n), normal = new Float32Array(3 * n), centre = new Float32Array(3 * n);
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    area[t] = l / 2;
    if (l) normal.set([nx / l, ny / l, nz / l], 3 * t);
    for (let k = 0; k < 3; k++) centre[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
  }
  const colour = colours ? smooth(labOf(colours), neighbours) : new Float32Array(3 * n), facing = smooth(normal, neighbours, true);

  // Every border between two triangles: how long, how much of a crease, and how hard to cross.
  const sideCost = new Float32Array(3 * n), across = new Float32Array(3 * n), raw = colours ? smooth(labOf(colours), neighbours, false, 1) : colour, sharp = smooth(normal, neighbours, true, 2);
  const from: number[] = [], to: number[] = [], long: number[] = [], crease: number[] = [], hard: number[] = [];
  for (let i = 0; i < 3 * n; i++) {
    const t = Math.floor(i / 3), o = neighbours[i]!;
    if (o <= t) continue;
    const a = 3 * x[i]!, b = 3 * x[3 * t + ((i + 1) % 3)]!;
    let far = 0, rise = 0, step = 0, deep = 0, jump = 0;
    for (let k = 0; k < 3; k++) {
      const d = centre[3 * o + k]! - centre[3 * t + k]!;
      far += d * d;
      rise += (facing[3 * t + k]! - facing[3 * o + k]!) * d;
      step += (colour[3 * t + k]! - colour[3 * o + k]!) ** 2;
      deep += (sharp[3 * t + k]! - sharp[3 * o + k]!) * d;
      jump += (raw[3 * t + k]! - raw[3 * o + k]!) ** 2;
    }
    far = Math.sqrt(far) || 1e-9;
    // Only a valley counts, measured per mm so that fine and coarse surfaces give the same.
    const valley = Math.min(1.5, Math.max(0, rise / far) / Math.max(far * unit, 0.15));
    from.push(t);
    to.push(o);
    long.push(unit * Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!));
    crease.push(valley);
    const turn = Math.min(1.5, Math.max(0, deep / far) / Math.max(far * unit, 0.15));
    const back = [0, 1, 2].find((k) => neighbours[3 * o + k] === t && x[3 * o + k] === x[3 * t + ((i + 1) % 3)])!;
    sideCost[i] = sideCost[3 * o + back] = long.at(-1)! * (0.04 + Math.exp(-4 * turn - Math.sqrt(jump) / 12));
    across[i] = across[3 * o + back] = far * unit;
    hard.push(Math.sqrt(step) + 3 * Math.min(1, valley));
  }

  // Patches: across the easiest borders first, as long as a border is not harder than what is already inside.
  const order = ascending(Float64Array.from(hard)), up = Int32Array.from({ length: n }, (_, i) => i);
  const size = Float64Array.from(area, (v) => Math.max(1e-9, v * unit * unit)), inner = new Float64Array(n);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (const e of order) {
    const a = root(from[e]!), b = root(to[e]!);
    if (a === b || size[a]! + size[b]! > PATCH_MM2 || hard[e]! > Math.min(inner[a]! + LOOSE / size[a]!, inner[b]! + LOOSE / size[b]!)) continue;
    up[b] = a;
    size[a]! += size[b]!;
    inner[a] = hard[e]!;
  }
  const patch = new Int32Array(n), number = new Int32Array(n).fill(-1);
  let patches = 0;
  for (let t = 0; t < n; t++) {
    const r = root(t);
    if (number[r]! < 0) number[r] = patches++;
    patch[t] = number[r]!;
  }

  // Regions: a border keeps its length and its crease, a region its size and its sum of colours.
  const most = 2 * patches, parent = new Int32Array(most).fill(-1), strength = new Float64Array(most), mm2 = new Float64Array(most), sum = new Float64Array(3 * most);
  const around: (Map<number, { long: number; crease: number }> | null)[] = Array.from({ length: patches }, () => new Map());
  for (let t = 0; t < n; t++) {
    const r = patch[t]!, a = Math.max(1e-9, area[t]! * unit * unit);
    mm2[r]! += a;
    for (let k = 0; k < 3; k++) sum[3 * r + k]! += a * colour[3 * t + k]!;
  }
  for (let e = 0; e < from.length; e++) {
    const a = patch[from[e]!]!, b = patch[to[e]!]!;
    if (a === b) continue;
    let border = around[a]!.get(b);
    if (!border) {
      border = { long: 0, crease: 0 };
      around[a]!.set(b, border);
      around[b]!.set(a, border);
    }
    border.long += long[e]!;
    border.crease += long[e]! * crease[e]!;
  }
  const between = (a: number, b: number, border: { long: number; crease: number }): number => {
    const step = Math.hypot(...[0, 1, 2].map((k) => sum[3 * a + k]! / mm2[a]! - sum[3 * b + k]! / mm2[b]!));
    return (step + (CREASE * border.crease) / (border.long || 1)) * Math.sqrt((mm2[a]! * mm2[b]!) / (mm2[a]! + mm2[b]!));
  };
  const queue = new Queue();
  around.forEach((l, a) => l!.forEach((border, b) => { if (a < b) queue.add(between(a, b, border), a, b); }));
  let next = patches;
  for (let e = queue.take(); e; e = queue.take()) {
    const { a, b } = e;
    if (parent[a] !== -1 || parent[b] !== -1) continue;
    const c = next++;
    parent[a] = parent[b] = c;
    strength[c] = e.key;
    mm2[c] = mm2[a]! + mm2[b]!;
    for (let k = 0; k < 3; k++) sum[3 * c + k] = sum[3 * a + k]! + sum[3 * b + k]!;
    const [big, small] = around[a]!.size >= around[b]!.size ? [a, b] : [b, a], list = around[big]!;
    list.delete(small);
    around[small]!.forEach((border, o) => {
      if (o === big) return;
      const both = list.get(o);
      list.set(o, both ? { long: both.long + border.long, crease: both.crease + border.crease } : border);
      around[o]!.delete(small);
    });
    around[a] = around[b] = null;
    around[c] = list;
    list.forEach((border, o) => {
      around[o]!.delete(big);
      around[o]!.set(c, border);
      queue.add(between(c, o, border), c, o);
    });
  }
  return { patch, parent: parent.slice(0, next), areaMm2: mm2.slice(0, next).map((v) => v / (unit * unit)), strength: strength.slice(0, next), neighbours, triangleMm2: area, sideCost, across };
}

/** The regions around a triangle that are worth offering, from small to large, and which of them stands out as an object. */
export function regionsAt(tree: RegionTree, triangle: number): { regions: number[]; best: number } {
  const { parent, areaMm2, strength, patch } = tree, path: number[] = [], all = parent.reduce((s, up, r) => s + (up < 0 ? areaMm2[r]! : 0), 0);
  for (let r = patch[triangle]!; r >= 0; r = parent[r]!) path.push(r);
  const whole = areaMm2[path.at(-1)!]!, regions: number[] = [];
  // Below this a difference is only noise in the surface or its colours.
  const noise = 60;
  let best = 0, most = -1;
  path.forEach((r, i) => {
    const bigger = path[i + 1];
    // A loose body is a thing of its own, unless it is most of the model.
    if (bigger === undefined) {
      const stands = whole < all / 2 ? LOOSE_BODY / Math.max(noise, strength[r]!) : 0;
      if (stands > most) best = regions.length;
      if (whole < all) regions.push(r);
      return;
    }
    // Something larger than half is what is left, not an object.
    if (areaMm2[r]! > whole / 2) return;
    const stands = strength[bigger]! / Math.max(noise, strength[r]!);
    // Steps that change next to nothing are one step.
    if (areaMm2[bigger]! < 1.08 * areaMm2[r]! && stands < 1.3) return;
    if (stands > most && areaMm2[r]! > whole / 3000) [best, most] = [regions.length, stands];
    regions.push(r);
  });
  return { regions: regions.length ? regions : [path[0]!], best };
}

/** The triangles of a region. */
export function inRegion(tree: RegionTree, region: number): Uint8Array {
  const inside = new Uint8Array(tree.parent.length);
  // A region always has a higher number than what it is made of.
  for (let r = region; r >= 0; r--) inside[r] = r === region || (tree.parent[r]! >= 0 && inside[tree.parent[r]!]) ? 1 : 0;
  return Uint8Array.from(tree.patch, (r) => inside[r]!);
}

/**
 * Makes a choice of triangles fit to be cut along: its edge runs smoothly, loose specks go, and spots inside it that belong to nothing else,
 * such as the shine painted on an apple, come along.
 */
export function tidyChoice(tree: RegionTree, chosen: Uint8Array): Uint8Array {
  const before = clean(tree, chosen), after = snapEdge(tree, before), { island, sizes } = islands(tree, before), left = new Float64Array(sizes.length);
  // The edge may move, but nothing that was chosen may go by it: what is hardly more than its edge stays as it was.
  after.forEach((v, t) => { if (v && before[t]) left[island[t]!]! += tree.triangleMm2[t]!; });
  before.forEach((v, t) => { if (v && left[island[t]!]! < 0.5 * sizes[island[t]!]!) after[t] = 1; });
  return clean(tree, after);
}

/**
 * Moves the edge of a choice to the cheapest line near it, which is short and lies in the crease or on the change of colour: a smallest cut
 * between what is surely inside and what is surely outside. `bandMm`: how far it may move either way, for a model of the usual size. `may`: the only
 * triangles that may change sides; missing: all of them.
 */
export function snapEdge({ neighbours, sideCost, across }: Pick<RegionTree, 'neighbours' | 'sideCost' | 'across'>, chosen: Uint8Array, bandMm = SNAP_MM, may?: Uint8Array): Uint8Array {
  const n = chosen.length, far = new Float32Array(n).fill(Infinity), queue = new Queue(), near: number[] = [], place = new Int32Array(n).fill(-1);
  for (let t = 0; t < n; t++) if (!may || may[t]) for (let k = 0; k < 3; k++) {
    const o = neighbours[3 * t + k]!;
    if (o < 0 || chosen[o] === chosen[t]) continue;
    far[t] = 0;
    queue.add(0, t, 0);
    break;
  }
  for (let e = queue.take(); e; e = queue.take()) {
    if (place[e.a]! >= 0) continue;
    place[e.a] = near.push(e.a) - 1;
    for (let k = 0; k < 3; k++) {
      const o = neighbours[3 * e.a + k]!, d = e.key + across[3 * e.a + k]!;
      if (o < 0 || (may && !may[o]) || chosen[o] !== chosen[e.a] || d >= far[o]! || d > bandMm) continue;
      far[o] = d;
      queue.add(d, o, 0);
    }
  }
  const cut = new SmallestCut(near.length, Math.ceil(1.5 * near.length)), out = chosen.slice();
  near.forEach((t, i) => {
    let mean = 0, held = false;
    for (let k = 0; k < 3; k++) {
      const o = neighbours[3 * t + k]!;
      mean += across[3 * t + k]! / 3;
      // Beyond the band nothing moves.
      if (o >= 0 && place[o]! < 0) held = true;
      else if (o > t) cut.join(i, place[o]!, sideCost[3 * t + k]!, sideCost[3 * t + k]!);
    }
    // The further from where the edge was, the more it costs to move it there. A triangle as large as the way the edge may move stays where it is.
    const off = far[t]! + mean / 2, tie = held || off > bandMm ? 1e6 : 0.02 * mean * mean * (off / bandMm) ** 2;
    if (chosen[t]) cut.tie(i, tie, 0);
    else cut.tie(i, 0, tie);
  });
  const inside = cut.run();
  near.forEach((t, i) => (out[t] = inside[i]!));
  return out;
}

function clean(tree: RegionTree, chosen: Uint8Array): Uint8Array {
  const { neighbours } = tree;
  let now = chosen.slice();
  // A triangle can only change in the round after one beside it did.
  for (let round = 0, look: Iterable<number> = now.keys(), more = true; round < 20 && more; round++) {
    const then = now.slice(), next = new Set<number>();
    for (const t of look) {
      let yes = 0, no = 0;
      for (let k = 0; k < 3; k++) {
        const o = neighbours[3 * t + k]!;
        if (o >= 0) now[o] ? yes++ : no++;
      }
      if (yes >= 2) then[t] = 1;
      else if (no >= 2) then[t] = 0;
      if (then[t] === now[t]) continue;
      next.add(t);
      for (let k = 0; k < 3; k++) if (neighbours[3 * t + k]! >= 0) next.add(neighbours[3 * t + k]!);
    }
    now = then;
    look = next;
    more = next.size > 0;
  }
  const { island, sizes, kinds } = islands(tree, now);
  const largest = [0, 1].map((kind) => sizes.reduce((m, v, i) => (kinds[i] === kind ? Math.max(m, v) : m), 0));
  // A spot inside, up to an eighth of the choice, as the shine on an apple. It was a quarter, and hair took the face that looks out of it along. Loose bits of the choice itself: only specks, since two arms are two islands.
  const swap = sizes.map((v, i) => (kinds[i] ? v < 0.02 * largest[1]! : v < largest[0]! && v < largest[1]! / 8));
  return now.map((v, t) => (swap[island[t]!] ? 1 - v : v));
}

/** The connected pieces of a choice and of what is not chosen: the piece of each triangle, and the area and kind of each piece. */
function islands({ neighbours, triangleMm2 }: RegionTree, now: Uint8Array): { island: Int32Array; sizes: number[]; kinds: number[] } {
  const n = now.length, island = new Int32Array(n).fill(-1), sizes: number[] = [], kinds: number[] = [], stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (island[s]! >= 0) continue;
    const id = sizes.push(0) - 1;
    kinds.push(now[s]!);
    island[s] = id;
    stack.push(s);
    while (stack.length) {
      const t = stack.pop()!;
      sizes[id]! += triangleMm2[t]!;
      for (let k = 0; k < 3; k++) {
        const o = neighbours[3 * t + k]!;
        if (o < 0 || island[o]! >= 0 || now[o] !== now[t]) continue;
        island[o] = id;
        stack.push(o);
      }
    }
  }
  return { island, sizes, kinds };
}

export function scaleOf(p: Float32Array): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
  }
  return USUAL_MM / (Math.max(...hi.map((v, k) => v - lo[k]!)) || USUAL_MM);
}

/** The triangle across each side of each triangle, -1 for none. */
export function neighboursOf(x: Uint32Array, points: number): Int32Array {
  return neighborSteps(x, points, Infinity).next().value!;
}

/** Same adjacency, with pauses for long worker checks. */
export function* neighborSteps(x: Uint32Array, points: number, batch: number): Generator<undefined, Int32Array> {
  // The sides that begin at each point, one after the other, those still without a triangle beyond them. A Map of all of them took most of
  // the time of what asks for this again and again.
  const out = new Int32Array(x.length).fill(-1), first = new Int32Array(points).fill(-1), next = new Int32Array(x.length).fill(-1);
  /** Takes the side from `v` to `to` out of those that wait at `v`; -1 when there is none. */
  const taken = (v: number, to: number): number => {
    for (let i = first[v]!, was = -1; i >= 0; was = i, i = next[i]!) if (x[i % 3 === 2 ? i - 2 : i + 1] === to) {
      if (was < 0) first[v] = next[i]!; else next[was] = next[i]!;
      return i;
    }
    return -1;
  };
  for (let i = 0, pause = batch; i < x.length; i++) {
    if (i === pause) { pause += batch; yield; }
    const v = x[i]!, to = x[i % 3 === 2 ? i - 2 : i + 1]!, other = taken(to, v);
    if (other >= 0) {
      out[i] = Math.floor(other / 3);
      out[other] = Math.floor(i / 3);
    } else {
      taken(v, to); // the same side twice: the later one counts
      next[i] = first[v]!;
      first[v] = i;
    }
  }
  return out;
}

/** Rounds of averaging with the neighbours: takes the noise out and leaves the edges. */
function smooth(from: Float32Array, neighbours: Int32Array, unit = false, rounds = 4): Float32Array {
  let now = from;
  for (let round = 0; round < rounds; round++) {
    const then = new Float32Array(now.length);
    for (let i = 0; i < now.length; i += 3) {
      let a = 2 * now[i]!, b = 2 * now[i + 1]!, c = 2 * now[i + 2]!, w = 2;
      for (let k = 0; k < 3; k++) {
        const o = 3 * neighbours[i + k]!;
        if (o < 0) continue;
        a += now[o]!;
        b += now[o + 1]!;
        c += now[o + 2]!;
        w++;
      }
      if (unit) w = Math.hypot(a, b, c) || 1;
      then[i] = a / w;
      then[i + 1] = b / w;
      then[i + 2] = c / w;
    }
    now = then;
  }
  return now;
}

/** Colours as the eye tells them apart: CIE Lab. */
export function labOf(rgb: Uint8Array): Float32Array {
  const light = LIGHT, f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), out = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    if (i && rgb[i] === rgb[i - 3] && rgb[i + 1] === rgb[i - 2] && rgb[i + 2] === rgb[i - 1]) {
      out[i] = out[i - 3]!;
      out[i + 1] = out[i - 2]!;
      out[i + 2] = out[i - 1]!;
      continue;
    }
    const r = light[rgb[i]!]!, g = light[rgb[i + 1]!]!, b = light[rgb[i + 2]!]!;
    const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    out[i] = 116 * Y - 16;
    out[i + 1] = 500 * (X - Y);
    out[i + 2] = 200 * (Y - Z);
  }
  return out;
}

/** How light each step of red, green or blue is. Made once: `labOf` is often asked for one color at a time. */
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

/** The places of numbers of 0 or more from small to large, equal ones as they came: 16 bits at a time, many times faster than comparing on millions of them. */
export function ascending(numbers: Float64Array): Uint32Array {
  const bits = new Uint16Array(numbers.buffer, numbers.byteOffset, 4 * numbers.length), starts = new Uint32Array(65537);
  let now = Uint32Array.from(numbers, (_, i) => i), then = new Uint32Array(numbers.length);
  for (let digit = 0; digit < 4; digit++) {
    starts.fill(0);
    for (let i = digit; i < bits.length; i += 4) starts[bits[i]! + 1]!++;
    for (let v = 0; v < 65536; v++) starts[v + 1]! += starts[v]!;
    for (const i of now) then[starts[bits[4 * i + digit]!]!++] = i;
    [now, then] = [then, now];
  }
  return now;
}

/** Smallest first. */
class Queue {
  private readonly items: { key: number; a: number; b: number }[] = [];
  add(key: number, a: number, b: number): void {
    const l = this.items, it = { key, a, b };
    let i = l.push(it) - 1;
    for (; i > 0; ) {
      const up = (i - 1) >> 1;
      if (l[up]!.key <= key) break;
      l[i] = l[up]!;
      i = up;
    }
    l[i] = it;
  }
  take(): { key: number; a: number; b: number } | undefined {
    const l = this.items, first = l[0], last = l.pop();
    if (!l.length || !last) return first;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= l.length) break;
      if (down + 1 < l.length && l[down + 1]!.key < l[down]!.key) down++;
      if (last.key <= l[down]!.key) break;
      l[i] = l[down]!;
      i = down;
    }
    l[i] = last;
    return first;
  }
}

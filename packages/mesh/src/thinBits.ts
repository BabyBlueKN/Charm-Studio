/**
 * Bits of colour that no nozzle can show (CX-62): thinner than one printed line, or smaller than a speck, in a colour that is neither that of
 * the picture there nor that of what lies round them. Fixing colours along a picture leaves such: the pale of a claw along the edge of a sole.
 * `withoutSpecks` does not see them: claw and sole are one filament, or the bit hangs on a larger patch of its colour by a corner.
 */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface ThinSizes {
  /** Thinner than this, mm, is less than one printed line. */
  lineMm: number;
  /** A patch smaller than this is a speck, mm2. */
  dotMm2: number;
  /** Colours less apart than `same` (red, green, blue, of 441) are one; further than `unlike` from the picture is another colour than it shows. */
  same: number;
  unlike: number;
}
/** What lies along less than this share of a bit's edge does not lie round it. */
const LEAST_EDGE = 0.2;
/** Bits beside each other go one after the other. */
const MOST_ROUNDS = 4;

/**
 * `colour`: red, green and blue that each triangle is shown in; `picture`: what the picture has there; `may`: 1 for a triangle that may change.
 * `give(t, from)`: `t` is to look like `from`, a triangle beside its bit; it changes `colour`. `lends`: whether it may. Returns the bits that were given another colour, by their triangles.
 */
export function thinBits(mesh: TriMesh, near: Int32Array, colour: Uint8Array, picture: Uint8Array, may: Uint8Array, { lineMm, dotMm2, same, unlike }: ThinSizes, give: (t: number, from: number) => void, lends: (t: number, from: number) => boolean = () => true): number[][] {
  const { positions: p, indices: x } = mesh, n = near.length / 3, out: number[][] = [];
  const far = (a: Uint8Array, s: number, b: Uint8Array, t: number): number => Math.hypot(a[3 * s]! - b[3 * t]!, a[3 * s + 1]! - b[3 * t + 1]!, a[3 * s + 2]! - b[3 * t + 2]!);
  const long = (i: number): number => { const a = 3 * x[i]!, b = 3 * x[i % 3 === 2 ? i - 2 : i + 1]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };
  const area = (list: readonly number[]): number => list.reduce((s, t) => s + triangleArea(p, x, t), 0);
  const wrong = (t: number): boolean => !!may[t] && far(colour, t, picture, t) > unlike;
  // What is marked for one patch or bit, by the number of the turn it was marked in: a set for each of thousands took most of the time.
  const seen = new Uint32Array(n), inPatch = new Uint32Array(n), inBit = new Uint32Array(n), of = new Int32Array(n);
  let turn = 0;
  const points = p.length / 3, edgeOff = new Float64Array(points).fill(Infinity), wideOff = new Float64Array(points).fill(Infinity);
  /** The triangles at each point. */
  let first: Int32Array | null = null, around = new Int32Array(0);
  /** Triangles joined by `with`, from each one that is asked for. */
  const joined = (starts: readonly number[], goes: (t: number, o: number, start: number) => boolean): number[][] => {
    const all: number[][] = [], now = ++turn;
    for (const start of starts) {
      if (seen[start] === now) continue;
      const list = [start];
      seen[start] = now;
      for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && seen[o] !== now && goes(t, o, start)) { seen[o] = now; list.push(o); } }
      all.push(list);
    }
    return all;
  };

  for (let round = 0; round < MOST_ROUNDS; round++) {
    const starts: number[] = [];
    for (let t = 0; t < n; t++) if (wrong(t)) starts.push(t);
    if (!starts.length) break;
    let changed = false;
    of.fill(0);
    let id = 0;
    for (const patch of joined(starts, (t, o, start) => far(colour, t, colour, o) <= same && far(colour, start, colour, o) <= 1.5 * same)) {
      id++;
      for (const t of patch) of[t] = id;
      for (const bit of thinIn(patch)) {
        if (2 * area(bit.filter(wrong)) < area(bit)) continue;
        // What lies round it, that which is most like the picture first.
        const mine = ++turn, edge = new Map<number, { from: number; long: number }>();
        let all = 0;
        for (const t of bit) inBit[t] = mine;
        for (const t of bit) for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!;
          if (o < 0 || inBit[o] === mine) continue;
          const l = long(3 * t + k);
          all += l;
          if (of[o] === id || !lends(t, o)) continue;
          const key = (colour[3 * o]! << 16) | (colour[3 * o + 1]! << 8) | colour[3 * o + 2]!, e = edge.get(key);
          if (e) e.long += l; else edge.set(key, { from: o, long: l });
        }
        const unlikeIt = (o: number | null): number => bit.reduce((s, t) => s + triangleArea(p, x, t) * far(colour, o ?? t, picture, t), 0);
        let best = -1, least = unlikeIt(null);
        for (const { from: o } of edge.values()) {
          let along = 0;
          for (const e of edge.values()) if (far(colour, o, colour, e.from) <= same) along += e.long;
          if (along < LEAST_EDGE * all) continue;
          const d = unlikeIt(o);
          if (d < least) [best, least] = [o, d];
        }
        if (best < 0) continue;
        for (const t of bit) if (may[t]) give(t, best);
        out.push(bit);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;

  /** The parts of a patch that are thinner than a line: all of it, or what hangs on the wider rest. */
  function thinIn(patch: number[]): number[][] {
    const mine = ++turn, todo: number[] = [];
    let round = 0;
    for (const t of patch) inPatch[t] = mine;
    for (const t of patch) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && inPatch[o] === mine) continue;
      round += long(3 * t + k);
      for (const v of [x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!]) if (edgeOff[v] === Infinity) { edgeOff[v] = 0; todo.push(v); }
    }
    const mm2 = area(patch);
    if (mm2 < dotMm2 || 2 * mm2 < lineMm * round) { for (const v of todo) edgeOff[v] = Infinity; return [patch]; }
    first ??= trianglesAt();
    /** How far each point is from those in `list`, up to `most`, along the sides of the patch. */
    const reach = (off: Float64Array, list: number[], most: number): void => {
      for (const v of list) for (let j = first![v]!; j < first![v + 1]!; j++) {
        const t = around[j]!;
        if (inPatch[t] !== mine) continue;
        for (let k = 0; k < 3; k++) {
          const o = x[3 * t + k]!;
          if (o === v) continue;
          const dx = p[3 * v]! - p[3 * o]!, dy = p[3 * v + 1]! - p[3 * o + 1]!, dz = p[3 * v + 2]! - p[3 * o + 2]!, d = off[v]! + Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d <= most && d < off[o]!) { off[o] = d; list.push(o); }
        }
      }
    };
    reach(edgeOff, todo, lineMm / 2);
    // Wide: a point further than half a line from the edge, or a triangle that has room for a line itself.
    const start: number[] = [], roomy = (t: number): boolean => (4 * triangleArea(p, x, t)) / (long(3 * t) + long(3 * t + 1) + long(3 * t + 2)) >= lineMm;
    for (const t of patch) {
      const big = roomy(t);
      for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; if ((big || edgeOff[v] === Infinity) && wideOff[v] === Infinity) { wideOff[v] = 0; start.push(v); } }
    }
    reach(wideOff, start, lineMm);
    const is = ++turn, thin = patch.filter((t) => (wideOff[x[3 * t]!] === Infinity || wideOff[x[3 * t + 1]!] === Infinity || wideOff[x[3 * t + 2]!] === Infinity) && !roomy(t));
    for (const t of thin) inPatch[t] = is;
    for (const v of todo) edgeOff[v] = Infinity;
    for (const v of start) wideOff[v] = Infinity;
    return joined(thin, (_, o) => inPatch[o] === is);
  }
  function trianglesAt(): Int32Array {
    const at = new Int32Array(points + 1);
    for (const v of x) at[v + 1]!++;
    for (let v = 0; v < points; v++) at[v + 1]! += at[v]!;
    const fill = at.slice();
    around = new Int32Array(x.length);
    x.forEach((v, i) => { around[fill[v]!++] = Math.floor(i / 3); });
    return at;
  }
}

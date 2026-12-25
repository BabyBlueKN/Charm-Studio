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
  /** Triangles joined by `with`, from each one that is asked for. */
  const joined = (starts: readonly number[], seen: Set<number>, goes: (t: number, o: number, start: number) => boolean): number[][] => {
    const all: number[][] = [];
    for (const start of starts) {
      if (seen.has(start)) continue;
      const list = [start];
      seen.add(start);
      for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !seen.has(o) && goes(t, o, start)) { seen.add(o); list.push(o); } }
      all.push(list);
    }
    return all;
  };

  for (let round = 0; round < MOST_ROUNDS; round++) {
    const starts: number[] = [];
    for (let t = 0; t < n; t++) if (wrong(t)) starts.push(t);
    if (!starts.length) break;
    let changed = false;
    const of = new Map<number, number[]>();
    for (const patch of joined(starts, new Set(), (t, o, start) => far(colour, t, colour, o) <= same && far(colour, start, colour, o) <= 1.5 * same)) {
      for (const t of patch) of.set(t, patch);
      for (const bit of thinIn(patch)) {
        if (2 * area(bit.filter(wrong)) < area(bit)) continue;
        // What lies round it, that which is most like the picture first.
        const inside = new Set(bit), edge = new Map<number, { from: number; long: number }>();
        let all = 0;
        for (const t of bit) for (let k = 0; k < 3; k++) {
          const o = near[3 * t + k]!;
          if (o < 0 || inside.has(o)) continue;
          const l = long(3 * t + k);
          all += l;
          if (of.get(o) === patch || !lends(t, o)) continue;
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
    const own = new Set(patch), at = new Map<number, number>(), todo: number[] = [];
    let round = 0;
    for (const t of patch) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && own.has(o)) continue;
      round += long(3 * t + k);
      for (const v of [x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!]) if (!at.has(v)) { at.set(v, 0); todo.push(v); }
    }
    if (area(patch) < dotMm2 || 2 * area(patch) < lineMm * round) return [patch];
    const around = new Map<number, number[]>();
    for (const t of patch) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!, l = around.get(v); if (l) l.push(t); else around.set(v, [t]); }
    /** How far each point is from those in `from`, up to `most`, along the sides of the patch. */
    const reach = (from: Map<number, number>, list: number[], most: number): void => {
      for (const v of list) for (const t of around.get(v) ?? []) for (let k = 0; k < 3; k++) {
        const o = x[3 * t + k]!, d = from.get(v)! + Math.hypot(p[3 * v]! - p[3 * o]!, p[3 * v + 1]! - p[3 * o + 1]!, p[3 * v + 2]! - p[3 * o + 2]!);
        if (d <= most && d < (from.get(o) ?? Infinity)) { from.set(o, d); list.push(o); }
      }
    };
    reach(at, todo, lineMm / 2);
    // Wide: a point further than half a line from the edge, or a triangle that has room for a line itself.
    const wide = new Map<number, number>(), first: number[] = [], big = new Set<number>();
    for (const t of patch) {
      const roomy = (4 * triangleArea(p, x, t)) / (long(3 * t) + long(3 * t + 1) + long(3 * t + 2)) >= lineMm;
      if (roomy) big.add(t);
      for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; if ((roomy || !at.has(v)) && !wide.has(v)) { wide.set(v, 0); first.push(v); } }
    }
    reach(wide, first, lineMm);
    const thin = new Set(patch.filter((t) => !big.has(t) && ![0, 1, 2].every((k) => wide.has(x[3 * t + k]!))));
    return joined([...thin], new Set(), (_, o) => thin.has(o));
  }
}

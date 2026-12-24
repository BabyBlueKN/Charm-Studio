/**
 * One flat triangle divided along lines that lie in it (CX-62): every line becomes sides of the smaller triangles, which are as full as they
 * can be. Every question of left and right is answered exactly (exact.ts), so lines that nearly touch give no hole and no overlap.
 */
import { TooClose, turn, type ExactPoint, type Look } from './exact';

export interface FlatAsk {
  look: Look;
  /** The three corners first, counter-clockwise. */
  points: ExactPoint[];
  /** Points on each side, in order from corner 0 to 1, 1 to 2 and 2 to 0. */
  sides: [number[], number[], number[]];
  /** Points inside. */
  inside: number[];
  /** Lines from point to point: no two cross but at a point. */
  lines: [number, number][];
}

/** Three point numbers for each triangle, counter-clockwise. */
export function divideFlat({ look, points, sides, inside, lines }: FlatAsk): [number, number, number][] {
  const N = points.length, third = new Map<number, number>(), out = new Int32Array(N).fill(-1), fixed = new Set<number>();
  const side = (a: number, b: number, c: number): number => turn(look, points[a]!, points[b]!, points[c]!);
  // Only for how full a triangle is: in its own plane, about the size of 1.
  const at = flatOf(points);
  const add = (a: number, b: number, c: number): void => { third.set(a * N + b, c); third.set(b * N + c, a); third.set(c * N + a, b); out[a] = b; out[b] = c; out[c] = a; };
  const drop = (a: number, b: number, c: number): void => { third.delete(a * N + b); third.delete(b * N + c); third.delete(c * N + a); };
  const edge = (a: number, b: number): number => (a < b ? a * N + b : b * N + a);
  /** How far `d` lies within the circle round the others. */
  const within = (a: number, b: number, c: number, d: number): number => {
    const [dx, dy] = at[d]!, ax = at[a]![0] - dx, ay = at[a]![1] - dy, bx = at[b]![0] - dx, by = at[b]![1] - dy, cx = at[c]![0] - dx, cy = at[c]![1] - dy, p = ax * ax + ay * ay, q = bx * bx + by * by, r = cx * cx + cy * cy;
    return (ax * (by * r - q * cy) - ay * (bx * r - q * cx) + p * (bx * cy - by * cx)) / (Math.max(p, q, r) ** 2 || 1);
  };
  let turns = 0;
  const most = 200 * N + 2000;
  /** The side from `a` to `b` is laid the other way where that makes fuller triangles. */
  const even = (list: [number, number][]): void => {
    while (list.length && turns < most) {
      const [a, b] = list.pop()!, c = third.get(a * N + b), d = third.get(b * N + a);
      if (c === undefined || d === undefined || fixed.has(edge(a, b)) || !(within(a, b, c, d) > 1e-9) || side(a, d, c) <= 0 || side(d, b, c) <= 0) continue;
      turns++;
      drop(a, b, c);
      drop(b, a, d);
      add(a, d, c);
      add(d, b, c);
      list.push([a, d], [d, b], [b, c], [c, a]);
    }
  };
  const onSide = (p: number, a: number, b: number): void => {
    const c = third.get(a * N + b)!, d = third.get(b * N + a), again: [number, number][] = [[b, c], [c, a]];
    drop(a, b, c);
    if (d !== undefined) drop(b, a, d);
    add(a, p, c);
    add(p, b, c);
    if (d !== undefined) { add(b, p, d); add(p, a, d); again.push([a, d], [d, b]); }
    even(again);
  };
  const put = (p: number, from: number): void => {
    let a = from, b = out[from]!, c = third.get(a * N + b)!;
    for (let step = 0; ; step++) {
      if (step > 4 * N + 100) [a, b, c] = around(p);
      const s = [side(a, b, p), side(b, c, p), side(c, a, p)] as const, k = step % 3, away = [k, (k + 1) % 3, (k + 2) % 3].find((i) => s[i]! < 0);
      if (away === undefined) {
        const on = s.filter((v) => !v).length;
        if (on > 1) throw new TooClose('Two points of a triangle are one.');
        if (on) { const i = s.indexOf(0); onSide(p, ...([[a, b], [b, c], [c, a]] as const)[i]!); return; }
        drop(a, b, c);
        add(a, b, p);
        add(b, c, p);
        add(c, a, p);
        even([[a, b], [b, c], [c, a]]);
        return;
      }
      const [q, r] = ([[a, b], [b, c], [c, a]] as const)[away]!, o = third.get(r * N + q);
      if (o === undefined) throw new TooClose('A point lies beside its triangle.');
      [a, b, c] = [r, q, o];
    }
  };
  /** The triangle a point lies in, when walking there went in circles. */
  const around = (p: number): [number, number, number] => {
    for (const [k, c] of third) { const a = Math.floor(k / N), b = k % N; if (side(a, b, p) >= 0 && side(b, c, p) >= 0 && side(c, a, p) >= 0) return [a, b, c]; }
    throw new TooClose('A point lies beside its triangle.');
  };

  add(0, 1, 2);
  sides.forEach((list, i) => { let a = i; const b = (i + 1) % 3; for (const p of list) { onSide(p, a, b); a = p; } });
  let last = 0;
  for (const p of inside) { put(p, last); last = p; }

  for (const [u, v] of lines) {
    if (!third.has(u * N + v) && !third.has(v * N + u)) {
      // The sides that lie across the line, from one end to the other.
      let x = out[u]!, y = third.get(u * N + x)!;
      const start = x, ahead = (): boolean => side(u, x, v) > 0 && side(u, v, y) > 0;
      while (!ahead()) { const z = third.get(u * N + y); if (z === undefined || y === start) { x = -1; break; } x = y; y = z; }
      if (x < 0) {
        x = start;
        y = third.get(u * N + x)!;
        while (!ahead()) { const z = third.get(x * N + u); if (z === undefined || z === start) throw new TooClose('A line leaves its triangle.'); y = x; x = z; }
      }
      const across: [number, number][] = [[x, y]];
      for (;;) {
        const d = third.get(y * N + x);
        if (d === undefined || across.length > 3 * N) throw new TooClose('A line leaves its triangle.');
        if (d === v) break;
        const s = side(u, v, d);
        if (!s) throw new TooClose('A line runs through a point.');
        if (s > 0) y = d;
        else x = d;
        across.push([x, y]);
      }
      for (let tries = 0; across.length; tries++) {
        if (tries > 50 * N + 1000) throw new TooClose('A line could not be laid.');
        const [a, b] = across.shift()!, c = third.get(a * N + b)!, d = third.get(b * N + a)!;
        if (fixed.has(edge(a, b))) throw new TooClose('Two lines cross.');
        if (side(a, d, c) <= 0 || side(d, b, c) <= 0) { across.push([a, b]); continue; }
        drop(a, b, c);
        drop(b, a, d);
        add(a, d, c);
        add(d, b, c);
        if (c !== u && c !== v && d !== u && d !== v && side(u, v, c) !== side(u, v, d)) across.push(side(u, v, c) < 0 ? [c, d] : [d, c]);
      }
      if (!third.has(u * N + v) && !third.has(v * N + u)) throw new TooClose('A line could not be laid.');
    }
    fixed.add(edge(u, v));
  }
  turns = 0;
  even([...third.keys()].map((k): [number, number] => [Math.floor(k / N), k % N]).filter(([a, b]) => a < b));
  const made: [number, number, number][] = [];
  for (const [k, c] of third) { const a = Math.floor(k / N), b = k % N; if (a < b && a < c) made.push([a, b, c]); }
  return made;
}

/** Points in the plane of the first three, with the longest side of that triangle about 1. */
function flatOf(points: readonly ExactPoint[]): [number, number][] {
  const [a, b, c] = [points[0]!.near, points[1]!.near, points[2]!.near], sub = (p: readonly number[], q: readonly number[]): number[] => p.map((v, k) => v - q[k]!), dot = (p: readonly number[], q: readonly number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  const u = sub(b, a), l = Math.hypot(...u) || 1, x = u.map((v) => v / l), w = sub(c, a), d = dot(w, x), y0 = w.map((v, k) => v - d * x[k]!), h = Math.hypot(...y0) || 1, y = y0.map((v) => v / h), size = Math.max(l, Math.hypot(...w), 1);
  return points.map(({ near }) => { const q = sub(near, a); return [dot(q, x) / size, dot(q, y) / size]; });
}

/**
 * Lines between two colours brought into the groove beside them (CX-80; owner, 2026-12-25: "bring back crisp details ... no color bleed
 * anywhere"). A model made by AI has its shape and its colours from two different guesses: the purple of a stripe goes over the groove that
 * ends it, or stops a millimetre short. Someone painting it by hand paints up to the groove.
 *
 * Near each line between two colours the cheapest other line is looked for (minCut.ts): the bottom of a groove costs next to nothing, flat
 * skin its full length, and going further away a little more. What would change sides is taken one place at a time, and only where the
 * line comes to lie in a groove and did not lie in one before. So a line on flat skin, as round an iris, a highlight, a cheek or a printed pattern, stays.
 */
import type { Local } from './cut';
import { groupsOf } from './colourLines';
import { SmallestCut } from './minCut';
import { labOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface GrooveLineSizes {
  /** Grooves are looked for as wide as this, mm, against the skin this much wider (plates.ts). */
  grooveMm: number;
  aroundMm: number;
  /** A line is moved into a groove from this depth on, mm. */
  leastMm: number;
  /** So far at most, mm. */
  reachMm: number;
  /** A line in a groove as deep as this costs about a third, mm. */
  lowMm: number;
  /** At least this share of the new line lies in the groove, and it costs at most this share of what the old one did: a line in the bottom already stays. */
  inGroove: number;
  cheaper: number;
  /** Nothing moves this near to a colour darker than `darkLight` (CIE Lab, 0 to 100), mm: an eye with its lashes is painted, not grooved. */
  darkMm: number;
  darkLight: number;
  /** A patch that would lose more than this share of its skin keeps all of it. */
  mostLost: number;
  /** Beside a line in a groove the soft edge of the picture is made clean so far, mm: two parts meet there. On flat skin, as round a cheek, it stays. */
  edgeMm: number;
}
/** A line in a groove may be so many times as long as the one it was. */
const LONGER = 1.15;

/** How deep each point of a surface lies in a groove, for one that was divided since `deep` was looked up: its first points are those of that one, the others lie between them. */
export function depthsOn(mesh: TriMesh, deep: Float32Array): Float32Array {
  const points = mesh.positions.length / 3, out = new Float32Array(points), known = new Uint8Array(points), { indices: x } = mesh;
  out.set(deep);
  known.fill(1, 0, deep.length);
  for (let left = points > deep.length, round = 0; left && round < 60; round++) {
    const sum = new Map<number, { all: number; count: number }>();
    left = false;
    for (let i = 0; i < x.length; i++) {
      const v = x[i]!;
      if (known[v]) continue;
      left = true;
      const t = i - (i % 3);
      for (let k = 0; k < 3; k++) if (known[x[t + k]!]) { const s = sum.get(v) ?? { all: 0, count: 0 }; s.all += out[x[t + k]!]!; s.count++; sum.set(v, s); }
    }
    for (const [v, { all, count }] of sum) { out[v] = all / count; known[v] = 1; }
    if (!sum.size) break;
  }
  return out;
}

/** Changes `paint`, the colour of each triangle (`none`: of no colour). Gives how much skin changed sides, mm2, and a triangle of each place. */
export function linesToGrooves(mesh: Local, paint: Uint8Array, deep: Float32Array, near: Int32Array, free: Uint8Array, sizes: GrooveLineSizes, none = 255): { mm2: number; places: number[] } {
  const { positions: p, indices: x } = mesh, n = paint.length, off = new Float64Array(n).fill(Infinity), other = new Uint8Array(n).fill(none), middle = new Float32Array(3 * n);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) middle[3 * t + k] = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const across = (t: number, o: number): number => Math.hypot(middle[3 * t]! - middle[3 * o]!, middle[3 * t + 1]! - middle[3 * o + 1]!, middle[3 * t + 2]! - middle[3 * o + 2]!);
  const side = (i: number): [number, number] => [x[i]!, x[i % 3 === 2 ? i - 2 : i + 1]!], long = (i: number): number => { const [a, b] = side(i); return Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!); }, low = (i: number): number => { const [a, b] = side(i); return (deep[a]! + deep[b]!) / 2; };
  // The skin near each line, how far from it, and the colour on the other side of the nearest one.
  let todo: number[] = [];
  for (let i = 0; i < near.length; i++) { const t = Math.floor(i / 3), o = near[i]!; if (o >= 0 && paint[o] !== paint[t] && paint[o] !== none && paint[t] !== none && off[t] !== 0) { off[t] = 0; other[t] = paint[o]!; todo.push(t); } }
  const band = new Set(todo);
  while (todo.length) {
    const next: number[] = [];
    for (const t of todo) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || paint[o] !== paint[t]) continue;
      const d = off[t]! + across(t, o);
      if (d <= sizes.reachMm && d < off[o]!) { off[o] = d; other[o] = other[t]!; next.push(o); band.add(o); }
    }
    todo = next;
  }
  // No groove anywhere near: nothing to do there, and most lines of a face are so.
  const list = [...band].sort((a, b) => a - b), pairOf = (t: number): number => (paint[t]! < other[t]! ? 256 * paint[t]! + other[t]! : 256 * other[t]! + paint[t]!), seen = new Uint8Array(n), was = paint.slice(), flipped = new Uint8Array(n), place = new Int32Array(n).fill(-1);
  for (const start of list) {
    if (seen[start]) continue;
    const part = [start], pair = pairOf(start), a = pair >> 8;
    let grooved = false, joins = 0;
    seen[start] = 1;
    for (const t of part) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (low(3 * t + k) >= sizes.leastMm) grooved = true;
      if (o < 0 || !band.has(o) || pairOf(o) !== pair) continue;
      joins++;
      if (!seen[o]) { seen[o] = 1; part.push(o); }
    }
    if (!grooved) continue;
    part.forEach((t, i) => { place[t] = i; });
    const cut = new SmallestCut(part.length, joins);
    part.forEach((t, i) => {
      let held = false;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) continue;
        // Where the skin near this line ends the colour stays as it is.
        if (place[o]! < 0 || !free[t]) { held = true; continue; }
        if (o > t) { const cost = long(3 * t + k) * (0.05 + Math.exp(-Math.max(0, low(3 * t + k)) / sizes.lowMm)); cut.join(i, place[o]!, cost, cost); }
      }
      const tie = held ? 1e6 : 0.05 * triangleArea(p, x, t) * (off[t]! / sizes.reachMm) ** 2;
      if (paint[t] === a) cut.tie(i, tie, 0); else cut.tie(i, 0, tie);
    });
    const inside = cut.run();
    part.forEach((t, i) => { if ((inside[i] === 1) !== (paint[t] === a)) flipped[t] = 1; });
    for (const t of part) place[t] = -1;
  }
  // One place after the other: only what comes to lie in a groove and did not lie in one.
  const places: number[] = [];
  let mm2 = 0;
  const patch = new Int32Array(n).fill(-1), size: number[] = [], lost: number[] = [], taken: number[][] = [];
  groupsOf(was, near, (c) => c !== none).forEach((g, i) => { for (const t of g) patch[t] = i; size.push(g.reduce((s, t) => s + triangleArea(p, x, t), 0)); lost.push(0); });
  for (const g of groupsOf(Uint8Array.from(flipped, (v, t) => (v ? was[t]! : none)), near, (c) => c !== none)) {
    let third = 0, old = 0, oldCost = 0, fresh = 0, freshIn = 0, freshCost = 0;
    const mine = new Set(g);
    for (const t of g) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || mine.has(o)) continue;
      if (was[o] !== was[t] && was[o] !== other[t]) { third += long(3 * t + k); continue; }
      const l = long(3 * t + k), d = low(3 * t + k), c = l * Math.exp(-Math.max(0, d) / sizes.lowMm);
      if (was[o] === was[t]) { fresh += l; freshCost += c; if (d >= sizes.leastMm) freshIn += l; } else { old += l; oldCost += c; }
    }
    // A stripe that would go to both sides leaves next to no new line.
    // One that reaches a third colour is a rim, as of a lip, and would go. A line that gets longer gets more uneven.
    if (!old || fresh < 0.25 * old || fresh > LONGER * old || third > 0.1 * (old + fresh) || freshIn < sizes.inGroove * fresh || freshCost > sizes.cheaper * oldCost) continue;
    lost[patch[g[0]!]!]! += g.reduce((s, t) => s + triangleArea(p, x, t), 0);
    taken.push(g);
  }
  for (const g of taken) {
    const i = patch[g[0]!]!;
    if (lost[i]! > sizes.mostLost * size[i]!) continue;
    for (const t of g) { paint[t] = other[t]!; mm2 += triangleArea(p, x, t); }
    places.push(g[g.length >> 1]!);
  }
  return { mm2, places };
}

/** 1 for each triangle that is further than this from every colour as dark as that, going over the skin. */
export function farFromDark({ positions: p, indices: x }: TriMesh, paint: Uint8Array, near: Int32Array, colours: readonly (readonly [number, number, number])[], { darkMm, darkLight }: Pick<GrooveLineSizes, 'darkMm' | 'darkLight'>): Uint8Array {
  const n = paint.length, lab = labOf(Uint8Array.from(colours.flat())), dark = colours.map((_, c) => lab[3 * c]! < darkLight), out = new Uint8Array(n).fill(1), off = new Float32Array(n).fill(Infinity), list: number[] = [], middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  for (let t = 0; t < n; t++) if (dark[paint[t]!]) { out[t] = 0; if ([0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && !dark[paint[o]!]; })) { off[t] = 0; list.push(t); } }
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || dark[paint[o]!]) continue;
    const d = off[t]! + Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
    if (d <= darkMm && d < off[o]!) { off[o] = d; out[o] = 0; list.push(o); }
  }
  return out;
}

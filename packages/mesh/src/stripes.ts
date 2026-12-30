/**
 * All stripes of a ring in two colours by turns, from a click on one of them (CX-69; owner, 2026-12-25, of a puffed sleeve: "the part on her
 * shoulder should be 2 colors, purple and light pink").
 *
 * The areas come from the grooves (plates.ts). From the one that was clicked the ring goes on to every area beside it that is about as large and
 * meets it along a good part of its edge: so not to the cuff, which meets a stripe only at its end, and not to the dress, which is far larger.
 * And only where it is painted in the two colours or a mix of them, which is what a muddy stripe has: so not to skin, hair or lace beside it.
 * Which stripe has which colour: the clicked one has the first; of all ways to give the others one of the two, the one is taken in which the
 * fewest neighbours are alike, and which agrees best with what is painted there. So one stripe that a stray groove divides stays one colour,
 * and a ring with an odd number has its two alike where the paint says so.
 */
import type { ColourLineSizes } from './colourLines';
import type { Local } from './cut';
import { fill, mainColour, type FillSizes } from './fill';
import { nearestTo, type HealFailed, type HealMark, type HealPaint, type Healed } from './heal';
import { plateAt, type Plates } from './plates';
import { likeOf, type TriMesh } from './types';
import { triangleArea } from './topology';

type Rgb = readonly [number, number, number];

export interface StripeSizes {
  /** An area belongs to the ring when it is at most so many times larger or smaller than the one that was clicked... */
  alike: number;
  /** ...and shares at least this part of the edge of the smaller of the two. */
  shares: number;
  /** What is painted there counts so much beside the turns. */
  painted: number;
  /** At least this share of it is painted in the two colours or what lies between them, up to offBy (red, green and blue) beside. */
  ours: number;
  offBy: number;
  /** At most so many. */
  most: number;
}
export interface Stripe { /** Its number among the plates. */ plate: number; /** A triangle well inside it. */ triangle: number; first: boolean; mm2: number }

/** Where a colour lies on the way from one to the other, 0 to 1; null further than `offBy` beside it. */
export function betweenColours(c: Rgb, first: Rgb, second: Rgb, offBy: number): number | null {
  const way = [0, 1, 2].map((k) => second[k]! - first[k]!), all = way.reduce((s, v) => s + v * v, 0), at = all ? Math.min(1, Math.max(0, way.reduce((s, v, k) => s + v * (c[k]! - first[k]!), 0) / all)) : 0;
  return Math.hypot(...way.map((v, k) => c[k]! - first[k]! - at * v)) <= offBy ? at : null;
}

/** `steps`: no further from the clicked one than so many stripes. `paintOf`: 0 where a triangle has the first colour, 1 the second, between them for a mix, null for another (`betweenColours`). */
export function stripesFrom(mesh: TriMesh, { of }: Plates, clicked: number, paintOf: (t: number) => number | null, sizes: StripeSizes, steps = Infinity): Stripe[] {
  const { positions: p, indices: x } = mesh, n = x.length / 3;
  const labelOf = (t: number): number => { const a = of[x[3 * t]!]!, b = of[x[3 * t + 1]!]!, c = of[x[3 * t + 2]!]!; return b === c ? b : a; };
  // How long the edge between two areas is: half the sides of the triangles that lie across it.
  const area = new Map<number, number>(), one = new Map<number, number>(), two = new Map<number, number>(), round = new Map<number, number>(), beside = new Map<number, Map<number, number>>(), add = (m: Map<number, number>, k: number, v: number): void => void m.set(k, (m.get(k) ?? 0) + v);
  for (let t = 0; t < n; t++) {
    const mm2 = triangleArea(p, x, t), l = labelOf(t), paint = paintOf(t);
    add(area, l, mm2);
    if (paint !== null) { add(one, l, (1 - paint) * mm2); add(two, l, paint * mm2); }
    const [a, b, c] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], [la, lb, lc] = [of[a]!, of[b]!, of[c]!];
    if (la === lb && lb === lc) continue;
    // The corner that is by itself: the edge crosses the triangle beside it, halfway.
    const [alone, u, v] = lb === lc ? [a, b, c] : la === lc ? [b, a, c] : [c, a, b], long = Math.hypot(p[3 * u]! - p[3 * v]!, p[3 * u + 1]! - p[3 * v + 1]!, p[3 * u + 2]! - p[3 * v + 2]!) / 2, i = of[alone]!, j = of[u]!;
    for (const [g, k] of [[i, j], [j, i]] as const) { add(round, g, long); let m = beside.get(g); if (!m) beside.set(g, (m = new Map())); add(m, k, long); }
  }
  const start = labelOf(clicked), size = area.get(start) ?? 0, ring = [start], place = new Map([[start, 0]]), far = new Map([[start, 0]]);
  const fits = (l: number): boolean => { const a = area.get(l) ?? 0; return a * sizes.alike >= size && a <= sizes.alike * size && (one.get(l) ?? 0) + (two.get(l) ?? 0) >= sizes.ours * a; }, meets = (a: number, b: number): number => (beside.get(a)?.get(b) ?? 0) / Math.max(1e-9, Math.min(round.get(a) ?? 0, round.get(b) ?? 0));
  for (const l of ring) if (far.get(l)! < steps) for (const [o] of [...(beside.get(l) ?? [])].sort((a, b) => b[1] - a[1] || a[0] - b[0])) if (!place.has(o) && ring.length < sizes.most && fits(o) && meets(l, o) >= sizes.shares) { place.set(o, ring.length); far.set(o, far.get(l)! + 1); ring.push(o); }
  // Every way to give the others one of two colours is gone through, but none that costs more than the best so far.
  const links = ring.map((l, i) => ring.slice(0, i).flatMap((o, j) => { const m = meets(l, o); return m >= sizes.shares ? [{ j, m }] : []; })), not = ring.map((l) => { const a = one.get(l) ?? 0, b = two.get(l) ?? 0, all = Math.max(1e-9, a + b); return [(sizes.painted * b) / all, (sizes.painted * a) / all] as const; });
  const now = new Uint8Array(ring.length);
  let best = Infinity, found = now.slice();
  const go = (i: number, cost: number): void => {
    if (cost >= best) return;
    if (i === ring.length) { best = cost; found = now.slice(); return; }
    const both = [0, 1].map((c) => links[i]!.reduce((s, { j, m }) => s + (now[j] === c ? m : 0), not[i]![c as 0 | 1])), order = both[0]! <= both[1]! ? [0, 1] : [1, 0];
    for (const c of order) { now[i] = c; go(i + 1, cost + both[c]!); }
  };
  now[0] = 0;
  go(1, 0);
  // The middle of each: its triangle furthest from the edge would be best; the one nearest to the middle of its points does, being in it.
  const sum = ring.map(() => [0, 0, 0]), near = ring.map(() => ({ off: Infinity, t: clicked })), middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  for (let t = 0; t < n; t++) { const i = place.get(labelOf(t)); if (i !== undefined) { const a = triangleArea(p, x, t); for (let k = 0; k < 3; k++) sum[i]![k]! += a * middle(t, k); } }
  for (let t = 0; t < n; t++) {
    const i = place.get(labelOf(t));
    if (i === undefined || !i || of[x[3 * t]!] !== of[x[3 * t + 1]!] || of[x[3 * t]!] !== of[x[3 * t + 2]!]) continue;
    const off = Math.hypot(...[0, 1, 2].map((k) => middle(t, k) - sum[i]![k]! / area.get(ring[i]!)!));
    if (off < near[i]!.off) near[i] = { off, t };
  }
  return ring.map((l, i) => ({ plate: l, triangle: near[i]!.t, first: !found[i], mm2: area.get(l) ?? 0 }));
}

/**
 * Fills all stripes of a ring by turns: the clicked one with `mark.to`, the next with `mark.turns`; without those with what most of each is
 * painted. `shape`: the surface the plates are of, before any colour was changed.
 */
export function fillTurns(mesh: Local, paint: HealPaint, mark: HealMark, plates: Plates, shape: Local, sizes: FillSizes, lines: ColourLineSizes): Healed | HealFailed {
  const spot = mark.lines[0]?.[0], at = spot ? nearestTo(mesh, spot) : -1;
  if (!spot || at < 0) return { ok: false, why: 'missed' };
  const own = (s: number): Rgb => { const m = Math.max(s, likeOf(s)); return [paint.rgb[3 * m]!, paint.rgb[3 * m + 1]!, paint.rgb[3 * m + 2]!]; }, colourOf = (t: number): Rgb => own(shape.source[t]!);
  const first = mark.to ?? mainColour(mesh, paint, plateAt(mesh, plates, at, sizes).on), clicked = nearestTo(shape, spot);
  if (first === null) return { ok: false, why: 'missed' };
  let second = typeof mark.turns === 'number' ? mark.turns : null;
  if (second === null) {
    // What the areas beside it that are like it are painted, but for the first colour itself.
    const kind = paint.kind(...own(first)), by = new Map<number, number>(), beside = stripesFrom(shape, plates, clicked, () => 0, sizes.stripes, 1), of = new Set(beside.slice(1).map((s) => s.plate));
    for (let t = 0; t < shape.source.length; t++) if (of.has(plates.of[shape.indices[3 * t]!]!)) { const k = paint.kind(...colourOf(t)); if (k !== 255 && k !== kind) by.set(k, (by.get(k) ?? 0) + triangleArea(shape.positions, shape.indices, t)); }
    const most = [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (!most) return { ok: false, why: 'same' };
    second = paint.colours[most[0]]!.triangle;
  }
  const a = own(first), b = own(second), { positions: p, indices: x } = shape;
  let now = mesh, mm2 = 0;
  for (const s of stripesFrom(shape, plates, clicked, (t) => betweenColours(colourOf(t), a, b, sizes.stripes.offBy), sizes.stripes)) {
    const middle = s.triangle === clicked ? spot : ([0, 1, 2].map((k) => (p[3 * x[3 * s.triangle]! + k]! + p[3 * x[3 * s.triangle + 1]! + k]! + p[3 * x[3 * s.triangle + 2]! + k]!) / 3) as [number, number, number]);
    const r = fill(now, paint, { lines: [[middle]], to: s.first ? first : second }, plates, sizes, lines);
    if (r.ok) { now = r.mesh; mm2 += r.mm2; }
  }
  return now !== mesh ? { ok: true, mesh: now, mm2 } : { ok: false, why: 'same' };
}

import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { SEAM_SIZES, seamSkin, seamThrough, type KnownLegs } from './seam';
import { edgeLeg, edgeMarks, edgesAhead, facing, liesOnEdge, meetsItself, snapLine, snapOpen, snapPlace, withoutSlips, type WayBetween } from './snapLine';
import type { Vec3 } from './types';

const S = splitterDefaults.snap, SEAM = { ...SEAM_SIZES, ...splitterDefaults.seam, groove: 0 };
/** A sheet of 60 x 40 mm in squares of `square` mm, as high as `high` says, painted as `paint` says by the middle of each triangle. */
function sheet(high: (x: number, y: number) => number, paint: ((x: number, y: number) => number) | null = null, differ?: (a: number, b: number) => number, square = 0.5) {
  const W = 60 / square, H = 40 / square, positions = new Float32Array(3 * (W + 1) * (H + 1)), indices = new Uint32Array(6 * W * H), at = (i: number, j: number): number => j * (W + 1) + i;
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) positions.set([i * square, j * square, high(i * square, j * square)], 3 * at(i, j));
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k += 6) indices.set([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)], k);
  const skin = seamSkin({ positions, indices }, SEAM), own = paint && Uint8Array.from(skin.source, (_, t) => {
    const q = [0, 1, 2].map((c) => 3 * skin.indices[3 * t + c]!), mid = (k: number): number => q.reduce((s, o) => s + skin.positions[o + k]!, 0) / 3;
    return paint(mid(0), mid(1));
  });
  return { skin, marks: edgeMarks(skin, own, differ) };
}
type Sheet = ReturnType<typeof sheet>;
const snap = ({ skin, marks }: Sheet, dots: Vec3[], closed: boolean) => snapLine(skin, marks, dots, closed, S, (i) => seamThrough(skin, [dots[i]!, dots[(i + 1) % dots.length]!], false, SEAM).points);
const flat = (): number => 0;
/** A fold 1 mm to each side of `y` and as deep. */
const fold = (y: number, at: number, deep = 1): number => -deep * Math.max(0, 1 - Math.abs(y - at));

describe('Snap to edges: a line drawn roughly goes to the edge beside it', () => {
  it('goes into a groove, all along it', () => {
    const { points } = snap(sheet((_, y) => fold(y, 20)), [[10, 21.5, 0], [30, 18.6, 0], [50, 21.2, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.5);
  });

  it('finds the same straight way when it looks towards the second dot first', () => {
    const { skin } = sheet((x, y) => 0.8 * Math.sin(x / 4) + fold(y, 20) + 0.03 * Math.sin(37 * x + 91 * y));
    for (const [a, b] of [[[5, 8], [50, 31]], [[10, 20], [40, 21]], [[30, 5], [31, 35]], [[8, 30], [9, 31]]] as [number, number][][]) {
      const dots = [a!, b!].map(([x, y]): Vec3 => [x, y, 0]);
      expect(seamThrough(skin, dots, false, { ...SEAM, towards: true }).points).toEqual(seamThrough(skin, dots, false, SEAM).points);
    }
  });
  it('goes into a groove also between large triangles, as the model may have them (review of PR 306)', () => {
    // A groove 4 mm wide and 2 deep; in squares of 5 mm it is as wide as they are.
    for (const square of [0.8, 1, 2, 5]) {
      const wide = Math.max(2, square), { points, onEdge } = snap(sheet((_, y) => -2 * Math.max(0, 1 - Math.abs(y - 20) / wide), null, undefined, square), [[10, 21.4, 0], [30, 18.6, 0], [50, 21.4, 0]], false);
      expect(onEdge, `squares of ${square}`).toBeGreaterThan(0.9);
      for (const [, y] of points) expect(Math.abs(y - 20), `squares of ${square}`).toBeLessThan(0.5);
    }
  });
  it('is not drawn to where a rough model of large triangles is only a little uneven', () => {
    for (const square of [1, 2]) expect(snap(sheet((x, y) => 0.06 * square * Math.sin(37 * x + 91 * y), null, undefined, square), [[10, 10, 0], [30, 10, 0], [50, 10, 0]], false).onEdge, `squares of ${square}`).toBe(0);
  });

  it('takes the near groove, not the deeper one further off, and keeps to it', () => {
    // As beside a stripe of a sleeve: before, each dot went to the deepest groove within 3 mm by itself.
    const { points } = snap(sheet((_, y) => fold(y, 20, 0.7) + fold(y, 23.5, 1.4)), [[10, 20.8, 0], [30, 21.2, 0], [50, 20.6, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.6);
  });

  it('stays in the groove both dots lie in, with a deeper one beside it (Codex, curves 2)', () => {
    for (const [mine, other, aside] of [[0.12, 0.6, 3], [0.12, 0.6, 2.4], [0.2, 1, 3.5], [0.12, 0.6, -3]] as const) {
      const on = sheet((_, y) => fold(y, 20, mine) + fold(y, 20 + aside, other)), dots: Vec3[] = [[5, 20, -mine], [45, 20, -mine], [56, 20, -mine]], way = (i: number): readonly Vec3[] => seamThrough(on.skin, [dots[i]!, dots[i + 1]!], false, SEAM).points, led = (i: number): readonly Vec3[] => edgeLeg(on.skin, on.marks, way(i), S);
      for (const [, y] of [...led(0), ...snapLine(on.skin, on.marks, dots, false, S, led).points]) expect(Math.abs(y - 20), `${mine} beside ${other}, ${aside} mm`).toBeLessThan(0.3);
    }
    // Put down beside the deeper one it still goes there: only a dot that lies in a groove says which.
    const on = sheet((_, y) => fold(y, 20, 0.12) + fold(y, 23, 0.6)), { points } = snap(on, [[5, 22.4, 0], [30, 22.6, 0], [55, 22.4, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 23)).toBeLessThan(0.5);
  });
  it('finds the same edges and lines on a dense model whatever order its points are in', () => {
    // Points 0.15 mm apart, and a groove no wider than two of them to each side.
    const W = 200, H = 160, high = (x: number, y: number): number => -0.12 * Math.max(0, 1 - Math.abs(y - 12 - Math.sin(x / 2)) / 0.3), count = (W + 1) * (H + 1);
    const [one, other] = [false, true].map((turned) => {
      const positions = new Float32Array(3 * count), indices: number[] = [], at = (i: number, j: number): number => (turned ? count - 1 - (j * (W + 1) + i) : j * (W + 1) + i);
      for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) positions.set([i * 0.15, j * 0.15, high(i * 0.15, j * 0.15)], 3 * at(i, j));
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
      const skin = seamSkin({ positions, indices: Uint32Array.from(indices) }, SEAM), marks = edgeMarks(skin, null);
      for (const _ of edgesAhead(skin, marks, S));
      // Every point is asked for, as a line does where it comes by.
      for (let v = 0; v < count; v++) liesOnEdge(skin, marks, Array.from(skin.positions.subarray(3 * v, 3 * v + 3)) as unknown as Vec3, S);
      const key = (v: number): string => [0, 1].map((k) => Math.round(skin.positions[3 * v + k]! / 0.15)).join();
      const dots: Vec3[] = [[3, 12 + Math.sin(1.5), 0], [27, 12 + Math.sin(13.5), 0]].map(([x, y]) => [x!, y!, high(x!, y!)]);
      return { edges: new Map(Array.from(marks.known, (e, v) => [key(v), e] as const)), line: edgeLeg(skin, marks, seamThrough(skin, dots, false, SEAM).points, S) };
    }) as [{ edges: Map<string, number>; line: readonly Vec3[] }, { edges: Map<string, number>; line: readonly Vec3[] }];
    expect([...one.edges.values()].filter((e) => e > 0).length).toBeGreaterThan(200);
    // Right at the least that counts the last digit may decide.
    expect([...one.edges].filter(([k, e]) => Math.abs(e - other.edges.get(k)!) > 1e-3 && Math.max(e, other.edges.get(k)!) > S.leastEdge + 1e-3)).toEqual([]);
    for (const q of one.line) expect(Math.min(...other.line.map((o) => Math.hypot(o[0] - q[0], o[1] - q[1])))).toBeLessThan(0.31);
  });
  it('is the same line whether the edges of the part were found out beforehand or not', () => {
    const on = sheet((x, y) => fold(y, 20 + 3 * Math.sin(x / 7), 0.5) + fold(y, 27, 0.3), (x) => (x < 34 ? 0 : 1)), ready = sheet((x, y) => fold(y, 20 + 3 * Math.sin(x / 7), 0.5) + fold(y, 27, 0.3), (x) => (x < 34 ? 0 : 1));
    for (const _ of edgesAhead(ready.skin, ready.marks, S));
    for (const dots of [[[4, 21, 0], [56, 23, 0]], [[8, 27, 0], [50, 27, 0]], [[34, 6, 0], [20, 21, 0]]] as Vec3[][]) {
      const [a, b] = [on, ready].map(({ skin, marks }) => edgeLeg(skin, marks, seamThrough(skin, dots, false, SEAM).points, S));
      expect(a!.length).toBeGreaterThan(20);
      expect(a).toEqual(b);
    }
  });
  it('goes to the border of two colours where the skin is even', () => {
    const { points } = snap(sheet(flat, (_, y) => (y < 20 ? 0 : 1)), [[10, 21.8, 0], [30, 18.5, 0], [50, 21.5, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.5);
  });

  it('takes a strong border before a soft one that lies nearer', () => {
    const { points } = snap(sheet(flat, (_, y) => (y < 20 ? 0 : y < 22.5 ? 1 : 2), (a, b) => (Math.min(a, b) === 0 ? 1 : 0.35)), [[10, 21.8, 0], [30, 21.8, 0], [50, 21.8, 0]], false);
    for (const [, y] of points) expect(Math.abs(y - 20)).toBeLessThan(0.6);
  });

  it('stays where it was drawn when there is no edge near', () => {
    const { points, onEdge, at } = snap(sheet((_, y) => fold(y, 35)), [[10, 10, 0], [30, 10, 0], [50, 10, 0]], false);
    expect(onEdge).toBe(0);
    expect(at).toHaveLength(3);
    for (const [, y] of points) expect(Math.abs(y - 10)).toBeLessThan(0.1);
  });

  it('a rough loop round a patch of colour follows its border, a thin patch to its very ends', () => {
    for (const [w, h] of [[24, 16], [30, 4]] as const) {
      const inside = (x: number, y: number): boolean => Math.abs(x - 30) < w / 2 && Math.abs(y - 20) < h / 2, a = w / 2 + 1, b = h / 2 + 1;
      const { points, onEdge } = snap(sheet(flat, (x, y) => (inside(x, y) ? 1 : 0)), [[30 - a, 20 - b, 0], [30, 20 - b - 0.6, 0], [30 + a, 20 - b, 0], [30 + a, 20 + b, 0], [30, 20 + b - 0.4, 0], [30 - a, 20 + b, 0]], true);
      expect(onEdge, `${w} x ${h}`).toBeGreaterThan(0.9);
      expect(Math.max(...points.map((q) => q[0])) - Math.min(...points.map((q) => q[0])), `${w} x ${h}`).toBeGreaterThan(w - 1.5);
      for (const [x, y] of points) expect(Math.abs(Math.max(Math.abs(x - 30) - w / 2, Math.abs(y - 20) - h / 2)), `${w} x ${h}, at ${x.toFixed(1)}, ${y.toFixed(1)}`).toBeLessThan(1);
    }
  });

  /** Of the line, looked at every 0.1 mm, the share within `mm` of an edge, and how far the furthest of it lies from that. */
  const share = (points: readonly Vec3[], off: (x: number, y: number) => number, mm = 0.2): { within: number; worst: number } => {
    const all: number[] = [];
    for (let i = 1; i < points.length; i++) { const a = points[i - 1]!, b = points[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1)); for (let k = 0; k < n; k++) all.push(Math.abs(off(a[0] + (k / n) * (b[0] - a[0]), a[1] + (k / n) * (b[1] - a[1])))); }
    return { within: all.filter((v) => v <= mm).length / all.length, worst: Math.max(...all) };
  };
  it('lies on the edge itself, not on the corners of the triangles beside it: 95 % within 0.2 mm', () => {
    // Aslant over the squares, so that the border goes up and down along their sides; and a wave, for the bends.
    for (const [name, edge] of [['aslant', (x: number): number => 14 + 0.21 * x], ['a wave', (x: number): number => 20 + 2.5 * Math.sin(x / 5)]] as const) {
      const slope = (x: number): number => (edge(x + 0.01) - edge(x - 0.01)) / 0.02, off = (x: number, y: number): number => (y - edge(x)) / Math.hypot(1, slope(x)), dots = [6, 15, 24, 33, 42, 54].map((x, i): Vec3 => [x, edge(x) + [1.4, -1.2, 1, -1.5, 1.3, -1][i]!, 0]);
      for (const [kind, on] of [['border', sheet(flat, (x, y) => (y < edge(x) ? 0 : 1))], ['groove', sheet((x, y) => -1.2 * Math.max(0, 1 - Math.abs(off(x, y))))]] as const) {
        // Not where it comes in from the first dot and goes out to the last, which lie beside the edge.
        const line = snap(on, dots, false).points.filter(([x]) => x > 8 && x < 52), { within, worst } = share(line, off);
        expect(within, `${name}, ${kind}`).toBeGreaterThanOrEqual(0.95);
        expect(worst, `${name}, ${kind}`).toBeLessThan(0.5);
      }
    }
  });
  it('follows an edge round a bend the straight way between two dots would cut across', () => {
    // A tongue of colour 6 mm wide and 14 long: one dot at each side of its root.
    const off = (x: number, y: number): number => (y <= 14 ? (y - 10 < 3 - Math.abs(Math.abs(x - 30) - 3) && Math.abs(x - 30) > 3 ? y - 10 : Math.abs(x - 30) - 3) : Math.hypot(x - 30, y - 24 + 3 > 0 && y > 21 ? y - 21 : 0) - 3);
    const on = sheet(flat, (x, y) => (off(x, y) < 0 || y < 10 ? 1 : 0)), dots: Vec3[] = [[26, 10.8, 0], [34, 10.7, 0]], straight = seamThrough(on.skin, dots, false, SEAM).points;
    expect(Math.max(...edgeLeg(on.skin, on.marks, straight, S).map((q) => q[1]))).toBeLessThan(12);
    const top: Vec3[] = [[27.2, 14, 0], [32.9, 14, 0]], leg = edgeLeg(on.skin, on.marks, seamThrough(on.skin, top, false, SEAM).points, S);
    expect(Math.max(...leg.map((q) => q[1]))).toBeGreaterThan(top[0]![1] - 0.1);
    // Where no edge leads from one to the other the straight way stays, point for point.
    const bare = sheet(flat), way = seamThrough(bare.skin, top, false, SEAM).points;
    expect(edgeLeg(bare.skin, bare.marks, way, S)).toBe(way);
  });
  it('works out only what is new: with one more dot, and while the pointer moves', () => {
    const on = sheet((_, y) => fold(y, 20)), dots = Array.from({ length: 10 }, (_, i): Vec3 => [4 + 5 * i, 20 + (i % 2 ? 1.2 : -1.2), 0]);
    // Counted in places of the line whose edges were looked at, not in seconds: a slow computer counts the same.
    snap(on, dots.slice(0, 9), false);
    const nine = on.marks.ways.size, first = nine / 8;
    snap(on, dots, false);
    expect(on.marks.ways.size - nine).toBeLessThanOrEqual(2 * first);
    const ten = on.marks.ways.size;
    for (let k = 1; k <= 5; k++) snap(on, [...dots, [49 + k, 20.8, 0]], false);
    expect((on.marks.ways.size - ten) / 5).toBeLessThanOrEqual(2 * first);
    // What was kept does not change the line.
    const fresh = sheet((_, y) => fold(y, 20)), again = snap(fresh, dots, false).points, kept = snap(on, dots, false).points;
    expect(kept.length).toBe(again.length);
    kept.forEach((q, i) => expect(Math.hypot(...q.map((v, k) => v - again[i]![k]!))).toBeLessThan(0.05));
  });

  it('a closed line drawn again with what was kept of it is the same to the last digit, and only two stretches of it are new when one dot moves', () => {
    const { skin } = sheet((x, y) => Math.sin(x / 7) + Math.cos(y / 5)), dots: Vec3[] = [[10, 10, 0], [30, 8, 0], [48, 14, 0], [44, 30, 0], [24, 33, 0], [9, 26, 0]], known: KnownLegs = new Map();
    seamThrough(skin, dots, true, SEAM, known);
    expect(known.size).toBe(6);
    const moved = dots.map((q, i): Vec3 => (i === 2 ? [46, 17, 0] : q));
    expect(seamThrough(skin, moved, true, SEAM, known)).toEqual(seamThrough(skin, moved, true, SEAM));
    expect(known.size).toBe(8);
  });

  it('moves one dot to the edge right beside it, and no other', () => {
    const { skin, marks } = sheet((_, y) => fold(y, 20));
    expect(Math.abs(snapPlace(skin, marks, [30, 21, 0], S.dotMm, S)[1] - 20)).toBeLessThan(0.5);
    expect(snapPlace(skin, marks, [30, 10, 0], S.dotMm, S)).toEqual([30, 10, 0]);
  });
});

describe('While it is drawn: a dot stays where it was put down (Codex, curves 5)', () => {
  const drawnOn = ({ skin }: Sheet): WayBetween => (a, b) => seamThrough(skin, [a, b], false, SEAM).points, ledOn = (on: Sheet): WayBetween => (a, b) => edgeLeg(on.skin, on.marks, drawnOn(on)(a, b), S);
  /** The line through these dots as the app asks for it, with the places where they were shown before. */
  const open = (on: Sheet, dots: Vec3[], put: readonly (Vec3 | null)[] = []) => { const s = snapOpen(on.skin, on.marks, dots, S, ledOn(on), { put: (i) => put[i], drawn: drawnOn(on) }); return { ...s, places: s.at.map((k) => s.points[k]!) }; };
  const border = (): Sheet => sheet(flat, (_, y) => (y < 10 ? 0 : 1));

  it('also when the next one is put down away from the edge, and when that one is moved', () => {
    const on = border(), two = open(on, [[5, 12, 0], [35, 12, 0]]);
    for (const [, y] of two.points) expect(Math.abs(y - 10)).toBeLessThan(0.05);
    for (const third of [[35, 30, 0], [45, 10, 0], [20, 25, 0]] as Vec3[]) {
      const three = open(on, [[5, 12, 0], [35, 12, 0], third], two.places);
      expect(three.places.slice(0, 2)).toEqual(two.places);
      // The leg before it too, to the last bit.
      expect(three.points.slice(0, two.points.length)).toEqual(two.points);
      expect(open(border(), [[5, 12, 0], [35, 12, 0], third], two.places).points).toEqual(three.points);
    }
  });
  it('a leg changes only when one of its two dots does', () => {
    const wavy = (): Sheet => sheet((x, y) => fold(y, 20 + 2 * Math.sin(x / 6))), on = wavy(), dots: Vec3[] = [6, 15, 24, 33, 42, 54].map((x, i) => [x, 20 + 2 * Math.sin(x / 6) + (i % 2 ? 1 : -1), 0]), was = open(on, dots), leg = (l: typeof was, i: number): Vec3[] => l.points.slice(l.at[i], l.at[i + 1]! + 1);
    const now = open(on, dots.map((q, i): Vec3 => (i === 3 ? [35, 24, 0] : q)), was.places.map((q, i) => (i === 3 ? null : q)));
    for (const i of [0, 1, 4]) expect(leg(now, i)).toEqual(leg(was, i));
    expect(now.places.filter((_, i) => i !== 3)).toEqual(was.places.filter((_, i) => i !== 3));
    // One taken away: those on its other side stay.
    const less = open(on, dots.filter((_, i) => i !== 2), was.places.filter((_, i) => i !== 2));
    expect([leg(less, 0), leg(less, 2), leg(less, 3)]).toEqual([leg(was, 0), leg(was, 3), leg(was, 4)]);
  });
  it('and lies on the edge as near as the line drawn in one go', () => {
    for (const [name, edge] of [['aslant', (x: number): number => 14 + 0.21 * x], ['a wave', (x: number): number => 20 + 2.5 * Math.sin(x / 5)]] as const) {
      const slope = (x: number): number => (edge(x + 0.01) - edge(x - 0.01)) / 0.02, off = (x: number, y: number): number => (y - edge(x)) / Math.hypot(1, slope(x));
      for (const [kind, on] of [['border', sheet(flat, (x, y) => (y < edge(x) ? 0 : 1))], ['groove', sheet((x, y) => -1.2 * Math.max(0, 1 - Math.abs(off(x, y))))]] as const) {
        let put: Vec3[] = [], points: Vec3[] = [];
        // One dot after the other, each staying where it came to lie.
        for (let n = 1; n <= 6; n++) ({ places: put, points } = open(on, [6, 15, 24, 33, 42, 54].slice(0, n).map((x, i): Vec3 => [x, edge(x) + (i % 2 ? 1.2 : -1.2), 0]), put));
        const far = points.map(([x, y]) => Math.abs(off(x, y)));
        expect(far.filter((v) => v <= 0.2).length / far.length, `${name}, ${kind}`).toBeGreaterThanOrEqual(0.95);
        expect(Math.max(...far), `${name}, ${kind}`).toBeLessThan(0.5);
        for (const [i, q] of put.entries()) expect(Math.abs(off(q[0], q[1])), `${name}, ${kind}, dot ${i}`).toBeLessThan(0.3);
      }
    }
  });
  it('where there is no edge the dots are where they were put', () => {
    const dots: Vec3[] = [[10, 10, 0], [30, 14, 0], [50, 10, 0]];
    expect(open(sheet(flat), dots).places).toEqual(dots);
  });
});

describe('Where the line is not sure', () => {
  // As the app asks for it: led along an edge from dot to dot, and looked for from the ways as they were drawn.
  const asked = ({ skin, marks }: Sheet, dots: Vec3[], held?: (i: number) => boolean) => {
    const drawn = (i: number): Vec3[] => seamThrough(skin, [dots[i]!, dots[i + 1]!], false, SEAM).points;
    return snapLine(skin, marks, dots, false, S, (i) => edgeLeg(skin, marks, drawn(i), S), { others: drawn, ...(held && { held }) });
  };
  const middle = (points: readonly Vec3[]): number => points.reduce((s, q) => s + q[1], 0) / points.length;
  it('shows the second of two edges that are as good, and stays on it once it is chosen', () => {
    const on = sheet((_, y) => fold(y, 19) + fold(y, 21.5)), dots: Vec3[] = [[8, 20.1, 0], [25, 20.2, 0], [40, 20.1, 0], [52, 20.2, 0]], { points, others } = asked(on, dots);
    const first = Math.round(2 * middle(points)) / 2, second = first === 19 ? 21.5 : 19;
    expect([19, 21.5]).toContain(first);
    expect(others).toHaveLength(1);
    expect(middle(others[0]!.points)).toBeCloseTo(second, 0);
    expect(others[0]!.to - others[0]!.from).toBeGreaterThan(0.8 * points.length);
    // Dots on the second edge, held there: the line goes along it, though the first one is as near to where it was drawn.
    const taken = others[0]!.points.filter((_, i, all) => i % 12 === 0 || i === all.length - 1), now = asked(on, taken, () => true);
    for (const [, y] of now.points) expect(Math.abs(y - second)).toBeLessThan(0.4);
  });
  it('stays on the edge that was chosen beside a stronger one near to it, in the open line and in the closed one (review of PR 391)', () => {
    for (const [apartMm, share] of [[1.2, 0.85], [1.2, 0.9], [1.5, 0.82], [1.7, 0.85]] as const) {
      const on = sheet(flat, (_, y) => (y < 20 ? 0 : y < 20 + apartMm ? 1 : 2), (a, b) => (Math.min(a, b) === 0 ? 1 : share), 0.1), dots: Vec3[] = Array.from({ length: 9 }, (_, i) => [8 + 5.5 * i, 20 + apartMm, 0]);
      for (const [, y] of asked(on, dots, () => true).points) expect(Math.abs(y - 20 - apartMm)).toBeLessThan(0.3);
      const ring: Vec3[] = [...dots, [52, 32, 0], [30, 34, 0], [8, 32, 0]], leg = (i: number): readonly Vec3[] => edgeLeg(on.skin, on.marks, seamThrough(on.skin, [ring[i]!, ring[(i + 1) % ring.length]!], false, SEAM).points, S);
      const round = snapLine(on.skin, on.marks, ring, true, S, leg, { held: (i) => i < 8 }).points.filter(([x, y]) => x > 10 && x < 50 && y < 26);
      expect(round.length).toBeGreaterThan(20);
      for (const [, y] of round) expect(Math.abs(y - 20 - apartMm)).toBeLessThan(0.3);
    }
  });
  it('knows which side of a narrow shape a second edge belongs to (review of PR 391)', () => {
    let some = 0;
    for (const wide of [1.2, 1.6, 1.8, 2.2, 2.6]) {
      // A strip along x that ends at 45, and below it a second area 1 mm away.
      const on = sheet(flat, (x, y) => (x < 45 && y > 20 && y < 20 + wide ? 1 : y < 19 ? 2 : 0), undefined, 0.2);
      const below: Vec3[] = [[10, 19.9, 0], [20, 19.9, 0], [30, 19.9, 0], [42, 19.9, 0]], above = below.map(([x]): Vec3 => [x, 20 + wide + 0.1, 0]).reverse(), dots: Vec3[] = [...below, [45.3, 20 + wide / 2, 0], ...above];
      const { points, at, others } = asked(on, dots);
      for (const o of others.filter((e) => middle(e.points) < 19.6)) {
        some++;
        expect(o.from).toBeLessThanOrEqual(o.to);
        expect(o.to).toBeLessThanOrEqual(at[4]!);
      }
      // None of them is the line itself on its way back.
      for (const o of others) expect(Math.min(...points.map((q) => Math.hypot(q[0] - o.points[o.points.length >> 1]![0], q[1] - o.points[o.points.length >> 1]![1])))).toBeGreaterThan(0.4);
    }
    expect(some).toBeGreaterThan(0);
  });
  it('goes round the end of a narrow strip also where one of its borders runs through the middle of the triangles', () => {
    // 1.5 mm in squares of 0.2 mm: the upper border is a saw, and so longer than the way back along the lower one and across.
    for (const wide of [1.48, 1.5, 1.52]) {
      const on = sheet(flat, (x, y) => (x < 45 && y > 20 && y < 20 + wide ? 1 : 0), undefined, 0.2), xs = [10, 17, 24, 31, 38];
      const dots: Vec3[] = [...xs.map((x): Vec3 => [x, 19.9, 0]), [45.3, 20 + wide / 2, 0], ...xs.map((x): Vec3 => [x, 20.1 + wide, 0]).reverse()];
      const leg = (i: number): readonly Vec3[] => edgeLeg(on.skin, on.marks, seamThrough(on.skin, [dots[i]!, dots[(i + 1) % dots.length]!], false, SEAM).points, S);
      for (const closed of [false, true]) {
        const { points } = snapLine(on.skin, on.marks, dots, closed, S, leg);
        expect(Math.max(...points.map(([x]) => x)), `${wide} mm`).toBeGreaterThan(44.5);
        for (const [x, y] of points) if (x > 12 && x < 44) expect(Math.min(Math.abs(y - 20), Math.abs(y - 20 - wide)), `${wide} mm`).toBeLessThan(0.3);
      }
    }
  });
  it('shows it also where the two lie as far apart as a dot may lie from an edge', () => {
    const { others } = asked(sheet(flat, (_, y) => (y < 18.5 || y > 21.5 ? 0 : 1)), [[8, 20, 0], [30, 20.1, 0], [52, 19.9, 0]]);
    expect(others).toHaveLength(1);
  });
  it('shows none where one edge is clearly the better one, or there is only one', () => {
    const dots: Vec3[] = [[8, 20.6, 0], [30, 19.6, 0], [52, 20.4, 0]];
    expect(asked(sheet((_, y) => fold(y, 20)), dots).others).toEqual([]);
    expect(asked(sheet(flat, (_, y) => (y < 20 ? 0 : y < 22.5 ? 1 : 2), (a, b) => (Math.min(a, b) === 0 ? 1 : 0.35)), dots).others).toEqual([]);
    expect(asked(sheet(flat), dots).others).toEqual([]);
  });
  it('tells where a cut would come out ragged, and only there', () => {
    // A border that goes to and fro like a saw in the middle, and is even at both ends.
    const edge = (x: number): number => 20 + (x > 22 && x < 40 ? 1.4 * Math.abs(((x - 22) / 3) % 2 - 1) - 0.7 : 0), dots: Vec3[] = [[6, 20.8, 0], [18, 19.4, 0], [30, 20.5, 0], [42, 19.5, 0], [54, 20.6, 0]];
    const { points, ragged } = asked(sheet(flat, (x, y) => (y < edge(x) ? 0 : 1)), dots);
    expect(ragged).toHaveLength(1);
    expect(points[ragged[0]!.from]![0]).toBeGreaterThan(18);
    expect(points[ragged[0]!.to]![0]).toBeLessThan(44);
    expect(points[ragged[0]!.to]![0] - points[ragged[0]!.from]![0]).toBeGreaterThan(8);
    // A gentle wave is the shape of the edge.
    expect(asked(sheet(flat, (x, y) => (y < 20 + 1.5 * Math.sin(x / 5) ? 0 : 1)), dots).ragged).toEqual([]);
  });
});

/** A plate of 60 x 40 mm and `thick` mm, closed all round, in squares of 0.5 mm; `paint` by the middle of each triangle. Its front is at z = `thick`. */
function plate(thick: number, paint: (x: number, y: number, z: number) => number) {
  const pos: number[] = [], own: number[] = [], indices: number[] = [], known = new Map<string, number>(), at = (q: Vec3): number => {
    const key = q.map((v) => v.toFixed(3)).join();
    let i = known.get(key);
    if (i === undefined) { known.set(key, (i = pos.length / 3)); pos.push(...q); }
    return i;
  };
  const side = (o: Vec3, u: Vec3, v: Vec3): void => {
    const cells = (d: Vec3): number => Math.round(Math.hypot(...d) / 0.5), m = cells(u), n = cells(v), place = (i: number, j: number): number => at([0, 1, 2].map((k) => o[k]! + (u[k]! * i) / m + (v[k]! * j) / n) as Vec3);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) indices.push(place(i, j), place(i + 1, j), place(i + 1, j + 1), place(i, j), place(i + 1, j + 1), place(i, j + 1));
  };
  side([0, 0, thick], [60, 0, 0], [0, 40, 0]);
  side([0, 0, 0], [0, 40, 0], [60, 0, 0]);
  side([0, 0, 0], [60, 0, 0], [0, 0, thick]);
  side([0, 40, 0], [0, 0, thick], [60, 0, 0]);
  side([0, 0, 0], [0, 0, thick], [0, 40, 0]);
  side([60, 0, 0], [0, 40, 0], [0, 0, thick]);
  const skin = seamSkin({ positions: Float32Array.from(pos), indices: Uint32Array.from(indices) }, SEAM), p = skin.positions;
  for (let t = 0; t < skin.indices.length / 3; t++) { const q = [0, 1, 2].map((c) => 3 * skin.indices[3 * t + c]!), mid = (k: number): number => q.reduce((s, o) => s + p[o + k]!, 0) / 3; own.push(paint(mid(0), mid(1), mid(2))); }
  return { skin, marks: edgeMarks(skin, Uint8Array.from(own)) };
}

describe('A closed line never lies on itself or crosses itself', () => {
  /** A loop 2 x `half` mm wide round y = 20 + `shift`, drawn by a hand that is not quite steady. */
  const loop = (half: number, step: number, shift: number): Vec3[] => {
    const xs: number[] = [];
    for (let x = 10; x <= 50; x += step) xs.push(x);
    return [...xs.map((x, i): Vec3 => [x, 20 + shift - half + (i % 2) * 0.4, 0]), [xs.at(-1)! + 2, 20 + shift, 0], ...xs.map((x, i): Vec3 => [x, 20 + shift + half - (i % 2) * 0.4, 0]).reverse(), [8, 20 + shift, 0]];
  };
  it('one crossing takes the snap only from the legs that cross (Codex, curves 1)', () => {
    const on = sheet(flat, (_, y) => (y < 10 ? 0 : 1)), dots: Vec3[] = [[5, 12, 0], [35, 12, 0], [5, 30, 0], [35, 30, 0]], way = (i: number): readonly Vec3[] => seamThrough(on.skin, [dots[i]!, dots[(i + 1) % 4]!], false, SEAM).points;
    const { points, at, onEdge } = snapLine(on.skin, on.marks, dots, true, S, (i) => edgeLeg(on.skin, on.marks, way(i), S), { drawn: way });
    expect(onEdge).toBeGreaterThan(0.15);
    const first = points.slice(at[0], at[1]).filter(([x]) => x > 8 && x < 32);
    expect(first.length).toBeGreaterThan(20);
    for (const [, y] of first) expect(Math.abs(y - 10)).toBeLessThan(0.3);
    // The two that cross are as they were drawn.
    for (const [x, y] of points.slice(at[1]! + 4, at[2])) expect(Math.abs((x - 35) * 18 + (y - 12) * 30) / Math.hypot(18, 30)).toBeLessThan(0.3);
  });
  it('tells a crossing and a stretch that runs back along itself from a narrow loop', () => {
    const row = (...at: [number, number][]): Vec3[] => at.flatMap(([x, y], i) => { const [a, b] = at[(i + 1) % at.length]!, n = Math.ceil(Math.hypot(a - x, b - y) / 0.5); return Array.from({ length: n }, (_, k): Vec3 => [x + ((a - x) * k) / n, y + ((b - y) * k) / n, 0]); });
    expect(meetsItself(row([0, 0], [20, 0], [20, 0.6], [0, 0.6]))).toEqual([]);
    expect(meetsItself(row([0, 0], [20, 10], [20, 0], [0, 10]))).not.toEqual([]);
    expect(meetsItself(row([0, 0], [20, 0], [20, 5], [10, 0.02], [0, 5]))).not.toEqual([]);
  });
  it('where both sides of it lie near the same edge: the nearer side takes it, the other stays as drawn (review of PR 388)', () => {
    const shapes = { fold: sheet((_, y) => fold(y, 20)), halfFold: sheet((x, y) => (x < 30 ? fold(y, 20) : 0)), border: sheet(flat, (_, y) => (y < 20 ? 0 : 1)), wavy: sheet((x, y) => fold(y, 20 + Math.sin(x / 3))) };
    for (const [name, on] of Object.entries(shapes)) for (const half of [1, 1.8, 2.6]) for (const [step, shift] of [[6, 0], [11, 0.7], [11, 1.5]] as const) {
      const dots = loop(half, step, shift), way = (i: number): readonly Vec3[] => seamThrough(on.skin, [dots[i]!, dots[(i + 1) % dots.length]!], false, SEAM).points;
      for (const led of [false, true]) {
        const { points, at } = snapLine(on.skin, on.marks, dots, true, S, (i) => (led ? edgeLeg(on.skin, on.marks, way(i), S) : way(i)), { drawn: way });
        expect(meetsItself(points), `${name}, ${half}, ${step}, ${shift}, ${led}`).toEqual([]);
        for (const k of at) expect(points[k]).toBeDefined();
      }
    }
    // The lower side was drawn 1.1 mm from the fold, the upper one 2.5 mm.
    const { points } = snap(shapes.fold, loop(1.8, 11, 0.7), true), side = (up: boolean): number[] => points.filter(([x, y]) => x > 14 && x < 40 && y > 20.8 === up).map(([, y]) => y);
    expect(side(true).length).toBeGreaterThan(20);
    expect(Math.min(...side(true))).toBeGreaterThan(21.5);
    for (const y of side(false)) expect(Math.abs(y - 20)).toBeLessThan(0.6);
  });
});

describe('A thin part, such as an ear', () => {
  it('leaves a line in front there, though its back has a clear edge (review of PR 388)', () => {
    for (const thick of [1, 1.5, 2]) for (const edge of [0.5, 1, 2]) for (const off of [1, 1.6, 2.5]) {
      const on = plate(thick, (_, y, z) => (z < 0.01 && y < edge ? 1 : 0)), dots: Vec3[] = [[8, off, thick], [22, off, thick], [38, off, thick], [52, off, thick]];
      const led = snapLine(on.skin, on.marks, dots, false, S, (i) => edgeLeg(on.skin, on.marks, seamThrough(on.skin, [dots[i]!, dots[i + 1]!], false, SEAM).points, S)).points;
      for (const points of [snap(on, dots, false).points, led]) expect(Math.min(...points.map((q) => q[2])), `${thick} thick, edge at ${edge}, line at ${off}`).toBeGreaterThan(thick - 0.01);
    }
  });
  it('still goes to the edge on the back where it is drawn there, and round the rim from one to the other', () => {
    const on = plate(2, (_, y, z) => (z < 1 && y < 5 ? 1 : 0));
    for (const [, y, z] of snap(on, [[8, 6, 0], [30, 4.2, 0], [52, 5.8, 0]], false).points) expect([Math.abs(y - 5) < 0.6, z]).toEqual([true, expect.closeTo(0, 1)]);
    const over = plate(2, (x) => (x < 30 ? 1 : 0)), ring: Vec3[] = [[30.8, 10, 2], [29.4, 1, 2], [30.5, 0, 1], [29.5, 1, 0], [30.6, 10, 0]];
    for (const [x] of snap(over, ring, false).points) expect(Math.abs(x - 30)).toBeLessThan(0.6);
  });
});

describe('Slips of the hand', () => {
  const ring = (n: number, r = 10): Vec3[] => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), 0]);
  it('leaves a good loop as it is, dot for dot', () => {
    for (const n of [3, 4, 8, 20]) expect(withoutSlips(ring(n), S.sameMm)).toEqual(ring(n));
    // A thin leaf turns back at both its ends.
    const leaf: Vec3[] = [[0, 0, 0], [5, 1, 0], [10, 1.4, 0], [15, 1, 0], [20, 0, 0], [15, -1, 0], [10, -1.4, 0], [5, -1, 0]];
    expect(withoutSlips(leaf, S.sameMm)).toEqual(leaf);
  });
  it('takes out a dot far out and back again, and one of two at one place', () => {
    const good = ring(10), out = [...good.slice(0, 4), [1, 1, 0] as Vec3, ...good.slice(4)];
    out.splice(4, 1, [-0.5, -0.8, 0]);
    const near = [...ring(12, 10).slice(0, 5), ring(12, 10)[4]!, ...ring(12, 10).slice(5)];
    expect(withoutSlips(near, S.sameMm)).toEqual(ring(12));
    const spike: Vec3[] = [[0, 0, 0], [10, 0, 0], [10.2, 30, 0], [10.4, 0, 0], [20, 0, 0], [20, 10, 0], [0, 10, 0]];
    expect(withoutSlips(spike, S.sameMm)).toEqual(spike.filter((_, i) => i !== 2));
  });
  it('leaves a loop round something thin, where the front and the back of it lie near each other', () => {
    // Up the front and down the back of a plate of 1.5 mm, a little to and fro.
    const front: Vec3[] = [[10, 2, 1.5], [12, 10, 1.5], [9, 18, 1.5], [11, 26, 1.5], [10, 30, 0.75]], back: Vec3[] = [[9, 26, 0], [12, 18, 0], [9, 10, 0], [11, 2, 0], [10, 0, 0.75]], loop = [...front, ...back];
    expect(withoutSlips(loop, S.sameMm, (q) => [0, 0, q[2] > 0.75 ? 1 : -1])).toEqual(loop);
  });
  it('tells which way the skin faces', () => {
    const { skin } = sheet(flat), [x, y, z] = facing(skin)([30, 20, 0]);
    expect([x, y, Math.sign(z)]).toEqual([0, 0, 1]);
  });
  it('a line that crosses itself once keeps to the edge everywhere else', () => {
    const on = sheet(flat, (x, y) => (Math.abs(x - 30) < 12 && Math.abs(y - 20) < 8 ? 1 : 0));
    const off = ([x, y]: Vec3): number => { const dx = Math.abs(x - 30) - 12, dy = Math.abs(y - 20) - 8; return dx > 0 || dy > 0 ? Math.hypot(Math.max(0, dx), Math.max(0, dy)) : Math.min(-dx, -dy); };
    // Round a patch of another colour, and near its first side a loop of 6 mm that no one meant.
    const dots = ([[17, 11], [24, 13.2], [30, 11], [36, 8], [36, 2], [31, 2], [31, 12.4], [36, 13], [43, 11], [41.2, 20], [43, 29], [36, 27.2], [30, 29], [24, 27], [17, 29], [18.8, 20]] as const).map(([x, y]): Vec3 => [x, y, 0]);
    expect(Math.max(...snap(on, dots, true).points.filter(([, y]) => y > 20).map(off))).toBeLessThan(0.5);
  });
  it('takes out a small loop in the line, not half of a figure of eight', () => {
    const knot: Vec3[] = [[0, 0, 0], [12, 0, 0], [14, 2, 0], [12, 3, 0], [11, -2, 0], [30, 0, 0], [30, 30, 0], [0, 30, 0]], left = withoutSlips(knot, S.sameMm);
    expect(left.length).toBeLessThan(knot.length);
    for (const q of [knot[0]!, knot[5]!, knot[6]!, knot[7]!]) expect(left).toContainEqual(q);
    const eight: Vec3[] = [[0, 0, 0], [10, 10, 0], [20, 10, 0], [20, 0, 0], [10, 0, 0], [0, 10, 0]];
    expect(withoutSlips(eight, S.sameMm)).toEqual(eight);
  });
});

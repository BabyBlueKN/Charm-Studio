/** Lines drawn by hand (W-63, the pencil). */
import { featureDefaults } from '@charm-studio/defaults';
import { validateSketchData } from '@charm-studio/document';
import { describe, expect, it } from 'vitest';
import { addEntity, addPoint, addStroke, closesItself, emptySketch, smoothStroke, sketchProfile, solveDrawing, type PencilOptions, type Piece, type SketchData } from '../src';

type P = [number, number];
const O: PencilOptions = { smoothMm: 1.5, smoothShare: 0.05, fitMm: 0.3, cornerDeg: 50, cornerMm: 3, closeMm: 3, closeShare: 0.1 };
/** A hand that trembles by up to `by`, the same every time. */
const shaky = (p: P[], by = 0.35): P[] => { let k = 7; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * by; return p.map(([x, y]) => [x + r(), y + r()]); };
const ring = (r: number, from = 0, to = 360, n = 160): P[] => Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
const walk = (...c: P[]): P[] => c.slice(1).flatMap((b, i) => Array.from({ length: 40 }, (_, k): P => [c[i]![0] + ((b[0] - c[i]![0]) * k) / 40, c[i]![1] + ((b[1] - c[i]![1]) * k) / 40])).concat([c.at(-1)!]);

/** The direction of a piece where it begins or ends. */
const way = (p: Piece, end: boolean): P => {
  if (p.kind === 'line') { const d = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]); return [(p.to[0] - p.from[0]) / d, (p.to[1] - p.from[1]) / d]; }
  const q = end ? p.to : p.from, r = Math.hypot(q[0] - p.centre[0], q[1] - p.centre[1]), k = p.ccw ? 1 : -1;
  return [(-k * (q[1] - p.centre[1])) / r, (k * (q[0] - p.centre[0])) / r];
};
/** The kinks of a line, degrees, largest first. */
const kinks = (pieces: Piece[], closed: boolean) => pieces.flatMap((p, i) => {
  const next = pieces[i + 1] ?? (closed ? pieces[0]! : null);
  if (!next) return [];
  const a = way(p, true), b = way(next, false);
  return [(Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) * 180) / Math.PI];
}).sort((a, b) => b - a);
const whole = (s: SketchData) => {
  const r = solveDrawing(s);
  expect(r.status).toBe('ok');
  const p = sketchProfile(r.sketch);
  expect([p.regions.length, p.chains.length, p.issues]).toEqual([1, 0, []]);
  return p.regions[0]!.outer;
};

describe('a line drawn by hand', () => {
  it('a shaky circle that does not quite meet comes out round, closed and without a kink', () => {
    const s = smoothStroke(shaky(ring(25, 5, 356)), O)!;
    expect(s.closed).toBe(true);
    expect(s.pieces.length).toBeLessThanOrEqual(24);
    expect(kinks(s.pieces, true)[0]).toBeLessThan(0.5);
    const outer = whole((addStroke(emptySketch(), shaky(ring(25, 5, 356)), O) as { sketch: SketchData }).sketch);
    for (const [x, y] of outer.polygon) expect(Math.abs(Math.hypot(x, y) - 25)).toBeLessThan(0.7);
  });

  it.each([[0, 385], [0, 372], [0, 335]])('from %d to %d degrees: what is drawn past the start goes, a gap is closed', (a, b) => {
    const r = addStroke(emptySketch(), shaky(ring(25, a, b), 0.2), O) as { sketch: SketchData; closed: boolean };
    expect(r.closed).toBe(true);
    expect(Math.abs(whole(r.sketch).area)).toBeGreaterThan(0.97 * Math.PI * 625);
  });

  it('slow trembling is not copied as many small curves, and a small circle keeps its size (the sizes of the drawing window)', () => {
    const { smoothPx, fitPx, cornerPx, closePx, ...own } = featureDefaults.pencil;
    for (const px of [10, 12, 13, 14]) {
      const o: PencilOptions = { ...own, smoothMm: smoothPx / px, fitMm: fitPx / px, cornerMm: cornerPx / px, closeMm: closePx / px };
      const face = Array.from({ length: 90 }, (_, i): P => { const a = ((95 + (345 * i) / 89) * Math.PI) / 180, r = 13 + 0.25 * Math.sin(i * 2.7) + 0.2 * Math.sin(i * 1.3); return [r * Math.cos(a), r * Math.sin(a)]; });
      const s = smoothStroke(face, o)!;
      expect(s.closed).toBe(true);
      expect(s.pieces.length).toBeLessThan(20);
      expect(kinks(s.pieces, true)[0]).toBeLessThan(0.5);
      const small = whole((addStroke(emptySketch(), ring(3), o) as { sketch: SketchData }).sketch);
      expect(Math.abs(small.area) / (Math.PI * 9)).toBeGreaterThan(0.84);
    }
  });

  it('trembling makes no corners, a small eye is round, and small corners stay (the sizes of the drawing window, 1 mm a pixel)', () => {
    const { smoothPx, fitPx, cornerPx, closePx, ...own } = featureDefaults.pencil;
    const o: PencilOptions = { ...own, smoothMm: smoothPx, fitMm: fitPx, cornerMm: cornerPx, closeMm: closePx };
    const corners = (p: P[]) => { const s = smoothStroke(p, o)!; expect(s.closed).toBe(true); return kinks(s.pieces, true).filter((d) => d > 5).length; };
    const sides = (...c: P[]): P[] => c.flatMap((a, i) => { const b = c[(i + 1) % c.length]!; return Array.from({ length: 8 }, (_, k): P => [a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8]); });
    const heart = Array.from({ length: 130 }, (_, i): P => { const t = (2 * Math.PI * i) / 130; return [160 * Math.sin(t) ** 3, 10 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; });
    const wave = (p: P[], by: number): P[] => p.map(([x, y], i) => [x + by * (0.6 * Math.sin(i * 2.3) + 0.4 * Math.sin(i * 1.1)), y + by * (0.6 * Math.sin(i * 2.3 + 1) + 0.4 * Math.sin(i * 1.1 + 2))]);
    for (const by of [0, 2, 4]) expect([by, corners(wave(heart, by)), corners(wave(ring(150, 0, 357, 118), by))]).toEqual([by, 2, 0]);
    expect(corners(wave(ring(150, 0, 357, 118), 6))).toBe(0);
    for (const r of [12, 20, 30, 40]) expect([r, corners(ring(r, 0, 350, 24))]).toEqual([r, 0]);
    expect([corners(sides([0, 0], [40, 0], [40, 40], [0, 40])), corners(sides([0, 0], [30, 0], [30, 30], [0, 30])), corners(sides([0, 0], [30, 0], [15, -26]))]).toEqual([4, 4, 3]);
  });

  it('every line can be kept: a nearly straight stretch is a line, not a curve with its middle kilometres away', () => {
    const { smoothPx, fitPx, cornerPx, closePx, ...own } = featureDefaults.pencil, px = 13;
    const real: PencilOptions = { ...own, smoothMm: smoothPx / px, fitMm: fitPx / px, cornerMm: cornerPx / px, closeMm: closePx / px };
    let k = 11;
    const any = () => (k = (k * 16807) % 2147483647) / 2147483647;
    const bad: string[] = [];
    let most = 0, sharp = 0;
    for (let i = 0; i < 1500; i++) {
      const w = 5 + 40 * any(), r = 4 + 10 * any(), x = 100 * any() - 50, turn = 2 * Math.PI * any(), by = i % 3 === 0 ? 0 : 0.25 * any();
      const arc = (cx: number, from: number, to: number): P[] => Array.from({ length: 30 }, (_, j) => { const a = ((from + ((to - from) * j) / 29) * Math.PI) / 180; return [cx + r * Math.cos(a), r * Math.sin(a)]; });
      // Domes with a flat bottom; and two straight sides with round ends.
      const dome = i % 2 === 0, p = dome ? [...walk([-r, 0], [r, 0]), ...arc(0, 0, 178)] : [...walk([-w, -r], [w, -r]), ...arc(w, -90, 90), ...walk([w, r], [-w, r]), ...arc(-w, 90, 268)];
      let q = i * 7 + 1;
      const at = p.map(([a, b]): P => { q = (q * 16807) % 2147483647; const e = (q / 2147483647 - 0.5) * 2 * by; return [x + a * Math.cos(turn) - (b + e) * Math.sin(turn), a * Math.sin(turn) + (b + e) * Math.cos(turn)]; });
      const o = i % 4 < 2 ? real : O, s = addStroke(emptySketch(), at, o) as { sketch: SketchData };
      const wrong = validateSketchData(s.sketch);
      if (wrong) bad.push(`${i}: ${wrong}`);
      most = Math.max(most, ...s.sketch.points.map((c) => Math.hypot(c.x, c.y)));
      const line = smoothStroke(at, o)!;
      if (!dome) sharp = Math.max(sharp, kinks(line.pieces, line.closed)[0]!);
    }
    expect(bad).toEqual([]);
    expect(most).toBeLessThan(40000);
    expect(sharp).toBeLessThan(1);
  });

  it('takes off no more than the closing distance: the stem of a 6 stays', () => {
    const six = [...walk([12, 30], [12, 0]), ...ring(12, 0, -350)], r = addStroke(emptySketch(), shaky(six, 0.2), O) as { sketch: SketchData; closed: boolean };
    expect([r.closed, closesItself(six, O)]).toEqual([false, false]);
    expect(Math.max(...r.sketch.points.map((p) => p.y))).toBeGreaterThan(29);
  });

  it('a square keeps its four corners and gets four straight sides', () => {
    const s = smoothStroke(shaky(walk([0, 0], [40, 1], [39, 40], [0, 40], [0.5, 1])), O)!;
    expect([s.closed, s.pieces.map((p) => p.kind)]).toEqual([true, ['line', 'line', 'line', 'line']]);
    for (const c of [[0, 0.5], [40, 1], [39, 40], [0, 40]] as P[]) expect(Math.min(...s.pieces.map((p) => Math.hypot(p.from[0] - c[0], p.from[1] - c[1])))).toBeLessThan(1);
  });

  it('a heart keeps its two points and is smooth everywhere else', () => {
    const heart = Array.from({ length: 200 }, (_, i): P => { const t = (i / 200) * 2 * Math.PI; return [1.6 * 16 * Math.sin(t) ** 3, 1.6 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; });
    const s = smoothStroke(shaky(heart, 0.25), O)!, k = kinks(s.pieces, true);
    expect(s.closed).toBe(true);
    expect(k.filter((d) => d > 1)).toHaveLength(2);
    whole((addStroke(emptySketch(), shaky(heart, 0.25), O) as { sketch: SketchData }).sketch);
  });

  it('a smile and a wave stay open, a scribble there and back too', () => {
    const smile = smoothStroke(shaky(ring(12, 200, 340)), O)!;
    expect([smile.closed, smile.pieces.length < 8]).toEqual([false, true]);
    expect(kinks(smile.pieces, false)[0]).toBeLessThan(0.5);
    const back = walk([0, 0], [30, 0], [0, 0.4]);
    expect([smoothStroke(back, O)!.closed, closesItself(back, O), closesItself(ring(25, 0, 355), O), closesItself(ring(25, 0, 200), O)]).toEqual([false, false, true, false]);
  });

  it('says before the hand is lifted whether the line closes, also when it went past the start', () => {
    for (const by of [200, 300, 335, 355, 372, 385]) expect([by, closesItself(shaky(ring(25, 0, by), 0.2), O)]).toEqual([by, smoothStroke(shaky(ring(25, 0, by), 0.2), O)!.closed]);
  });

  it('a dot is no line, and broken places are left out', () => {
    expect(smoothStroke([[0, 0], [0.2, 0.1], [0.3, 0]], O)).toBeNull();
    expect(addStroke(emptySketch(), [[1, 1]], O)).toBeNull();
    expect(smoothStroke([...walk([0, 0], [10, 0]), [NaN, 0]] as P[], O)!.pieces).toHaveLength(1);
  });

  it('goes on from the loose end of another line, and closes the shape with it', () => {
    const a = addPoint(emptySketch(), -20, 0), b = addPoint(a.sketch, 20, 0), l = addEntity(b.sketch, { kind: 'line', a: a.id, b: b.id });
    const r = addStroke(l.sketch, shaky(ring(21, 3, 176)), O) as { sketch: SketchData };
    expect(r.sketch.points.filter((p) => p.x === 20 || p.x === -20)).toHaveLength(2);
    whole(r.sketch);
    // Only one end near: it goes on from there and stays open.
    const on = addStroke(l.sketch, walk([21, 1], [40, 20]), O) as { sketch: SketchData; closed: boolean };
    expect([on.closed, sketchProfile(on.sketch).chains.length]).toEqual([false, 1]);
  });

  it('a drawing that is full says so and stays as it is', () => {
    let s = emptySketch();
    s = { ...s, points: Array.from({ length: 599 }, (_, i) => ({ id: `p${i}`, x: 900 + i, y: 900 })) };
    expect(addStroke(s, ring(25), O)).toBe('full');
  });

  it('a long line with many bends is worked out and solved within two seconds', () => {
    const wave = Array.from({ length: 1500 }, (_, i): P => { const t = (i / 1500) * 2 * Math.PI, r = 40 + 5 * Math.sin(9 * t); return [r * Math.cos(t), r * Math.sin(t)]; });
    const from = performance.now(), r = addStroke(emptySketch(), shaky(wave), O) as { sketch: SketchData; ids: string[] };
    whole(r.sketch);
    expect(performance.now() - from).toBeLessThan(2000);
    expect(r.ids.length).toBeLessThan(90);
  });
});

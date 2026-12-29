import { describe, expect, it } from 'vitest';
import { paintPieces } from '@charm-studio/io';
import { asksSupport, hangs, onlyPainted, SupportPaint } from './supportPaint';

/** A table: a top of 40 x 40 x 4 mm on a leg, seen from below. Faces of the top: 0 and 1 look down. */
const box = ([x, y, z]: number[], [w, d, h]: number[], from = 0) => ({
  positions: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [x! + (i & 1 ? w! : 0), y! + (i & 2 ? d! : 0), z! + (i & 4 ? h! : 0)]),
  indices: [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat().map((i) => i + from),
});
const top = box([-20, -20, 20], [40, 40, 4]), leg = box([-3, -3, 0], [6, 6, 20], 8), table = { positions: [...top.positions, ...leg.positions], indices: [...top.indices, ...leg.indices] };
const UP: [number, number, number] = [0, 0, 1];
const area = (p: SupportPaint, state: number): number => [...p.marks].reduce((n, [t, m]) => { const size = t < 2 ? 800 : 0; return n + paintPieces(m, 2)!.filter((q) => q.state === state).reduce((s, { corners: [a, b, c] }) => s + size * Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), 0); }, 0);

describe('support painted on a part', () => {
  it('knows what hangs: not what stands on the plate', () => {
    expect([...hangs(table, 30)].flatMap((v, t) => (v ? [t] : []))).toEqual([0, 1]);
  });
  it('paints from below what the brush goes over, only on the side one sees', () => {
    const p = new SupportPaint(table, new Map());
    expect(p.stroke([12, 0, -50], [UP], 4, 'here')).toBe(true);
    expect(area(p, 1)).toBeCloseTo(Math.PI * 16, 0);
    expect([...p.marks.keys()].every((t) => t < 2)).toBe(true);
    expect(asksSupport(p.marks)).toBe(true);
    const s = p.shape();
    expect(s.positions.length).toBe(s.tint.length);
    for (let i = 2; i < s.positions.length; i += 3) expect(s.positions[i]).toBeCloseTo(20, 4);
    // Beside the part: nothing, and nothing to undo.
    expect(p.stroke([90, 0, -50], [UP], 4, 'here')).toBe(false);
    expect(p.steps).toBe(1);
  });
  it('rubs out, goes back, and clears', () => {
    const p = new SupportPaint(table, new Map());
    p.stroke([12, 0, -50], [UP], 4, 'none');
    p.stroke([12, 0, -50], [UP], 9, 'off');
    expect(p.marks.size).toBe(0);
    p.undo();
    expect(area(p, 2)).toBeGreaterThan(40);
    p.clear();
    expect(p.marks.size).toBe(0);
    p.undo();
    expect(area(p, 2)).toBeGreaterThan(40);
  });
  it('keeps support off all that shows, and leaves the hidden face to the slicer', () => {
    const p = new SupportPaint(table, new Map());
    p.onlyHidden(Uint8Array.from({ length: 24 }, (_, t) => (t === 0 ? 1 : 0)));
    expect([...p.marks]).toEqual([[1, '8']]);
    expect(asksSupport(p.marks)).toBe(false);
  });
  it('gives support only where it is painted, where the part gets none by itself', () => {
    const p = new SupportPaint(table, new Map());
    p.stroke([12, 0, -50], [UP], 4, 'here');
    const only = new SupportPaint(table, onlyPainted(p.marks, 24));
    expect(only.marks.size).toBe(24);
    expect(area(only, 1)).toBeCloseTo(area(p, 1), 6);
    expect(area(only, 2)).toBeCloseTo(1600 - area(p, 1), 6);
  });
  it('takes a whole face with one click, up to its edges, in one step', () => {
    // Each triangle with points of its own, as an STL has them.
    const loose = { positions: table.indices.flatMap((i) => table.positions.slice(3 * i, 3 * i + 3)), indices: table.indices.map((_, i) => i) };
    for (const mesh of [table, loose]) {
      const p = new SupportPaint(mesh, new Map());
      expect(p.area([12, 0, -50], UP, 'here')).toBe(true);
      expect([...p.marks].sort(([s], [t]) => s - t)).toEqual([[0, '4'], [1, '4']]);
      expect(p.area([12, 0, -50], UP, 'none')).toBe(true);
      expect([...p.marks.values()]).toEqual(['8', '8']);
      expect(p.area([12, 0, -50], UP, 'off')).toBe(true);
      expect(p.marks.size).toBe(0);
      p.undo();
      expect(p.marks.size).toBe(2);
      expect(p.area([90, 0, -50], UP, 'here')).toBe(false);
      expect(p.steps).toBe(2);
    }
    // Only one of its two triangles is hidden: the area ends there.
    const p = new SupportPaint(table, new Map()), hidden = Uint8Array.from({ length: 24 }, (_, t) => (t === 0 ? 1 : 0));
    p.area([12, -14, -50], UP, 'here', hidden);
    p.area([-12, 14, -50], UP, 'none', hidden);
    expect(new Set(p.marks.values())).toEqual(new Set(['4', '8']));
  });
  it('goes on over a round face, but not all the way round', () => {
    // A lying cylinder of 72 sides, 5 degrees each.
    const n = 72, round = { positions: Array.from({ length: n }, (_, i) => [0, 1].flatMap((k) => [40 * k, 10 * Math.cos((2 * Math.PI * i) / n), 10 * Math.sin((2 * Math.PI * i) / n)])).flat(), indices: Array.from({ length: n }, (_, i) => { const a = 2 * i, b = 2 * ((i + 1) % n); return [a, b, a + 1, b, b + 1, a + 1]; }).flat() };
    const p = new SupportPaint(round, new Map());
    // From below, wherever the sides look to.
    const flip = new SupportPaint({ ...round, indices: round.indices.map((_, i) => round.indices[i - (i % 3) + [0, 2, 1][i % 3]!]!) }, new Map());
    for (const q of [p, flip]) {
      expect(q.area([20, 0.4, -50], UP, 'here')).toBe(true);
      // 45 degrees to each side, of 360.
      expect(q.marks.size / (2 * n)).toBeGreaterThan(0.2);
      expect(q.marks.size / (2 * n)).toBeLessThan(0.3);
    }
  });
});

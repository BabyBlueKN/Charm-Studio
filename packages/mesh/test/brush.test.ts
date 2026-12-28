/** Brushes and the lines they stop at (folds.ts, brush.ts), on made-up surfaces whose right shape is known. */
import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { BRUSHES, COLOUR, FOLD, foldsOf, otherSide, netOf, Sculptor, volume, type BrushKind, type BrushStroke, type Dab, type TriMesh, type Vec3 } from '../src/index';
import { edges } from '../src/topology';
import { TriTree } from '../src/tree';
import { noise, slab } from './brushShapes';
import { sphere } from './shapes';

const sizes = splitterDefaults.brush.sizes, foldSizes = splitterDefaults.folds;
const tool = (m: TriMesh, colour: ArrayLike<number> | null = null) => { const net = netOf(m), folds = foldsOf(m, net, foldSizes, colour); return { folds, s: new Sculptor(m, net, folds, sizes) }; };
/** A place on the surface under x, y. */
const under = (m: TriMesh, x: number, y: number): Dab => { let best: Dab | null = null, d = Infinity; new TriTree(m.positions, m.indices).ray([x, y, 100], [0, 0, -1], (t, far) => { if (far < d) { d = far; best = [t, x, y, 100 - far]; } }); return best!; };
const rub = (m: TriMesh, points: [number, number][], kind: BrushKind, radiusMm: number, strength: number, more: Partial<BrushStroke> = {}): BrushStroke => ({ kind, radiusMm, strength, dabs: points.map(([x, y]) => under(m, x, y)), ...more });
const back = (x0: number, x1: number, y: number, times: number, step = 0.5): [number, number][] => Array.from({ length: times }, (_, k) => { const n = Math.round((x1 - x0) / step); return Array.from({ length: n + 1 }, (_, i): [number, number] => [k % 2 ? x1 - i * step : x0 + i * step, y]); }).flat();
const at = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
/** Triangles that face another way than before by more than a right angle. */
function turned(m: TriMesh, now: Float32Array): number {
  const way = (p: Float32Array, t: number): Vec3 => { const [a, b, c] = [0, 1, 2].map((k) => at(p, m.indices[3 * t + k]!)) as [Vec3, Vec3, Vec3], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!); return [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]; };
  let n = 0;
  for (let t = 0; t < m.indices.length / 3; t++) { const a = way(m.positions, t), b = way(now, t); if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] <= 0) n++; }
  return n;
}
const sound = (m: TriMesh, now: Float32Array): void => {
  const e = edges(m.indices);
  expect([e.open.length, e.nonManifold.length, e.flipped.length, turned(m, now)]).toEqual([0, 0, 0, 0]);
  expect(now.every(Number.isFinite)).toBe(true);
};
const roof = (x: number): number => -0.7 * Math.abs(x);
const bump = (x: number, y: number, cx: number, cy: number, r: number, h: number): number => { const d = Math.hypot(x - cx, y - cy) / r; return d < 1 ? h * (1 - d * d) ** 2 : 0; };

describe('lines that are held', () => {
  it('finds a fold, a groove and a colour line, and not a bump, a finger or noise', () => {
    const m = slab((x, y) => roof(x) + bump(x, y, 6, 3, 1.5, 0.4) + 0.02 * noise(Math.round(x * 7), Math.round(y * 7))), { held } = tool(m).folds, on = (v: number) => held[v] === FOLD;
    const crest: number[] = [], panel: number[] = [];
    for (let v = 0; v < m.top; v++) { const [x, y] = at(m.positions, v); if (Math.abs(y) > 10 || Math.abs(x) > 10) continue; if (Math.abs(x) < 0.2) crest.push(v); else if (Math.abs(x) > 1.5) panel.push(v); }
    expect(crest.filter(on).length / crest.length).toBeGreaterThan(0.97);
    expect(panel.filter(on).length).toBe(0);
    const groove = tool(slab((x) => -0.8 * Math.max(0, 1 - Math.abs(x)))).folds.held;
    expect(groove.includes(FOLD)).toBe(true);
    for (const r of [2, 3, 10]) expect(tool(sphere(r, Math.round((Math.PI * r) / 0.4))).folds.held.includes(FOLD), `ball of ${r}`).toBe(false);
    const flat = slab(() => 0), colour = Array.from({ length: flat.indices.length / 3 }, (_, t) => (flat.positions[3 * flat.indices[3 * t]!]! > 2 ? 1 : 0)), lines = tool(flat, colour).folds.held;
    const near = Array.from({ length: flat.top }, (_, v) => v).filter((v) => lines[v] === COLOUR);
    expect(near.length).toBeGreaterThan(50);
    expect(near.every((v) => Math.abs(flat.positions[3 * v]! - 2) < 1.2 || Math.abs(flat.positions[3 * v]!) > 11)).toBe(true);
  });
});

describe('smooth', () => {
  it('evens a panel beside a fold: the fold does not move at all, nor what is beyond it', () => {
    const lumps = (x: number, y: number) => bump(x, y, 3, 0, 1.5, 0.4), m = slab((x, y) => roof(x) + lumps(x, y)), { s, folds } = tool(m);
    s.stroke(rub(m, back(1.5, 5, 0, 8), 'smooth', 3, 0.8));
    sound(m, s.positions);
    let off = 0, was = 0;
    for (let v = 0; v < m.top; v++) {
      const [x, y, z] = at(s.positions, v), before = at(m.positions, v);
      if (before[0] < 0 || folds.held[v]) expect([x, y, z]).toEqual(before);
      if (before[0] > 1.5 && before[0] < 4.5 && Math.abs(before[1]) < 1.5) { off = Math.max(off, Math.abs(z - roof(x))); was = Math.max(was, Math.abs(before[2] - roof(before[0]))); }
    }
    expect(was).toBeGreaterThan(0.38);
    expect(off).toBeLessThan(0.12);
    const now = volume({ positions: s.positions, indices: m.indices }), all = volume(m);
    expect(Math.abs(now / all - 1)).toBeLessThan(1e-3);
  });
  it('goes over the fold only when that is asked for', () => {
    const m = slab(roof), { s } = tool(m), stroke = rub(m, back(-2, 2, 0, 6), 'smooth', 3, 0.8), crest = m.at(30, 30);
    s.stroke(stroke);
    expect(at(s.positions, crest)).toEqual(at(m.positions, crest));
    s.stroke({ ...stroke, free: true });
    expect(at(m.positions, crest)[2] - at(s.positions, crest)[2]).toBeGreaterThan(0.05);
    sound(m, s.positions);
  });
  it('evens ridges that another brush made on large triangles, which were divided for it, and keeps the round', () => {
    const m = sphere(20, 40), ridges = (): Sculptor => { const { s } = tool(m); for (let x = -4; x <= 4; x += 2) s.stroke(rub(m, Array.from({ length: 13 }, (_, i): [number, number] => [x, -3 + 0.5 * i]), 'puff', 1, 1)); return s; };
    /** How uneven the middle is: what each point is off the mean of those within 1.5 mm; and how high the place is. */
    const uneven = (s: Sculptor): [number, number] => {
      const all: Vec3[] = [];
      for (let v = 0; v < s.skin.points; v += 4) { const [x, y, z] = at(s.skin.rest, v); if (z > 0 && Math.abs(x) < 3.5 && Math.abs(y) < 1.5) all.push([x, y, Math.hypot(...at(s.positions, v)) - Math.hypot(x, y, z)]); }
      const off = all.map(([x, y, h]) => { const near = all.filter(([a, b]) => (a - x) ** 2 + (b - y) ** 2 < 2.25); return (h - near.reduce((q, [, , o]) => q + o, 0) / near.length) ** 2; });
      return [Math.sqrt(off.reduce((a, b) => a + b, 0) / off.length), all.reduce((q, [, , h]) => q + h, 0) / all.length];
    };
    const s = ridges(), was = uneven(s), over = rub(m, back(-4, 4, 0, 2), 'smooth', 3, 1);
    expect(s.skin.points).toBeGreaterThan(m.positions.length / 3);
    s.stroke(over);
    const now = uneven(s);
    expect(now[0]).toBeLessThan(0.6 * was[0]);
    expect(Math.abs(now[1] - was[1])).toBeLessThan(0.01);
    for (let k = 0; k < 4; k++) s.stroke(over);
    // Again and again: it settles, and sinks less than 0.003 mm each time.
    expect(uneven(s)[0]).toBeLessThan(0.6 * was[0]);
    expect(was[1] - uneven(s)[1]).toBeLessThan(0.03);
    sound({ positions: s.skin.rest.slice(0, 3 * s.skin.points), indices: s.indices, top: 0 } as TriMesh, s.positions);
  });
  it('does not make a ball smaller', () => {
    const m = sphere(6, 48), { s } = tool(m), hit = under(m, 0.3, 0.2);
    for (let k = 0; k < 20; k++) s.dab({ kind: 'smooth', radiusMm: 3, strength: 1 }, hit);
    let low = Infinity;
    for (let v = 0; v < m.positions.length / 3; v++) low = Math.min(low, Math.hypot(...at(s.positions, v)));
    expect(low).toBeGreaterThan(5.85);
  });
});

describe('the other brushes', () => {
  it('fills a dent and raises nothing beside it', () => {
    const round = (x: number, y: number) => -(x * x + y * y) / 60, m = slab((x, y) => round(x, y) - bump(x, y, 0, 0, 2, 0.8)), { s } = tool(m);
    s.stroke(rub(m, back(-1, 1, 0, 10), 'fill', 4, 1));
    sound(m, s.positions);
    for (let v = 0; v < m.top; v++) { const [x, y, z] = at(s.positions, v); if (Math.hypot(x, y) < 5) expect(Math.abs(z - round(x, y)), `${x} ${y}`).toBeLessThan(0.12); }
  });
  it('puffs up, presses in and flattens', () => {
    const m = slab(() => 0), middle = m.at(30, 30), high = (kind: BrushKind) => { const { s } = tool(m); s.stroke(rub(m, back(-1, 1, 0, 2), kind, 3, 0.5)); sound(m, s.positions); return s.positions[3 * middle + 2]!; };
    expect(high('puff')).toBeGreaterThan(0.2);
    expect(high('press')).toBeLessThan(-0.2);
    const rough = slab((x, y) => 0.15 * Math.sin(2 * x) * Math.cos(2 * y)), { s } = tool(rough);
    s.stroke(rub(rough, back(-1.5, 1.5, 0, 10), 'flatten', 4, 1, { free: true }));
    sound(rough, s.positions);
    for (let v = 0; v < rough.top; v++) { const [x, y, z] = at(s.positions, v); if (Math.hypot(x, y) < 1.5) expect(Math.abs(z)).toBeLessThan(0.04); }
  });
  it('makes a worn fold crisp again, and leaves the panels', () => {
    // A fold worn round over 1.5 mm.
    const worn = (x: number) => (Math.abs(x) < 1.5 ? -(x * x) / 3 - 0.75 : -Math.abs(x)), m = slab(worn), { s } = tool(m), crest = (p: Float32Array) => { let top = -Infinity; for (let i = 0; i < m.side; i++) { const [x, y, z] = at(p, m.at(i, 30)); if (Math.abs(x) < 1 && Math.abs(y) < 1) top = Math.max(top, z); } return top; };
    const was = crest(m.positions);
    s.stroke(rub(m, back(-0.5, 0.5, 0, 12), 'sharpen', 3, 1));
    sound(m, s.positions);
    expect(crest(s.positions) - was).toBeGreaterThan(0.2);
    for (let v = 0; v < m.top; v++) { const q = at(m.positions, v); if (Math.abs(q[0]) > 2.2) expect(Math.hypot(...at(s.positions, v).map((c, k) => c - q[k]!))).toBeLessThan(0.05); }
  });
  it('moves a place along, not further than the brush, and what is beyond the fold stays', () => {
    const m = slab(roof), { s } = tool(m), stroke = rub(m, [[4, 0]], 'move', 3, 1, { by: [[0, 0, 1]] });
    s.stroke(stroke);
    sound(m, s.positions);
    let most = 0;
    for (let v = 0; v < m.top; v++) { const d = s.positions[3 * v + 2]! - m.positions[3 * v + 2]!; if (m.positions[3 * v]! <= 0) expect(d).toBe(0); most = Math.max(most, d); }
    expect(most).toBeGreaterThan(0.9);
    s.stroke({ ...stroke, by: [[0, 0, 100]] });
    sound(m, s.positions);
    expect(Math.max(...Array.from({ length: m.top }, (_, v) => s.positions[3 * v + 2]! - m.positions[3 * v + 2]!))).toBeLessThanOrEqual(4.001);
  });
});

it('takes strokes back one by one, does them again, and makes the same of a saved one', () => {
  const m = slab((x, y) => 0.1 * noise(Math.round(x * 3), Math.round(y * 3))), { s } = tool(m), one = rub(m, back(-2, 2, 0, 2), 'smooth', 3, 0.7), two = rub(m, back(-2, 2, 1, 1), 'puff', 3, 0.7);
  s.stroke(one);
  const first = s.positions.slice();
  s.stroke(two);
  const both = s.positions.slice();
  expect(s.steps).toEqual({ back: 2, forth: 0 });
  expect(s.step('back').length).toBeGreaterThan(0);
  expect(s.positions).toEqual(first);
  s.step('back');
  expect(s.positions).toEqual(m.positions);
  expect(s.step('back')).toEqual([]);
  s.step('forth'); s.step('forth');
  expect(s.positions).toEqual(both);
  const { s: again } = tool(m);
  for (const k of JSON.parse(JSON.stringify([one, two])) as BrushStroke[]) again.stroke(k);
  expect(again.positions).toEqual(both);
});
it('finds the place on the other side', () => {
  const m = sphere(6, 32), tree = new TriTree(m.positions, m.indices), near = (q: Vec3, within: number) => { const [, t] = tree.near(...q, within); return t < 0 ? null : { triangle: t, at: q }; };
  expect(otherSide([0, 3, 1, Math.sqrt(26)], 0, 2, near)?.slice(1)).toEqual([-3, 1, Math.sqrt(26)]);
  expect(otherSide([0, 3, 1, 20], 0, 2, near)).toBeNull();
});
describe('what is protected', () => {
  const m = slab((x, y) => 0.3 * noise(Math.round(x * 3), Math.round(y * 3), 4)), net = netOf(m), folds = { held: new Uint8Array(m.positions.length / 3), strong: new Float32Array(m.positions.length / 3) }, dab = (x: number): Dab => { let best = 0, d = Infinity; for (let t = 0; t < m.indices.length / 3; t++) { const v = m.indices[3 * t]!, w = Math.hypot(m.positions[3 * v]! - x, m.positions[3 * v + 1]!); if (v < m.top && w < d) { d = w; best = t; } } const v = 3 * m.indices[3 * best]!; return [best, m.positions[v]!, m.positions[v + 1]!, m.positions[v + 2]!]; };
  it('stays to the last bit under every brush, is undone as a step, and can be let go', () => {
    for (const kind of BRUSHES.filter((k) => k !== 'protect' && k !== 'clear')) {
      const s = new Sculptor(m, net, folds, splitterDefaults.brush.sizes);
      s.stroke({ kind: 'protect', radiusMm: 2, strength: 1, dabs: [dab(0)] });
      const kept = [...s.kept.keys()].filter((v) => s.kept[v]);
      expect(kept.length).toBeGreaterThan(30);
      // Protect divides triangles at its rim, and moves nothing.
      const then = s.positions.slice();
      expect(then.slice(0, m.positions.length)).toEqual(m.positions);
      s.stroke({ kind, radiusMm: 4, strength: 1, dabs: [dab(0), dab(2.4)], ...(kind === 'move' && { by: [[0, 0, 1], [0, 0, 1]] as [number, number, number][] }) });
      for (const v of kept) for (let k = 0; k < 3; k++) expect(s.positions[3 * v + k]).toBe(then[3 * v + k]);
      if (kind !== 'sharpen') expect(s.positions.slice(0, then.length)).not.toEqual(then);
      while (s.steps.back) s.step('back');
      expect(s.kept.includes(1)).toBe(false);
      s.step('forth');
      expect([...s.kept.keys()].filter((v) => s.kept[v])).toEqual(kept);
      s.stroke({ kind: 'clear', radiusMm: 1, strength: 1, dabs: [[0, 0, 0, 0]] });
      expect(s.kept.includes(1)).toBe(false);
      s.step('back');
      expect([...s.kept.keys()].filter((v) => s.kept[v])).toEqual(kept);
    }
  });
});

/** Brushing with a pointer (brushSession.ts): what is met, how dabs follow it, both sides at once, and what is kept. */
import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { BrushSession, fineFor, foldsOf, madeFine, middleOf, netOf, Sculptor, TriTree, volume, type BrushHow, type TriMesh, type Vec3 } from '../src/index';
import { edges } from '../src/topology';
import { longestSide } from '../src/alongPicture';
import { slab } from './brushShapes';
import { box, sphere } from './shapes';

const D = splitterDefaults.brush, open = (m: TriMesh) => { const net = netOf(m); return new BrushSession(m, net, foldsOf(m, net, splitterDefaults.folds), D.sizes, D); };
const how = (more: Partial<BrushHow> = {}): BrushHow => ({ kind: 'puff', radiusMm: 3, strength: 0.5, free: false, mirror: false, ...more });
const down: Vec3 = [0, 0, -1], over = (x: number, y: number): Vec3 => [x, y, 50];

describe('a stroke', () => {
  it('meets the surface as it is now, not as it was', () => {
    const s = open(slab(() => 0));
    for (let k = 0; k < 6; k++) { s.begin(how({ strength: 1 })); s.to(over(0, 0), [down]); s.end(); }
    const top = s.meet(over(0, 0), down)!.at[2];
    expect(top).toBeGreaterThan(0.5);
    // From the side, over the slab: only what was raised is in the way.
    expect(s.meet([-50, 0, top / 2], [1, 0, 0])!.at[0]).toBeGreaterThan(-3);
    expect(s.meet([-50, 8, top / 2], [1, 0, 0])).toBeNull();
  });
  it('puts dabs evenly, however often the pointer tells where it is, and keeps what it did', () => {
    const m = slab((x, y) => 0.2 * Math.sin(2 * x) * Math.sin(2 * y)), a = open(m), b = open(m), go = (s: BrushSession, n: number) => { s.begin(how({ kind: 'smooth' })); for (let i = 0; i <= n; i++) s.to([-4 + (8 * i) / n, 0, 50], [down]); s.end(); return s.strokes[0]!.dabs.length; };
    const few = go(a, 200), many = go(b, 2000);
    expect(few).toBeGreaterThanOrEqual(10);
    expect(Math.abs(few - many)).toBeLessThanOrEqual(1);
    const again = new Sculptor(m, netOf(m), foldsOf(m, netOf(m), splitterDefaults.folds), D.sizes);
    for (const k of JSON.parse(JSON.stringify(b.strokes)) as typeof b.strokes) again.stroke(k);
    expect(again.positions).toEqual(b.sculptor.positions);
  });
  it('goes back and forth, and one that is given up leaves nothing', () => {
    const m = slab(() => 0), s = open(m);
    s.begin(how()); s.to(over(0, 0), [down]); s.end();
    const one = s.sculptor.positions.slice();
    s.begin(how()); s.to(over(3, 0), [down]); s.drop();
    expect(s.sculptor.positions).toEqual(one);
    s.step('back');
    expect(s.sculptor.positions).toEqual(m.positions);
    expect([s.strokes.length, s.steps]).toEqual([0, { back: 0, forth: 1 }]);
    s.step('forth');
    expect(s.sculptor.positions).toEqual(one);
    s.begin(how()); s.to([0, 90, 50], [down]);
    expect(s.end()).toBe(false);
  });
  it('Move goes along with the pointer and back with it', () => {
    const m = slab(() => 0), s = open(m), eye: Vec3 = [0, 0, 50], to = (x: number): Vec3 => { const l = Math.hypot(x, 50); return [x / l, 0, -50 / l]; };
    s.begin(how({ kind: 'move', strength: 1 }));
    s.to(eye, [to(0)]); s.to(eye, [to(1), to(2)]);
    const v = m.at(30, 30), far = s.sculptor.positions[3 * v]! - m.positions[3 * v]!;
    expect(far).toBeGreaterThan(1.7);
    expect(far).toBeLessThan(2.05);
    s.to(eye, [to(0)]);
    expect(Math.abs(s.sculptor.positions[3 * v]! - m.positions[3 * v]!)).toBeLessThan(1e-3);
  });
});
describe('both sides', () => {
  it('finds the middle and does the same there', () => {
    const m = sphere(6, 40), p = m.positions.map((v, i) => (i % 3 === 0 ? v + 2 : v)), moved = { ...m, positions: p }, s = open(moved);
    expect(Math.abs(middleOf(moved, new TriTree(p, m.indices)) - 2)).toBeLessThan(0.05);
    s.begin(how({ mirror: true, radiusMm: 2 })); s.to([5, 0, 50], [down]); s.end();
    expect(s.strokes[0]!.dabs.length).toBe(2);
    const high = [5, -1].map((x) => s.meet([x, 0, 50], down)!.at[2]);
    expect(Math.abs(high[0]! - high[1]!)).toBeLessThan(0.03);
    // Right on the middle it is done once.
    s.begin(how({ mirror: true, radiusMm: 2 })); s.to([2, 0, 50], [down]); s.end();
    expect(s.strokes[1]!.dabs.length).toBe(1);
  });
});
it('makes a coarse model fine enough, and leaves a fine one alone', () => {
  const m = { ...box(20, 20, 20) }, whole = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) }, mm = fineFor(whole, D)!;
  expect(mm).toBe(D.fineMm);
  const fine = madeFine(whole, mm), e = edges(fine.indices);
  expect([e.open.length, e.nonManifold.length, e.flipped.length]).toEqual([0, 0, 0]);
  expect(Math.abs(volume(fine) - volume(whole))).toBeLessThan(0.01);
  for (let t = 0; t < fine.source.length; t++) expect(longestSide(fine.positions, fine.indices, t).mm).toBeLessThanOrEqual(mm);
  expect(new Set(fine.source).size).toBe(whole.source.length);
  expect(fineFor(fine, D)).toBeNull();
  expect(fineFor(whole, { fineMm: 0.8, mostTriangles: 1000 })).toBeGreaterThan(2);
});

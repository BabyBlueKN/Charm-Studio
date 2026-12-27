/** What a brush may never do: come through to the other side, run the surface through itself, or stop half way (independent review, 2026-12-27). */
import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { BrushSession, fineWithin, foldsOf, madeFine, netOf, type BrushHow, type TriMesh, type Vec3 } from '../src/index';
import { crossings } from '../src/crossings';
import { slab } from './brushShapes';
import { box } from './shapes';

const D = splitterDefaults.brush, open = (m: TriMesh, more: object = {}) => { const net = netOf(m); return new BrushSession(m, net, foldsOf(m, net, splitterDefaults.folds), D.sizes, { ...D, ...more }); };
const how = (more: Partial<BrushHow> = {}): BrushHow => ({ kind: 'press', radiusMm: 6, strength: 1, free: false, mirror: false, ...more });
const down: Vec3 = [0, 0, -1], whole = (m: TriMesh) => ({ ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });
/** 40 x 40 x 0.5 mm. */
const wall = (): TriMesh => madeFine(whole(box(40, 40, 0.5, -20, -20, -0.25)), D.fineMm);
const lowMoved = (m: TriMesh, p: Float32Array): number => { let n = 0, low = Infinity; for (let i = 2; i < p.length; i += 3) low = Math.min(low, m.positions[i]!); for (let i = 2; i < p.length; i += 3) if (m.positions[i] === low && p[i] !== low) n++; return n; };

describe('a thin wall', () => {
  it('is brushed on the side that is seen, also on the left and right at once and once it was pushed in', () => {
    const m = wall(), s = open(m), go = (kind: 'press' | 'puff', strength: number): number => { s.begin(how({ kind, mirror: true, strength })); s.to([10, 0, 50], [down]); return Number(s.end()); };
    // Pushed in past the middle of the wall, the other side lies nearer to where the brush is than the skin it is on did at first.
    expect([go('press', 0.6), go('press', 0.6), go('puff', 0.3)]).toEqual([1, 1, 1]);
    expect(s.strokes.map((k) => k.dabs.length)).toEqual([2, 2, 2]);
    expect(lowMoved(m, s.sculptor.positions)).toBe(0);
  });
  it('is never pushed through its other side: that stroke is taken back, and those before it stay', () => {
    const m = wall(), s = open(m), little = how({ radiusMm: 15, strength: 0.1 });
    s.begin(little); s.to([0, 0, 50], [down]);
    expect(s.end()).toBe(true);
    const good = s.sculptor.positions.slice();
    s.begin(how({ radiusMm: 15 })); s.to([0, 0, 50], [down]);
    expect(s.end()).toBe(false);
    expect(s.why).toBe('crosses');
    expect(s.sculptor.positions).toEqual(good);
    expect(s.steps).toEqual({ back: 1, forth: 0 });
    expect(crossings(s.sculptor.positions, m.indices)).toHaveLength(0);
    // The next one is not held up by it.
    s.begin(how({ kind: 'puff', radiusMm: 5, strength: 0.5 })); s.to([0, 0, 50], [down]);
    expect(s.end()).toBe(true);
    expect(s.why).toBeNull();
  });
});
it('a place that ran through itself before may still be brushed, and gets no worse', () => {
  const a = slab(() => 0), b = box(4, 4, 2, 4, -2, -1), n = a.positions.length / 3, m: TriMesh = { positions: Float32Array.from([...a.positions, ...Array.from(b.positions, (v, i) => v + (i % 3 === 0 ? 6 : 0))]), indices: Uint32Array.from([...a.indices, ...Array.from(b.indices, (v) => v + n)]) }, s = open(m), was = crossings(m.positions, m.indices).length;
  expect(was).toBeGreaterThan(0);
  s.begin(how({ kind: 'puff', radiusMm: 2, strength: 0.4 })); s.to([6, -2.6, 50], [down]);
  expect(s.end()).toBe(true);
  expect(crossings(s.sculptor.positions, m.indices).length).toBeLessThanOrEqual(was);
});
it('takes half a million points in one dab, and undoes them', () => {
  const m = slab(() => 0, 12, 0.044), s = open(m), way = how({ kind: 'protect', radiusMm: 30 });
  expect(m.positions.length / 3).toBeGreaterThan(280_000);
  s.begin(way); s.to([0, 0, 50], [down]);
  expect(s.end()).toBe(true);
  expect(s.steps.back).toBe(1);
  s.step('back');
  expect(s.sculptor.kept.includes(1)).toBe(false);
}, 120_000);
it('a stroke that fails leaves everything as it was', () => {
  const m = slab(() => 0), s = open(m), { sculptor } = s, still = sculptor.positions.slice(), dab = sculptor as unknown as { noneTurned(old: Float64Array): void };
  s.begin(how({ kind: 'puff', radiusMm: 3 })); s.to([0, 0, 50], [down]);
  dab.noneTurned = () => { throw new RangeError('no memory'); };
  expect(() => s.to([3, 0, 50], [down])).toThrow('no memory');
  delete (dab as { noneTurned?: unknown }).noneTurned;
  s.drop();
  expect(sculptor.positions).toEqual(still);
  s.begin(how({ kind: 'puff', radiusMm: 3 })); s.to([0, 0, 50], [down]);
  expect(s.end()).toBe(true);
  expect(s.steps).toEqual({ back: 1, forth: 0 });
});
it('takes no more strokes than can be read back, and says so', () => {
  const m = slab(() => 0), s = open(m, { mostStrokes: 2 }), go = () => { s.begin(how({ kind: 'puff', radiusMm: 2, strength: 0.1 })); s.to([0, 0, 50], [down]); return s.end(); };
  expect([go(), go()]).toEqual([true, true]);
  expect(s.why).toBeNull();
  const full = s.sculptor.positions.slice();
  expect(go()).toBe(false);
  expect(s.why).toBe('many');
  expect(s.sculptor.positions).toEqual(full);
  s.step('back');
  expect(go()).toBe(true);
});
it('a stroke that is as long as can be stops there, and what it moved can be brushed at once', () => {
  const m = slab(() => 0), s = open(m, { strokeMost: 3 });
  s.begin(how({ kind: 'puff', radiusMm: 2 }));
  s.to([0, 0, 50], [0, 1, 2, 3, 4, 5, 6].map((x): Vec3 => { const l = Math.hypot(x, 50); return [x / l, 0, -50 / l]; }));
  expect(s.why).toBe('long');
  const top = s.meet([0, 0, 50], down)!.at[2];
  expect(top).toBeGreaterThan(0.05);
  expect(s.end()).toBe(true);
  expect(s.strokes[0]!.dabs).toHaveLength(3);
});
it('is never divided into more triangles than there may be', () => {
  for (const [x, y, z] of [[200, 200, 200], [400, 0.2, 0.2], [300, 300, 1]] as const) {
    const fit = whole(box(x, y, z));
    const r = fineWithin(fit, D);
    expect(r).not.toBeNull();
    expect(r!.mesh.source.length).toBeLessThanOrEqual(D.mostTriangles);
    // Made again from the size that is kept.
    expect(madeFine(fit, r!.mm).indices.length).toBe(r!.mesh.indices.length);
  }
}, 60_000);

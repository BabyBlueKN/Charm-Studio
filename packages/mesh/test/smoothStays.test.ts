/** Smoothing a spot that stops at folds and colour lines (`staysOf`). */
import { beforeAll, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, foldLengths, foldsOf, loadEngine, neighboursOf, netOf, smoothArea, smoothSpots, staysOf, type Engine } from '../src';
import { slab } from './brushShapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const roof = (x: number): number => -0.7 * Math.abs(x), bump = (x: number, y: number, h: number): number => { const d = Math.hypot(x - 2.6, y) / 1.5; return d < 1 ? h * (1 - d * d) ** 2 : 0; };
const m = slab((x, y) => roof(x) + bump(x, y, 0.5)), part = { positions: m.positions, indices: m.indices, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) };
const nearest = (x: number, y: number): number => { let best = 0, d = Infinity; for (let t = 0; t < part.source.length; t++) { const v = m.indices[3 * t]!, w = Math.hypot(m.positions[3 * v]! - x, m.positions[3 * v + 1]! - y); if (v < m.top && w < d) { d = w; best = t; } } return best; };
/** How far the surface is off the roof beside the fold, on it and beyond it. */
function off(p: Float32Array): { bump: number; crest: number; beyond: number } {
  const r = { bump: 0, crest: -Infinity, beyond: 0 };
  for (let v = 0; v < p.length; v += 3) { const [x, y, z] = [p[v]!, p[v + 1]!, p[v + 2]!]; if (z < -15 || Math.abs(y) > 2) continue; if (Math.abs(x) < 0.15) r.crest = Math.max(r.crest, z); else if (x < 0) r.beyond = Math.max(r.beyond, Math.abs(z - roof(x))); else if (x < 6) r.bump = Math.max(r.bump, Math.abs(z - roof(x))); }
  return r;
}
const spots = [{ triangle: nearest(2.6, 0), radiusMm: 4 }], net = netOf(m), near = neighboursOf(m.indices, m.positions.length / 3);

it('makes the panel smooth and leaves the fold and what is beyond it exactly as it was', () => {
  const stay = staysOf(m, near, foldsOf(m, net, splitterDefaults.folds), spots), { mesh } = smoothSpots(engine, part, { spots, keepColours: false, stay }), was = off(m.positions), now = off(mesh.positions);
  expect(was.bump).toBeGreaterThan(0.45);
  expect(now.bump).toBeLessThan(0.08);
  expect(now.crest).toBe(was.crest);
  expect(now.beyond).toBeLessThan(1e-5);
  expect(checkMesh(engine, mesh).ready).toBe(true);
  // Without it the fold is worn off, as before.
  const free = off(smoothSpots(engine, part, { spots, keepColours: false }).mesh.positions);
  expect(free.crest).toBeLessThan(was.crest - 0.15);
});
it('leaves a colour line alone, and the lines under a loop drawn over more than one panel', () => {
  const colour = Array.from(part.source, (t) => (m.positions[3 * m.indices[3 * t]!]! > 1.2 ? 1 : 0)), folds = foldsOf(m, net, splitterDefaults.folds, colour), stay = staysOf(m, near, folds, spots);
  part.source.forEach((t) => { if (m.indices[3 * t]! < m.top && !colour[t] && m.positions[3 * m.indices[3 * t]!]! < 0.7) expect(stay[t]).toBe(1); });
  const lines = staysOf(m, near, foldsOf(m, net, splitterDefaults.folds), null), way = (x: number, y: number): [number, number, number] => [x, y, -40], loop = { eye: [0, 0, 38] as [number, number, number], ways: [way(-4, -2), way(5, -2), way(5, 2), way(-4, 2)] };
  const { mesh } = smoothArea(engine, part, { loop, keepColours: true, stay: lines }), now = off(mesh.positions);
  expect(now.crest).toBe(off(m.positions).crest);
  expect(now.bump).toBeLessThan(0.12);
});
it('takes a short crease in the spot away, and keeps the long fold beside it', () => {
  // A dent with a sharp bottom, 5 mm long, in a panel of the roof.
  const dent = (x: number, y: number): number => -0.6 * Math.max(0, 1 - Math.abs(x - 3) / 0.9) * Math.max(0, 1 - (y / 2.5) ** 2), d = slab((x, y) => roof(x) + dent(x, y)), own = { positions: d.positions, indices: d.indices, source: part.source }, at = [{ triangle: nearest(4.2, 0), radiusMm: 4 }];
  const folds = foldsOf(d, netOf(d), splitterDefaults.folds), deep = (p: Float32Array): number => { let most = 0; for (let v = 0; v < p.length; v += 3) if (p[v + 2]! > -15 && Math.abs(p[v]! - 3) < 0.9 && Math.abs(p[v + 1]!) < 2) most = Math.max(most, roof(p[v]!) - p[v + 2]!); return most; };
  const { mesh } = smoothSpots(engine, own, { spots: at, keepColours: false, stay: staysOf(d, near, folds, at, { long: foldLengths(d.positions, netOf(d), folds), wrinkle: splitterDefaults.folds.wrinkle }) });
  expect(deep(d.positions)).toBeGreaterThan(0.5);
  expect(deep(mesh.positions)).toBeLessThan(0.15);
  expect(off(mesh.positions).crest).toBe(off(d.positions).crest);
});

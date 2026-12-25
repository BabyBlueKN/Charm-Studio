/** A stripe between grooves filled with one colour (CX-67), on a puffed sleeve whose stripes were painted wrongly. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, fill, fillFind, fillTurns, groovesOf, healPaint, likeOf, loadEngine, madeLike, platesOf, triangleArea, volume, type Engine, type HealMark, type HealPaint, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { Local } from '../src/cut';
import { right, sleeve, wrongly, type Rgb } from './sleeve';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const D = splitterDefaults, F = D.fill;
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;

describe.each([10, 12, 14])('a sleeve of %i stripes, painted wrongly', (stripes) => {
  const { mesh, stripe } = sleeve(stripes), n = mesh.source.length, rgb = new Uint8Array(3 * n), like = (a: Rgb, b: Rgb): boolean => a.every((v, k) => Math.abs(v - b[k]!) < 12);
  for (let t = 0; t < n; t++) rgb.set(wrongly(middle(mesh, t), stripe, stripes), 3 * t);
  const paint: HealPaint = healPaint(mesh, { rgb, mixed: null }, { mostColours: D.filaments.most, lines: D.colourLines }), colour = (c: Rgb): number => paint.colours.find((q) => like(q.rgb.map(Math.round) as unknown as Rgb, c))!.triangle;
  const plates = platesOf(groovesOf(mesh, F), F.depthsMm[F.usual]!, F), shown = (m: Local, t: number): Rgb => { const s = Math.max(m.source[t]!, likeOf(m.source[t]!)); return [rgb[3 * s]!, rgb[3 * s + 1]!, rgb[3 * s + 2]!]; };
  const click = (s: number, z = 22): HealMark => ({ lines: [[[15.8 * Math.cos((2 * Math.PI * (s + 0.5)) / stripes), 15.8 * Math.sin((2 * Math.PI * (s + 0.5)) / stripes), z]]], fill: F.depthsMm[F.usual]!, to: colour(right(s)) });

  it('one click fills one stripe, up to its grooves and not beyond', () => {
    for (const s of [0, 3]) {
      const now = fill(mesh, paint, click(s), plates, F, D.colourLines), found = fillFind(mesh, click(s), plates, F);
      if (!now.ok || !found.ok) throw new Error('not filled');
      let its = 0, filled = 0, beyond = 0;
      now.mesh.source.forEach((v, t) => { const mm2 = triangleArea(now.mesh.positions, now.mesh.indices, t), on = stripe(middle(now.mesh, t)) === s; if (on) its += mm2; if (v < -1) { if (on) filled += mm2; else beyond += mm2; } });
      expect(filled / its).toBeGreaterThan(0.97);
      expect(beyond / its).toBeLessThan(0.05);
      expect(Math.abs(found.mm2 - filled - beyond)).toBeLessThan(0.05 * its);
    }
  });
  it('a click on each gives a clean sleeve, and the shape stays', () => {
    let now: Local = mesh;
    for (let s = 0; s < stripes; s++) { const r = fill(now, paint, click(s, s % 3 ? 22 : 27), plates, F, D.colourLines); if (!r.ok) throw new Error(`${s} ${r.why}`); now = r.mesh; }
    let all = 0, wrong = 0;
    now.source.forEach((_, t) => { const s = stripe(middle(now, t)), mm2 = triangleArea(now.positions, now.indices, t); if (s >= 0) { all += mm2; if (!like(shown(now, t), right(s))) wrong += mm2; } });
    expect(wrong / all).toBeLessThan(0.035);
    const h = checkMesh(engine, now);
    expect(h.issues).toEqual([]);
    expect(Math.abs(volume(now) - volume(mesh))).toBeLessThan(1e-4 * volume(mesh));
  });
  it('one click with two colours by turns gives the whole ring a clean pattern, with the colours chosen or found by itself', () => {
    for (const turns of [colour(right(1)), true] as const) {
      const now = fillTurns(mesh, paint, { ...click(0), turns }, plates, mesh, F, D.colourLines);
      if (!now.ok) throw new Error(now.why);
      let all = 0, wrong = 0;
      now.mesh.source.forEach((_, t) => { const s = stripe(middle(now.mesh, t)), mm2 = triangleArea(now.mesh.positions, now.mesh.indices, t); if (s >= 0) { all += mm2; if (!like(shown(now.mesh, t), right(s))) wrong += mm2; } });
      expect(wrong / all).toBeLessThan(0.035);
      expect(checkMesh(engine, now.mesh).issues).toEqual([]);
      expect(fillTurns(now.mesh, paint, { ...click(0), turns: colour(right(1)) }, plates, mesh, F, D.colourLines)).toEqual({ ok: false, why: 'same' });
    }
  });
  it('on a model made ready, where much of the skin has a lent colour already, it takes no more than on one as it was opened', () => {
    const lent: Local = { ...mesh, source: mesh.source.map((s, t) => (t % 3 ? s : madeLike(s))) }, a = fill(mesh, paint, click(0), plates, F, D.colourLines), b = fill(lent, paint, click(0), plates, F, D.colourLines);
    if (!a.ok || !b.ok) throw new Error('not filled');
    const its = (m: Local): number => m.source.reduce((s, v, t) => s + (v === madeLike(click(0).to!) ? triangleArea(m.positions, m.indices, t) : 0), 0);
    expect(Math.abs(its(b.mesh) - its(a.mesh))).toBeLessThan(0.001 * its(a.mesh));
  });
  it('without a chosen colour it takes the one it has most of', () => {
    const { to: _, ...plain } = click(1), now = fill(mesh, paint, plain, plates, F, D.colourLines);
    if (!now.ok) throw new Error(now.why);
    expect([...now.mesh.source].filter((v) => v < -1).every((v) => like(shown({ ...now.mesh, source: Int32Array.of(v) }, 0), right(1)))).toBe(true);
    expect(fill(now.mesh, paint, plain, plates, F, D.colourLines)).toEqual({ ok: false, why: 'same' });
  });
});

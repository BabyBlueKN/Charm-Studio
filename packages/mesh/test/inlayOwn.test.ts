/**
 * An inlay takes its own skin and no more (cleanup 8), on feet made here. On a real figure a narrow plug behind a mouth went so deep
 * that its shape came out through the jaw over the mouth and took that with it, and the plug behind a sole took the front of the foot
 * and left the claws standing: every check passed, because no skin was lost, only handed to the wrong part.
 */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutInlay, loadEngine, MeshError, triangleArea, type Engine, type InlayCut, type TriMesh } from '../src';

const D = splitterDefaults, { mostAstray, ...inlay } = D.inlay, before = { ...inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm }, sizes = { ...before, mostAstray }, P = D.inlayPlug;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.refineToLength(1).getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
type Part = ReturnType<typeof partOf>;
const middle = (m: TriMesh, t: number): [number, number, number] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + m.positions[3 * m.indices[3 * t + q]! + k]! / 3, 0)) as [number, number, number];
const pick = (m: Part, on: (c: [number, number, number]) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(on(middle(m, t))));
const box = (x: [number, number], y: [number, number], z: [number, number]): Manifold => engine.Manifold.cube([x[1] - x[0], y[1] - y[0], z[1] - z[0]]).translate([x[0], y[0], z[0]]);
/** Of the skin of the inlay: how much is its own and how much is not, and what was chosen in all: mm2. */
function skins(m: Part, chosen: Uint8Array, cut: InlayCut): { own: number; others: number; all: number } {
  const q = cut.parts[0]!.mesh;
  let own = 0, others = 0, all = 0;
  chosen.forEach((v, t) => { if (v) all += triangleArea(m.positions, m.indices, t); });
  for (let t = 0; t < q.source.length; t++) if (q.source[t]! >= 0) chosen[q.source[t]!] ? (own += triangleArea(q.positions, q.indices, t)) : (others += triangleArea(q.positions, q.indices, t));
  return { own, others, all };
}

describe('an inlay takes its own skin and no more', () => {
  it('a narrow plug under a foot with thin toes goes deep and comes out through them: that is cut no longer, and the sole gets its slanted edge', () => {
    // Toes 2.5 mm thick in front of a heel 18 mm high. The sole lies in the underside, 2 mm in from its edge all round: 22 by 36.
    const m = partOf(box([-13, 13], [-20, -12], [0, 2.5]).add(box([-13, 13], [-12, 20], [0, 18]))), sole = pick(m, (c) => c[2] < 0.01 && Math.abs(c[0]) < 11 && Math.abs(c[1]) < 18), narrow = { ...P, shares: [0.55] };
    // As it was: the plug fits under the heel, so it is cut, and what narrows to it takes the top of the toes and the front of the heel along.
    const was = cutInlay(engine, m, sole, before, narrow), bad = skins(m, sole, was);
    expect(was.plugMm).toBe(P.deepsMm[0]);
    expect(bad.others).toBeGreaterThan(0.1 * bad.all);
    // Now: that shape is refused, and the next that fits is taken, here the slanted edge at the depth the toes have room for.
    const cut = cutInlay(engine, m, sole, sizes, narrow), now = skins(m, sole, cut);
    expect(cut.plugMm).toBeUndefined();
    expect(cut.depthMm).toBe(1.2);
    expect(now.others).toBeLessThan(0.01 * now.all);
    expect(now.own).toBeGreaterThan(0.99 * now.all);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    // The share is a size like any other: one that allows as much lets the same shape through.
    expect(cutInlay(engine, m, sole, { ...sizes, mostAstray: 0.6 }, narrow).plugMm).toBe(P.deepsMm[0]);
  });

  it('a sole with a claw that stands up from it is not cut straight back at all: the claw would stay on the foot', () => {
    // A foot 18 mm high all over, with a claw 6 mm high in front of it. The sole is the underside and the whole claw.
    const m = partOf(box([-13, 13], [-20, 20], [0, 18]).add(box([-3, 3], [-26, -20], [0, 6]))), sole = pick(m, (c) => c[2] < 0.01 || c[1] < -20.01 || (c[1] < -20 + 0.01 && c[2] < 6 && Math.abs(c[0]) < 3));
    const was = cutInlay(engine, m, sole, before, P), bad = skins(m, sole, was);
    expect(bad.all - bad.own).toBeGreaterThan(0.05 * bad.all);
    expect(() => cutInlay(engine, m, sole, sizes, P)).toThrow(MeshError);
  });
});

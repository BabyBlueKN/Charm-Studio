import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, loadEngine, volume, withoutFlakes, type Engine } from '../src';
import type { Local } from '../src/cut';

/** Flakes that a cut leaves on a part, too thin to print, are taken off, and nothing else (cleanup 14). */
const { thinReachNozzles, flakeNozzles, flakeReachNozzles, ...rest } = splitterDefaults.partsCheck, nozzle = 0.4;
const CHECK = { ...rest, thinMm: nozzle, thinReachMm: thinReachNozzles * nozzle, flakeMm: flakeNozzles * nozzle, flakeReachMm: flakeReachNozzles * nozzle }, SIZES = splitterDefaults.flakes;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
/** All of it a cut face but the underside, whose triangles keep their numbers. */
const partOf = (m: Manifold): Local => {
  const g = m.refineToLength(1).getMesh(), { positions, indices } = connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts });
  return { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => ([0, 1, 2].every((k) => positions[3 * indices[3 * t + k]! + 2]! < -9.99) ? t : -1)) };
};
const block = (): Manifold => engine.Manifold.cube([20, 20, 20], true);
/** A fin on top of the block, 2.4 mm long and as high as wide. */
const fin = (thick: number): Manifold => engine.Manifold.cube([thick, 2.4, 2.4], true).translate([0, 0, 11]);

describe('flakes left by a cut', () => {
  it('are taken off, and the part is as it was elsewhere', () => {
    const part = partOf(block().add(fin(0.06))), out = withoutFlakes(engine, part, CHECK, SIZES);
    expect(out).not.toBe(part);
    expect(checkMesh(engine, out)).toMatchObject({ ready: true, shells: 1 });
    // What the fin was made of, 0.32 mm³, and no more than its margin beside that.
    expect(volume(part) - volume(out)).toBeGreaterThan(0.25);
    expect(volume(part) - volume(out)).toBeLessThan(0.4);
    // The skin has the same triangles with the same marks.
    const skin = (m: Local): number[] => Array.from(m.source).filter((s) => s >= 0).sort((a, b) => a - b);
    expect(skin(out)).toEqual(skin(part));
  }, 60_000);
  it('leaves alone what prints, a whole part, and a flake that is more than it may take', () => {
    for (const thick of [0.3, 0.6]) { const part = partOf(block().add(fin(thick))); expect(withoutFlakes(engine, part, CHECK, SIZES), `${thick} mm`).toBe(part); }
    const plain = partOf(block()), flake = partOf(block().add(fin(0.06)));
    expect(withoutFlakes(engine, plain, CHECK, SIZES)).toBe(plain);
    expect(withoutFlakes(engine, flake, CHECK, { ...SIZES, mostMm3: 0.1 })).toBe(flake);
  }, 60_000);
});

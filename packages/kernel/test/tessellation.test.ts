/** Phase 9: adaptive display tessellation. Deviation is measured on the mesh against the exact sphere. */
import { beforeAll, describe, expect, it } from 'vitest';
import { modelingDefaults } from '@charm-studio/defaults';
import { displayTessellationFor } from '../src/occt/evaluator';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const cube = (s: number) => ({ min: [0, 0, 0] as [number, number, number], max: [s, s, s] as [number, number, number] });

/** Largest distance from a triangle's centroid to the sphere surface (chordal error, sampled). */
function sphereMesh(d: number, quality: 'performance' | 'quality') {
  const shape = buildPrimitive('sphere', { width: d, depth: d, height: d });
  const b = shape.boundingBox;
  const [mn, mx] = b.bounds;
  b.delete();
  const t = displayTessellationFor(quality, { min: mn as [number, number, number], max: mx as [number, number, number] });
  const m = shape.mesh({ tolerance: t.tolerance, angularTolerance: t.angularTolerance });
  shape.delete();
  const c = [(mn[0]! + mx[0]!) / 2, (mn[1]! + mx[1]!) / 2, (mn[2]! + mx[2]!) / 2];
  const v = m.vertices, tri = m.triangles;
  let worst = 0;
  for (let i = 0; i < tri.length; i += 3) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) {
      x += v[tri[i + k]! * 3]! / 3;
      y += v[tri[i + k]! * 3 + 1]! / 3;
      z += v[tri[i + k]! * 3 + 2]! / 3;
    }
    worst = Math.max(worst, d / 2 - Math.hypot(x - c[0]!, y - c[1]!, z - c[2]!));
  }
  return { tolerance: t.tolerance, triangles: tri.length / 3, worst };
}

describe('adaptive display tessellation', () => {
  it('scales the chordal tolerance with part size, within the configured limits', () => {
    const q = modelingDefaults.displayTessellation.quality;
    expect(displayTessellationFor('quality', cube(2)).tolerance).toBe(q.minTolerance);
    expect(displayTessellationFor('quality', cube(1000)).tolerance).toBe(q.maxTolerance);
    const mid = displayTessellationFor('quality', cube(65)).tolerance;
    expect(mid).toBeGreaterThan(q.minTolerance);
    expect(mid).toBeLessThan(q.maxTolerance);
    expect(displayTessellationFor('performance', cube(65)).tolerance).toBeGreaterThan(mid);
    expect(displayTessellationFor('quality', null).tolerance).toBe(q.minTolerance);
    // Small size changes keep the same settings (stable cache keys while dragging a dimension).
    expect(displayTessellationFor('quality', cube(65.0001)).tolerance).toBe(mid);
  });

  it('a small sphere gets a finer mesh than a large one, and both stay within their tolerance', () => {
    const small = sphereMesh(4, 'quality');
    const large = sphereMesh(200, 'quality');
    expect(small.tolerance).toBeLessThan(large.tolerance);
    // OCCT's deflection bounds edge sag; triangle centres sag up to ~1.7x that (measured).
    expect(small.worst).toBeLessThanOrEqual(small.tolerance * 2);
    expect(large.worst).toBeLessThanOrEqual(large.tolerance * 2);
    expect(small.worst).toBeLessThan(large.worst / 4);
    // A 65 mm part keeps the previous fixed quality setting (0.02 mm).
    expect(displayTessellationFor('quality', cube(65)).tolerance).toBeCloseTo(0.02, 2);
    const perf = sphereMesh(200, 'performance');
    expect(perf.triangles).toBeLessThan(large.triangles);
  });
});

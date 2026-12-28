/** Which areas cut off for their colour are left on: one round a rod, and one that leaves a thin wall beside it. */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadEngine, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { colourFault } from './colourCut';

type Engine = Awaited<ReturnType<typeof loadEngine>>;
type Solid = ReturnType<Engine['Manifold']['cube']>;
let e!: Engine;
beforeAll(async () => { e = await loadEngine(); });
const { thinReachNozzles, flakeNozzles, flakeReachNozzles, ...rest } = splitterDefaults.partsCheck, N = splitterDefaults.project.nozzleMm;
const sizes = { ...rest, thinMm: N, thinReachMm: thinReachNozzles * N, flakeMm: flakeNozzles * N, flakeReachMm: flakeReachNozzles * N };
const mesh = (s: Solid): TriMesh => { const { vertProperties: v, triVerts, numProp } = s.getMesh(), positions = new Float32Array((v.length / numProp) * 3); for (let i = 0; i < positions.length / 3; i++) for (let k = 0; k < 3; k++) positions[3 * i + k] = v[numProp * i + k]!; return { positions, indices: Uint32Array.from(triVerts) }; };
const box = (size: Vec3, at: Vec3): Solid => e.Manifold.cube(size, true).translate(at);
const fault = (whole: Solid, piece: Solid, way: Vec3 | null = [0, 0, 1]) => colourFault(mesh(whole), { mesh: mesh(piece), way }, mesh(whole.subtract(piece)), sizes);

describe('an area cut off for its colour', () => {
  it('is a part when it lifts straight off', () => {
    expect(fault(box([30, 30, 12], [0, 0, 0]), box([8, 8, 3], [0, 0, 5]))).toBeNull();
  });
  it('is looked at also where the skin around it has an odd number of triangles', () => {
    // Finer than the points of the check on every triangle, so that as many are kept as there is room for.
    const whole = mesh(box([30, 30, 12], [0, 0, 0]).refine(12)), cut = mesh(box([30, 30, 12], [0, 0, 0]).subtract(box([8, 8, 3], [0, 0, 5])).refine(12)), piece = mesh(box([8, 8, 3], [0, 0, 5]));
    for (const less of [0, 3]) expect(colourFault(whole, { mesh: piece, way: [0, 0, 1] }, { ...cut, indices: cut.indices.slice(less) }, sizes)).toBeNull();
  });
  it('is left on when it lies round what it came off', () => {
    // A cuff in a groove round an arm with a hand at both ends.
    const arm = e.Manifold.cylinder(30, 5, 5, 48, true), cuff = e.Manifold.cylinder(6, 5, 5, 48, true).subtract(e.Manifold.cylinder(6, 3, 3, 48, true));
    expect(fault(arm, cuff, null)).toBe('round');
  });
  it('is left on when a wall beside it would be too thin, but not for one that was thin before', () => {
    const block = box([30, 30, 12], [0, 0, 0]);
    // Its pocket ends 0.2 mm from the side.
    expect(fault(block, box([6, 12, 8], [11.8, 0, 2]))).toBe('thin');
    const fin = block.add(box([0.2, 12, 9], [12, 0, 10]));
    expect(fault(fin, box([4, 4, 3], [5, 0, 4.5]))).toBeNull();
  });
});

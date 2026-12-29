import { splitterDefaults as D } from '@charm-studio/defaults';
import { beforeAll, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/engine';
import { connect, straySpotsHome, type TriMesh } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const COLOUR = { hair: [235, 185, 80], skin: [250, 200, 180], brow: [120, 85, 25], shade: [120, 85, 25] } as const;
/** A ball: hair above, skin below. An eyebrow lies in the skin with one end at the hair, and a dark groove in the middle of the hair. */
function head() {
  const q = engine.Manifold.sphere(20, 96).refineToLength(0.8).getMesh(), mesh: TriMesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), { positions: p, indices: x } = mesh;
  const kind = Array.from({ length: x.length / 3 }, (_, t): keyof typeof COLOUR => {
    const [a, b, c] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number];
    if (b < 0 && Math.abs(a) < 1 && c > -2 && c < 4.8) return 'brow';
    if (b < 0 && Math.abs(a - 8) < 1 && c > 5 && c < 9) return 'shade';
    return c > 5 ? 'hair' : 'skin';
  });
  return { mesh, kind, rgb: Uint8Array.from(kind.flatMap((k) => COLOUR[k])) };
}
const areas = (kind: readonly string[], hair: readonly string[]): Uint8Array[] => [Uint8Array.from(kind, (k) => Number(!hair.includes(k))), Uint8Array.from(kind, (k) => Number(hair.includes(k)))];

it('gives an eyebrow that went with the hair back to the face, and leaves a shadow in the hair', () => {
  const { mesh, kind, rgb } = head(), [face, hair] = straySpotsHome(mesh, areas(kind, ['hair', 'brow', 'shade']), rgb, D.straySpots);
  kind.forEach((k, t) => { expect(hair![t], k).toBe(Number(k === 'hair' || k === 'shade')); expect(face![t], k).toBe(Number(k === 'skin' || k === 'brow')); });
});
it('hands the same lists back where nothing is astray', () => {
  const { mesh, kind, rgb } = head(), given = areas(kind, ['hair', 'shade']);
  expect(straySpotsHome(mesh, given, rgb, D.straySpots)).toBe(given);
});
it('leaves what is too large for a spot', () => {
  const { mesh, kind, rgb } = head(), given = areas(kind, ['hair', 'brow', 'shade']);
  expect(straySpotsHome(mesh, given, rgb, { ...D.straySpots, mostShare: 0.001 })).toBe(given);
});

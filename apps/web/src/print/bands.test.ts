import { describe, expect, it } from 'vitest';
import type { PartShape } from '@charm-studio/render';
import { inPlaces, layerBands, rampAt, type Rgb } from './bands';

const none = { positions: new Float32Array(0), indices: new Uint32Array(0) }, RED: Rgb = [255, 0, 0], BLUE: Rgb = [0, 0, 255];
/** One upright wall of 10 by 10 mm, as two triangles. */
const wall: PartShape = { positions: Float32Array.from([0, 0, 0, 10, 0, 0, 10, 0, 10, 0, 0, 0, 10, 0, 10, 0, 0, 10]), normals: Float32Array.from(Array.from({ length: 6 }, () => [0, -1, 0]).flat()), indices: Uint32Array.from([0, 1, 2, 3, 4, 5]), cut: none };
/** Area by color. */
function areas({ positions: p, colours: c, indices: x }: PartShape): Record<string, number> {
  const out: Record<string, number> = {};
  for (let t = 0; t < x.length; t += 3) { const [a, b, d] = [0, 1, 2].map((k) => 3 * x[t + k]!) as [number, number, number], ux = p[b]! - p[a]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vz = p[d + 2]! - p[a + 2]!, key = [...c!.slice(a, a + 3)].join(); out[key] = (out[key] ?? 0) + (ux * vz - uz * vx) / 2; }
  return out;
}

describe('places in colors on a part', () => {
  it('cuts large triangles where a place begins and ends, and keeps the whole of the surface the same way round', () => {
    const a = areas(inPlaces(wall, [{ lo: [-Infinity, -Infinity, 2], hi: [Infinity, Infinity, 5], color: RED }], BLUE));
    expect(a['255,0,0']).toBeCloseTo(30, 3);
    expect(a['0,0,255']).toBeCloseTo(70, 3);
    const box = areas(inPlaces(wall, [{ lo: [1, -1, 1], hi: [3, 1, 4], color: RED }], BLUE));
    expect(box['255,0,0']).toBeCloseTo(6, 3);
    expect(box['0,0,255']).toBeCloseTo(94, 3);
  });
  it('leaves a part alone that no place touches, also one that only lies beside it', () => {
    expect(areas(inPlaces(wall, [{ lo: [10, -1, 0], hi: [20, 1, 10], color: RED }], BLUE))).toEqual({ '0,0,255': 100 });
  });
  it('gives the first place the point where two overlap', () => {
    const z = (from: number, to: number, color: Rgb) => ({ lo: [-Infinity, -Infinity, from] as const, hi: [Infinity, Infinity, to] as const, color });
    const a = areas(inPlaces(wall, [z(0, 6, RED), z(4, 10, BLUE)], [1, 2, 3]));
    expect(a['255,0,0']).toBeCloseTo(60, 3);
    expect(a['0,0,255']).toBeCloseTo(40, 3);
  });
  it('shows thin layers at one end of the colors and thick ones at the other', () => {
    const { places } = layerBands((z) => (z < 5 ? 0.28 : 0.08), 10, -3, { min: 0.08, max: 0.28 });
    expect(places).toHaveLength(2);
    expect(places[0]!.color).toEqual(rampAt(1));
    expect(places[1]!.color).toEqual(rampAt(0));
    expect(places[0]!.hi[2]).toBeCloseTo(2, 5);
    const even = layerBands(() => 0.2, 10, 0, { min: 0.08, max: 0.28 });
    expect(even.places).toHaveLength(1);
    expect(even.places[0]).toMatchObject({ lo: [-Infinity, -Infinity, -Infinity], hi: [Infinity, Infinity, Infinity] });
  });
});

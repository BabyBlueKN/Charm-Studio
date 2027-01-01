import { describe, expect, it, vi } from 'vitest';
import { mat4, type Vec3 } from '@charm-studio/core';
import { transformToMatrix } from '@charm-studio/document';

vi.mock('../printing/printing', () => ({ runPrinting: vi.fn() }));
vi.mock('../state/app', () => ({ docStore: {}, kernel: {}, resultsAreCurrent: () => true, useApp: { getState: () => ({}) } }));
vi.mock('../split/model', () => ({ LANES: 1 }));
vi.mock('./designShapes', () => ({ designParts: () => ({ nodes: [], left: [] }) }));
const { laidTransform } = await import('./designLay');

describe('a part of a design that is laid on another side', () => {
  it('stands on the plate with that side, over the middle it had', () => {
    // A slab of 4 by 20 by 30 mm whose corner is its origin, away from the middle of the plate.
    const t = { position: [50, -20, 0] as Vec3, rotation: [0, 0, 0] as Vec3, mirror: [false, false, false] as [boolean, boolean, boolean] }, corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec3 => [k & 1 ? 4 : 0, k & 2 ? 20 : 0, k & 4 ? 30 : 0]);
    const box = (of: Vec3[]) => [0, 1, 2].map((k) => { const v = of.map((p) => p[k]!); return [Math.min(...v), Math.max(...v)].map((n) => Math.round(n * 1000) / 1000 + 0); });
    const world = corners.map((p): Vec3 => [p[0] + 50, p[1] - 20, p[2]]), next = laidTransform(t, [1, 0, 0], Float32Array.from(world.flat())), m = transformToMatrix(next);
    const [x, y, z] = box(corners.map((p) => mat4.transformPoint(m, p)));
    expect(z).toEqual([0, 4]);
    expect([(x![0]! + x![1]!) / 2, (y![0]! + y![1]!) / 2]).toEqual([52, -10]);
    expect(x![1]! - x![0]!).toBeCloseTo(30, 3);
  });
});

import { describe, expect, it } from 'vitest';
import { drawPart } from './MeshPicture';

/** A 10 mm cube, outward faces counter-clockwise. */
const cube = {
  positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10]),
  indices: new Uint32Array([4, 5, 6, 4, 6, 7, 0, 2, 1, 0, 3, 2, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]),
};

describe('part picture', () => {
  it('draws the sides that face the viewer, in the middle, with the top the lightest', () => {
    const w = 110, h = 75;
    const d = drawPart(cube, '#6080a0', w, h);
    const shades = new Map<number, number>();
    let x0 = w, x1 = 0;
    for (let i = 0; i < w * h; i++) {
      if (!d[i * 4 + 3]) continue;
      shades.set(d[i * 4]!, (shades.get(d[i * 4]!) ?? 0) + 1);
      x0 = Math.min(x0, i % w);
      x1 = Math.max(x1, i % w);
    }
    expect(shades.size).toBe(3);
    const top = d[(Math.round(h * 0.3) * w + w / 2) * 4]!;
    expect(top).toBe(Math.max(...shades.keys()));
    expect(Math.abs(x0 - (w - 1 - x1))).toBeLessThanOrEqual(1);
  });

  it('draws nothing for an empty mesh', () => {
    expect(drawPart({ positions: new Float32Array(), indices: new Uint32Array() }, '#000000', 4, 4).every((v) => v === 0)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { excludedRects, placePrimeTower, pointsRect, sharedBed } from '../src';

const bed = { x0: 0, y0: 0, x1: 256, y1: 256 };

describe('prime tower placement', () => {
  it('uses the printer default when it is free, pulled back inside the plate', () => {
    // A1: default_wipe_tower_pos 0.0x1.0 → back-left corner.
    expect(placePrimeTower({ bed, excluded: [], parts: [], size: { w: 60, d: 60 }, margin: 6, preferred: [0, 256] })).toEqual([6, 190]);
  });
  it('moves clear of parts, staying as close to the default as it can', () => {
    const parts = [{ x0: 0, y0: 150, x1: 100, y1: 256 }];
    const p = placePrimeTower({ bed, excluded: [], parts, size: { w: 60, d: 60 }, margin: 6, preferred: [0, 256] })!;
    const r = { x0: p[0] - 6, y0: p[1] - 6, x1: p[0] + 66, y1: p[1] + 66 };
    expect(r.x0 >= 100 || r.y1 <= 150).toBe(true);
    expect(r.x0).toBeGreaterThanOrEqual(0);
    expect(r.y1).toBeLessThanOrEqual(256);
  });
  it('avoids excluded areas and reports a full plate', () => {
    const ex = excludedRects(['0x0', '18x0', '18x28', '0x28']);
    expect(ex).toEqual([{ x0: 0, y0: 0, x1: 18, y1: 28 }]);
    const p = placePrimeTower({ bed, excluded: ex, parts: [], size: { w: 60, d: 60 }, margin: 6, preferred: [0, 0] })!;
    expect(p[0] - 6 >= 18 || p[1] - 6 >= 28).toBe(true);
    expect(placePrimeTower({ bed, excluded: [], parts: [{ x0: 0, y0: 0, x1: 256, y1: 256 }], size: { w: 60, d: 60 }, margin: 6, preferred: [0, 0] })).toBeNull();
  });
  it('reads Bambu point lists and the area both X2D nozzles reach', () => {
    expect(pointsRect(['0x0', '256x0', '256x256', '0x256 '])).toEqual(bed);
    expect(sharedBed(['0x0', '256x0', '256x256', '0x256'], ['0x0,256x0,256x256,0x256', '20.5x0,256x0,256x256,20.5x256'])).toEqual({ x0: 20.5, y0: 0, x1: 256, y1: 256 });
  });
});

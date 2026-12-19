import { beforeAll, expect, it } from 'vitest';
import { makeCompound, type Shape3D } from 'replicad';
import type { PolyFace } from '@charm-studio/contours';
import { setupOCCT } from './helpers';
import { seatDisplay, seatRemoved, withSeat } from '../src/occt/seat';
import type { MeshData } from '../src/types';

beforeAll(setupOCCT);

// The WedgeLock seat is cached at the origin and moved into place (it follows the balance point). It must
// match a seat cut at the real position: removed volume, and the display walls vertex by vertex.
it.each(['V7', 'V7.1'] as const)('the cached, moved %s seat matches a seat cut in place', (rev) => {
  const tess = (s: Shape3D): MeshData => {
    const m = s.mesh({ tolerance: 0.05, angularTolerance: 0.3 });
    return { positions: Float32Array.from(m.vertices), normals: Float32Array.from(m.normals), indices: Uint32Array.from(m.triangles),
      faceGroups: Uint32Array.from(m.faceGroups.flatMap((g) => [g.start, g.count, g.faceId])), edges: new Float32Array(0) };
  };
  const rear: PolyFace[] = [{ outer: [[-30, -30, 0], [-30, 30, 0], [30, 30, 0], [30, -30, 0]], holes: [] }];
  for (const [x, y] of [[0, 0], [3.25, -1.75], [-12.5, 7.125]] as const) {
    const fresh = withSeat(rev, 15, x, y, (s) => s.removed);
    expect(seatRemoved(rev, 15)).toBeCloseTo(fresh, 6);
    const cached = seatDisplay(rev, 15, rear, x, y, tess, 'k');
    const inPlace = withSeat(rev, 15, x, y, (s) => {
      const patch = makeCompound(s.walls.map((f) => f.clone())) as Shape3D;
      try { return tess(patch); } finally { patch.delete(); }
    });
    // The walls are appended after the rear face's own triangles.
    const n = inPlace.positions.length;
    const tail = cached.positions.slice(cached.positions.length - n);
    expect(tail.length).toBe(n);
    let worst = 0;
    for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(tail[i]! - inPlace.positions[i]!));
    expect(worst).toBeLessThan(1e-4);
    expect(cached.indices.length).toBeGreaterThan(inPlace.indices.length);
  }
});

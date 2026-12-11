/**
 * Handle recess placement (1.1.5): the search's filters are built from a simplified stand-in for the
 * backing, which must never change the chosen pose. Checked against the pre-1.1.5 search, which
 * shrank the backing itself, on detailed outlines and with non-default recess sizes.
 */
import { describe, expect, it } from 'vitest';
import { bounds, centroid, cookieShape, offset, placeRecess, pointInRing, recessFits, type RecessPose, type RecessSpec, type Region, type Vec2 } from '../src/index';

/** The search as it was before 1.1.5 (filters from the full backing), kept as the reference. */
function referencePlaceRecess(backing: Region[], contact: Region[], spec: RecessSpec): RecessPose | null {
  const cb = centroid(backing);
  if (!cb) return null;
  const cc = centroid(contact) ?? cb;
  const start: Vec2 = [(cb[0] + cc[0]) / 2, (cb[1] + cc[1]) / 2];
  const W = spec.widthMm + 2 * spec.marginMm, L = spec.lengthMm + 2 * spec.marginMm;
  const arc = 0.05, slack = arc + 0.01;
  const possible = offset(backing, -(Math.min(W, L) / 2 - slack), arc);
  if (!possible.length) return null;
  const certain = offset(backing, -(Math.hypot(W, L) / 2 + slack), arc);
  const inside = (rs: Region[], c: Vec2) => rs.some((g) => pointInRing(c, g.outer) && !g.holes.some((h) => pointInRing(c, h)));
  const pb = bounds(possible)!;
  const far = Math.max(...[pb.min, pb.max, [pb.min[0], pb.max[1]], [pb.max[0], pb.min[1]]].map((q) => Math.hypot(q[0]! - start[0], q[1]! - start[1])));
  const near = start[0] >= pb.min[0] && start[0] <= pb.max[0] && start[1] >= pb.min[1] && start[1] <= pb.max[1] ? 0 : Math.hypot(Math.max(pb.min[0] - start[0], 0, start[0] - pb.max[0]), Math.max(pb.min[1] - start[1], 0, start[1] - pb.max[1]));
  const step = 0.5;
  for (let r = Math.floor(near / step) * step; r <= far + step; r += step) {
    const n = r === 0 ? 1 : Math.max(8, Math.ceil((2 * Math.PI * r) / step));
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n;
      const center: Vec2 = [start[0] + r * Math.cos(t), start[1] + r * Math.sin(t)];
      if (!inside(possible, center)) continue;
      if (inside(certain, center)) return { center, angleDeg: 0 };
      for (const angleDeg of [0, 15, 30, 45, 60, 75]) if (recessFits(backing, { center, angleDeg }, spec)) return { center, angleDeg };
    }
  }
  return null;
}

/** A shape's outline with a fine 0.15 mm wobble: thousands of points, like a script name's backing. */
function wobbly(rs: Region[], amp: number): Region[] {
  const ring = (r: Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
      for (let k = 0; k < n; k++) {
        const t = k / n, j = out.length;
        out.push([a[0] + (b[0] - a[0]) * t + amp * Math.sin(j * 1.7), a[1] + (b[1] - a[1]) * t + amp * Math.cos(j * 2.3)]);
      }
    }
    return out;
  };
  return rs.map((g) => ({ outer: ring(g.outer), holes: g.holes.map(ring) }));
}

const v3: RecessSpec = { widthMm: 15, lengthMm: 15, depthMm: 2, marginMm: 2 };
const wide: RecessSpec = { widthMm: 22, lengthMm: 12, depthMm: 1.6, marginMm: 1.5 };

describe('placeRecess', () => {
  const cases: [string, Region[], RecessSpec][] = [
    ['heart, V3 socket', cookieShape('heart', 60, 55), v3],
    ['gingerbread, wide recess', cookieShape('gingerbread', 55, 65), wide],
    ['star, V3 socket', cookieShape('star', 60, 60), v3],
    ['wobbly cloud, V3 socket', wobbly(cookieShape('cloud', 70, 50), 0.15), v3],
    ['wobbly gingerbread, wide recess', wobbly(cookieShape('gingerbread', 55, 65), 0.15), wide],
    ['wobbly star, too small for the recess', wobbly(cookieShape('star', 30, 30), 0.15), v3],
  ];
  for (const [name, backing, spec] of cases)
    it(`chooses the same pose as the full-outline search: ${name}`, () => {
      // An off-centre contact moves the search start away from the backing's centre.
      const b = bounds(backing)!;
      const contact: Region[] = [{ outer: [[b.min[0], b.min[1]], [b.min[0] + 8, b.min[1]], [b.min[0] + 8, b.min[1] + 8], [b.min[0], b.min[1] + 8]], holes: [] }];
      const ref = referencePlaceRecess(backing, contact, spec);
      const got = placeRecess(backing, contact, spec);
      expect(got).toEqual(ref);
      if (got) expect(recessFits(backing, got, spec)).toBe(true);
    });
});

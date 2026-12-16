import { expect, it } from 'vitest';
import { polyMesh } from '../src/occt/meshFaces';

/** The ears of the lock can leave a lip face with four corners, one pointing inward (review, 2026-12-16). */
it.each([0, 1, 2, 3])('a quad with an inward corner gets no folded triangle (corner %i)', (turn) => {
  const q: [number, number, number][] = [[0, 0, 0], [4, 0, 0], [1, 1, 0], [0, 4, 0]];
  const m = polyMesh([{ outer: [...q.slice(turn), ...q.slice(0, turn)], holes: [] }]);
  const p = m.positions, areas: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t]! * 3, m.indices[t + 1]! * 3, m.indices[t + 2]! * 3];
    areas.push(((p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!)) / 2);
  }
  expect(areas).toHaveLength(2);
  for (const a of areas) expect(a).toBeCloseTo(2, 6);
});

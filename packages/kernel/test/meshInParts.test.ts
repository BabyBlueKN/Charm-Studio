/** The triangles of a body with very many faces are made some at a time: the same skin, closed. */
import { beforeAll, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { cookieShape } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type StampNode } from '@charm-studio/document';
import { countFaces } from '../src/occt/bounds';
import { joined, volumeOf } from '../src/occt/joining';
import { meshInParts } from '../src/occt/meshInParts';
import { buildPrimitive } from '../src/occt/primitives';
import { buildStampNode } from '../src/occt/stampNodes';
import { loadHandleSize } from '../src/occt/twistLockParts';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

/** Edges without exactly one neighbour the other way round, and the volume inside. */
function skin(m: { vertices: ArrayLike<number>; triangles: ArrayLike<number> }) {
  const at = (i: number) => [0, 1, 2].map((k) => m.vertices[3 * i + k]!), name = (i: number) => at(i).map((v) => Math.round(v * 1e4)).join();
  const open = new Map<string, number>();
  let volume = 0;
  for (let t = 0; t < m.triangles.length; t += 3) {
    const c = [0, 1, 2].map((k) => m.triangles[t + k]!), [p, q, r] = c.map(at) as [number[], number[], number[]], n = c.map(name);
    volume += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) - p[1]! * (q[0]! * r[2]! - q[2]! * r[0]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
    if (new Set(n).size < 3) continue;
    n.forEach((a, k) => { const b = n[(k + 1) % 3]!, [key, way] = a < b ? [`${a}|${b}`, 1] : [`${b}|${a}`, -1]; open.set(key, (open.get(key) ?? 0) + way); });
  }
  return { open: [...open.values()].filter((v) => v).length, volume };
}

it('a piece of a stamp with its round handle hole, some faces at a time', async () => {
  const s = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(s, { name: 'Heart', artwork: { source: null, detail: cookieShape('heart', 40, 37), silhouette: cookieShape('heart', 60, 55.5) } });
  const n = s.project.nodes[stampId] as StampNode;
  await loadHandleSize(n);
  // Each time from the start: OCCT keeps the triangles of a face, also in a copy.
  const made = () => {
    const b = buildStampNode(n), whole = (b.shape ?? b.makeShape!()) as Shape3D;
    return joined(whole, buildPrimitive('box', { width: 100, depth: 200, height: 40 }).translate([51, 0, -5]) as Shape3D, 'common');
  };
  const options = { tolerance: 0.01, angularTolerance: 0.1 }, once = made(), ref = skin(once.mesh(options));
  expect(once.faces.some((f) => f.geomType !== 'PLANE')).toBe(true);
  expect(ref.open).toBe(0);
  for (const atOnce of [7, 300]) {
    const piece = made(), m = meshInParts(piece, options, atOnce), now = skin(m);
    expect(now.open).toBe(0);
    expect(now.volume).toBeCloseTo(ref.volume, 3);
    expect(Math.abs(now.volume - volumeOf(piece))).toBeLessThan(1);
    expect(m.faceGroups).toHaveLength(countFaces(piece.wrapped));
    expect(m.normals).toHaveLength(m.vertices.length);
  }
});

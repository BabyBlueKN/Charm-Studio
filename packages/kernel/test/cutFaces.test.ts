/** A stamp is cut straight on its flat faces: the same solid as OCCT makes, closed on the screen too, also when it is turned. */
import { beforeAll, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { cookieShape, type P3, type PolyFace } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type Axis, type NodeId } from '@charm-studio/document';
import { facesClose, keepInside } from '../src/occt/cutFaces';
import { Evaluator } from '../src/occt/evaluator';
import { isSound, joined, volumeOf } from '../src/occt/joining';
import { polyVolume } from '../src/occt/meshFaces';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

/** Sides without a partner in single precision, as they are saved and drawn, and the volume inside. */
function skin(m: { positions: Float32Array; indices: Uint32Array }) {
  const at = (i: number) => [0, 1, 2].map((k) => m.positions[3 * i + k]! + 0), open = new Map<string, number>();
  let volume = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => at(m.indices[t + k]!)) as [number[], number[], number[]];
    volume += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) - p[1]! * (q[0]! * r[2]! - q[2]! * r[0]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
    [p, q, r].map(String).forEach((a, k, n) => {
      const b = n[(k + 1) % 3]!, key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (a !== b) open.set(key, (open.get(key) ?? 0) + (a < b ? 1 : -1));
    });
  }
  return { open: [...open.values()].filter(Boolean).length, volume };
}

let gen = 0;
type Entry = { faces?: PolyFace[]; hollow?: unknown; lazy?: unknown; shape: Shape3D };
for (const [how, rotation, mirror] of [['flat on the plate', [0, 0, 0], false], ['turned and mirrored', [20, 35, 10], true]] as const) it(`a stamp with its handle seat, ${how}`, async () => {
  const s = new DocumentStore(createProject()), ev = new Evaluator();
  const { stampId } = commands.addCookieSet(s, { name: 'Heart', artwork: { source: null, detail: cookieShape('heart', 40, 37), silhouette: cookieShape('heart', 60, 55.5) } });
  commands.setTransform(s, stampId, { rotation: [...rotation], mirror: [mirror, false, false] });
  const solve = async () => {
    const r = await ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
    return (id: NodeId) => r.results.find((x) => x.id === id)!;
  };
  const entry = (key: string) => (ev as unknown as { shapes: { get(k: string): Entry } }).shapes.get(key);
  const cut = async (id: NodeId, axis: Axis, share: number) => {
    const was = (await solve())(id), b = was.bounds!, pieceIds = commands.cutStraight(s, id, axis, b.min[axis] + share * (b.max[axis] - b.min[axis]), b);
    expect(await ev.canCut({ nodes: s.project.nodes, partId: id, pieceIds })).toBe(true);
    const get = await solve(), parts = pieceIds.map(get);
    expect(parts[0]!.volume! + parts[1]!.volume!).toBeCloseTo(was.volume!, 3);
    parts.forEach(({ geomKey, mesh, volume }, k) => {
      const e = entry(geomKey!);
      expect(e.faces && e.lazy).toBeTruthy();
      const drawn = skin(mesh!);
      expect(drawn.open).toBe(0);
      // The round walls of the seat are drawn with flat triangles.
      expect(Math.abs(drawn.volume - volume!)).toBeLessThan(e.hollow ? 2 : 0.01);
      expect(isSound(e.shape)).toBe(true);
      expect(volumeOf(e.shape)).toBeCloseTo(volume!, 3);
      // OCCT cuts the whole solid to the same size.
      const group = s.project.nodes[pieceIds[k]!]!, [part, keep] = (group.kind === 'group' ? group.childIds : []).map((c) => s.project.nodes[c]!);
      if (id !== stampId || rotation[0] || keep?.kind !== 'primitive') return;
      const whole = (entry(get(part!.id).geomKey!).shape.clone() as Shape3D).translate([...part!.transform.position]) as Shape3D, box = buildPrimitive('box', keep.params).translate([...keep.transform.position]) as Shape3D, slow = joined(whole, box, 'common');
      expect(volumeOf(slow)).toBeCloseTo(volume!, 3);
      for (const x of [whole, box, slow]) x.delete();
    });
    return pieceIds;
  };
  const [, right] = await cut(stampId, 0, 0.5);
  if (mirror) commands.setTransform(s, right, { rotation: [0, 50, 15] });
  const [front] = await cut(right, 1, 0.45);
  await cut(front, 2, 0.4);
}, 240_000);

it('cuts through corners, along faces and through holes', () => {
  // A square tube, 10 wide with a hole of 4, 6 high.
  const ring = (r: number, z: number): P3[] => [[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]];
  const wall = (r: number, inside: boolean): PolyFace[] => [0, 1, 2, 3].map((i) => {
    const [a, b, c, d] = [ring(r, 0)[i]!, ring(r, 0)[(i + 1) % 4]!, ring(r, 6)[(i + 1) % 4]!, ring(r, 6)[i]!];
    return { outer: inside ? [d, c, b, a] : [a, b, c, d], holes: [] };
  });
  const tube: PolyFace[] = [...wall(5, false), ...wall(2, true), { outer: ring(5, 6), holes: [ring(2, 6).reverse()] }, { outer: ring(5, 0).reverse(), holes: [ring(2, 0)] }];
  expect(facesClose(tube)).toBe(true);
  expect(facesClose(tube.slice(1))).toBe(false);
  const total = polyVolume(tube), root = Math.SQRT1_2;
  const planes: [string, P3, number, number][] = [
    ['beside the hole', [1, 0, 0], 3, 6 * (8 * 10 - 16)], ['through the hole', [1, 0, 0], 0, total / 2], ['along the wall of the hole', [1, 0, 0], 2, 6 * (7 * 10 - 16)],
    ['level', [0, 0, 1], 2, total / 3], ['through the corners', [root, root, 0], 0, total / 2],
  ];
  for (const [what, n, d, volume] of planes) {
    const a = keepInside(tube, { n, d })!, b = keepInside(tube, { n: n.map((v) => -v) as P3, d: -d })!;
    expect(polyVolume(a), what).toBeCloseTo(volume, 6);
    expect(polyVolume(a) + polyVolume(b), what).toBeCloseTo(total, 6);
    expect(facesClose(a) && facesClose(b), what).toBe(true);
  }
  expect(keepInside(tube, { n: [1, 0, 0], d: 5 })).toBe(tube);
  expect(keepInside(tube, { n: [1, 0, 0], d: -5 })).toEqual([]);
});

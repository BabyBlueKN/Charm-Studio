/** Which way a thread turns in the file that is printed, when the part or a group above it is mirrored (docs/design/MECHANICAL.md). */
import { beforeAll, expect, it } from 'vitest';
import { boltOf, chosen, commands, createProject, DocumentStore, firstChoice, nutOf, threadShape, type MechanicalPart, type NodeId, type Transform } from '@charm-studio/document';
import type { Vec3 } from '@charm-studio/core';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const at = (x = 0): Transform => ({ position: [x, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] });
const bounds = () => ({ min: [-10, -10, 0] as Vec3, max: [10, 10, 10] as Vec3 });
/** Whole turns for each pitch upward: 1 as on every bolt that is bought, -1 the other way. The points at radius `r` round the line X `cx` are followed. */
function way(v: ArrayLike<number>, r: number, z0: number, pitch: number, cx: number): number {
  const angle = (z: number): number => {
    let a = 0, best = Infinity;
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i]! - cx, d = Math.abs(v[i + 2]! - z) + 20 * Math.max(0, Math.abs(Math.hypot(x, v[i + 1]!) - r) - 0.01);
      if (d < best) { best = d; a = Math.atan2(v[i + 1]!, x); }
    }
    return a;
  };
  let sum = 0;
  for (let k = 0; k < 10; k++) { const d = angle(z0 + ((k + 1) * pitch) / 10) - angle(z0 + (k * pitch) / 10); sum += Math.atan2(Math.sin(d), Math.cos(d)); }
  return Math.round(sum / (2 * Math.PI));
}
const ev = new Evaluator();
const file = async (s: DocumentStore, i = 0): Promise<Float32Array> => (await ev.exportMeshes({ nodes: s.project.nodes, rootIds: s.project.rootIds }))[i]!.positions;
function holed(): { s: DocumentStore; id: NodeId } {
  const s = new DocumentStore(createProject()), id = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 10 }, transform: at() });
  commands.addFeature(s, id, { kind: 'hardware', ...chosen(firstChoice('threaded', 'M8'), {}), own: false, point: [0, 0, 10], normal: [0, 0, 1], turnDeg: 0 });
  return { s, id };
}
const HOLE = threadShape(8, 1.25, 0.15).outer;

it('a threaded hole takes an ordinary bolt whichever way its part is mirrored, and twice', async () => {
  const { s, id } = holed();
  expect(way(await file(s), HOLE, 4, 1.25, 0)).toBe(1);
  for (const axis of [0, 1, 2] as const) {
    commands.mirror(s, [id], axis, bounds);
    // Upside down the mouth is at the bottom; the middle of the hole is thread either way.
    expect(way(await file(s), HOLE, 4, 1.25, 0), `after ${axis}`).toBe(1);
  }
}, 200_000);
it.each<[string, MechanicalPart, number]>([['bolt', boltOf('M8', 'hex', { lengthMm: 12, lying: false }), threadShape(8, 1.25, -0.1).outer], ['nut', nutOf('M8', 'hex'), HOLE]])('a %s in a group that is mirrored', async (_, part, r) => {
  const s = new DocumentStore(createProject()), id = commands.addMechanical(s, { part, transform: at() }), other = commands.addPrimitive(s, 'box', { params: { width: 4, depth: 4, height: 4 }, transform: at(30) });
  const g = commands.group(s, [id, other]), z = part.type === 'nut' ? 2 : 10;
  commands.mirror(s, [g], 0, () => ({ min: [-10, -10, 0], max: [10, 10, 20] }));
  expect(s.project.nodes[id]!.transform.mirror).toEqual([false, false, false]);
  expect(way(await file(s), r, z, 1.25, 0)).toBe(1);
  // The part itself turned back: ordinary again, not turned twice.
  commands.setTransform(s, id, { ...s.project.nodes[id]!.transform, mirror: [true, false, false] });
  expect(way(await file(s), r, z, 1.25, 0)).toBe(1);
}, 200_000);
it('says how large a mirrored lying bolt is, as it comes out', async () => {
  const s = new DocumentStore(createProject()), id = commands.addMechanical(s, { part: boltOf('M8', 'hex'), transform: { ...at(), rotation: [0, 0, 37], mirror: [true, false, false] } });
  const b = (await ev.evaluate({ generation: 1, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] })).results.find((x) => x.id === id)!.bounds!, v = await file(s);
  for (let d = 0; d < 3; d++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = d; i < v.length; i += 3) { lo = Math.min(lo, v[i]!); hi = Math.max(hi, v[i]!); }
    expect([b.min[d], b.max[d]]).toEqual([expect.closeTo(lo, 1), expect.closeTo(hi, 1)]);
  }
}, 200_000);

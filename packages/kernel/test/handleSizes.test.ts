import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { makeBox, measureVolume, type Shape3D } from 'replicad';
import { handleSizes, handleSeatMm } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type ProfileRegion } from '@charm-studio/document';
import { setupOCCT } from './helpers';
import { Evaluator } from '../src';
import { buildHandleNode, buildStampNode } from '../src/occt/stampNodes';
import { loadHandleSize } from '../src/occt/twistLockParts';

beforeAll(setupOCCT);
interface Row { size_mm: number; handle_mm3: number; flat_mm3: number; recess_mm3: number }
const audit = JSON.parse(readFileSync('docs/research/v7/sizes-audit.json', 'utf8')) as { sizes: Row[] };
const square = (r: number): ProfileRegion => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]], holes: [] });

it('has every whole size in the range', () => {
  expect(audit.sizes.map((r) => r.size_mm)).toEqual(Array.from({ length: handleSizes.max - handleSizes.min + 1 }, (_, i) => handleSizes.min + i));
});

// Every size: the hole the kernel cuts and both handles have the volume and the size the CadQuery source measured.
it.each(audit.sizes)('$size_mm mm: the hole, the handle and the flat handle match the CAD', async (row) => {
  const d = row.size_mm;
  const set = (hole: boolean) => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Size', hole, handle: true, handleSizeMm: d, artwork: { source: null, detail: [square(18)], silhouette: [square(25)] } });
    const stamp = s.project.nodes[ids.stampId]!, handle = s.project.nodes[ids.handleId!]!;
    if (stamp.kind !== 'stamp' || handle.kind !== 'handle') throw new Error('missing parts');
    return { stamp, handle };
  };
  const { stamp, handle } = set(true), flat = set(false).handle;
  for (const n of [stamp, handle, flat]) await loadHandleSize(n);
  const part = buildStampNode(stamp);
  expect(part.info.recessWidthMm).toBe(d);
  const r = 20;
  expect(4 * r * r * 4 - measureVolume((part.shape as Shape3D).intersect(makeBox([-r, -r, 0], [r, r, 4])))).toBeCloseTo(row.recess_mm3, 1);
  const h = buildHandleNode(handle.settings).shape!, f = buildHandleNode(flat.settings).shape!;
  expect(measureVolume(h)).toBeCloseTo(row.handle_mm3, 0);
  expect(measureVolume(f)).toBeCloseTo(row.flat_mm3, 0);
  const hb = h.boundingBox.bounds, fb = f.boundingBox.bounds;
  expect(hb[0][2]).toBeCloseTo(0, 4);
  expect(fb[0][2]).toBeCloseTo(0, 4);
  expect(fb[1][2]).toBeCloseTo(hb[1][2] - handleSeatMm, 3);
  expect(fb[1][0] - fb[0][0]).toBeCloseTo(d, 2);
});

it('the evaluator loads a size by itself, and the same size is built once for a whole plate', async () => {
  const s = new DocumentStore(createProject());
  commands.addHandles(s, Array.from({ length: 8 }, (_, i) => ({ revision: 'V7.1' as const, sizeMm: 19, at: [i * 25, 0] as const })));
  const ev = new Evaluator();
  const r = await ev.evaluate({ generation: 1, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
  expect(r.results.filter((x) => x.error)).toEqual([]);
  expect(r.timings.built).toBe(1);

  // Saving: each one is the same solid, moved to its own place (also turned and mirrored).
  const ids = s.project.rootIds, nodes = { ...s.project.nodes };
  nodes[ids[3]!] = { ...nodes[ids[3]!]!, transform: { position: [60, 40, 0], rotation: [0, 0, 30], mirror: [true, false, false] } };
  const together = await ev.exportMeshes({ nodes, rootIds: ids });
  expect(together).toHaveLength(8);
  for (const i of [1, 3, 7]) {
    const [alone] = await ev.exportMeshes({ nodes, rootIds: [ids[i]!] }), m = together[i]!;
    const measure = (p: ArrayLike<number>, t: ArrayLike<number>) => {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      let v = 0;
      for (let k = 0; k < p.length; k++) { const a = k % 3; box[a] = Math.min(box[a]!, p[k]!); box[a + 3] = Math.max(box[a + 3]!, p[k]!); }
      for (let k = 0; k < t.length; k += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => [0, 1, 2].map((x) => p[3 * t[k + j]! + x]!)) as [number[], number[], number[]];
        v += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
      }
      return { box, v };
    };
    const x = measure(m.positions, m.indices), y = measure(alone!.positions, alone!.indices);
    // The mesher itself differs by a few triangles with the placement.
    expect(Math.abs(m.indices.length / alone!.indices.length - 1)).toBeLessThan(0.01);
    x.box.forEach((q, k) => expect(q).toBeCloseTo(y.box[k]!, 3));
    expect(x.v).toBeGreaterThan(0);
    expect(x.v).toBeCloseTo(y.v, 1);
  }
});

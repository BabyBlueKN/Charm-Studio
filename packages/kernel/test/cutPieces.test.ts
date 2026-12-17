/**
 * Pieces of a picture that touch after a cut: the stamp is the same solid as before the cut, and
 * pieces of different depths get walls of their own. Checked on the exported STL.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { difference, sliceRegion, union, type CutLine, type Region, type Vec2 } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT, 100_000);

const rect = (x: number, y: number, w: number, h: number): Region => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], holes: [] });
const disc = ([x, y]: Vec2, r: number): Region => ({ outer: Array.from({ length: 48 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24)] as Vec2), holes: [] });
const bar: Region = { outer: [[0, 0], [20, 0], [20, 6], [0, 6]], holes: [] };
const silhouette: Region[] = [{ outer: [[-4, -4], [24, -4], [24, 10], [-4, 10]], holes: [] }];

async function stamp(mode: 'deboss' | 'emboss', detail: Region[], detailHeights?: number[]) {
  const s = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(s, { name: 'A', mode, cutter: false, handle: false, artwork: { detail, silhouette, source: null } });
  if (detailHeights) {
    const design = designFromOutlines(detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5, detailHeights, silhouette });
    expect(commands.setStampDesign(s, stampId, design, { label: 'Depths', generated: { detail, silhouette, detailHeights } })).toEqual([]);
  }
  const ev = new Evaluator(), { nodes } = s.project;
  const r = await ev.evaluate({ generation: 1, nodes, rootIds: [stampId], quality: 'quality', knownMeshKeys: [] });
  const part = r.results.find((n) => n.id === stampId)!;
  expect(part.error).toBeUndefined();
  // The print file is closed: every edge belongs to two triangles, in opposite directions.
  const { bytes } = await ev.exportStl({ nodes, rootIds: [stampId] });
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const edges = new Map<string, number>();
  const at = (o: number) => [0, 4, 8].map((k) => v.getFloat32(o + k, true).toFixed(4)).join(' ');
  for (let o = 84; o < bytes.byteLength; o += 50) {
    const q = [at(o + 12), at(o + 24), at(o + 36)];
    q.forEach((a, k) => {
      const b = q[(k + 1) % 3]!;
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
    });
  }
  const open = [...edges].filter(([e, n]) => n !== 1 || edges.get(e.split('|').reverse().join('|')) !== 1);
  expect(open).toHaveLength(0);
  return { volume: part.volume!, codes: (part.issues ?? []).map((x) => x.code) };
}

describe.each(['deboss', 'emboss'] as const)('%s: a cut piece', (mode) => {
  it('builds the same solid as the whole piece', async () => {
    const half = sliceRegion(bar, [[[7.3, -1], [12.9, 7.7]]]).parts;
    const quarter = [...sliceRegion(half[0]!, [[[-1, 2.1], [30, 3.377]]]).parts, half[1]!];
    const whole = await stamp(mode, [bar]);
    for (const parts of [half, quarter]) {
      const cut = await stamp(mode, parts);
      expect(cut.volume).toBeCloseTo(whole.volume, 1);
      expect(cut.codes).toEqual(whole.codes);
    }
  });

  it('builds when the touching parts have different depths', async () => {
    const { parts } = sliceRegion(bar, [[[7.3, -1], [12.9, 7.7]]]);
    const same = await stamp(mode, parts), step = await stamp(mode, parts, [3, 2]);
    expect(Math.abs(step.volume - same.volume)).toBeGreaterThan(20);
  });

  it('builds a shape with curves and holes that is cut again and again', async () => {
    const shape = difference(union([rect(0, 0, 20, 9), disc([22, 8], 5.5), rect(6, 5, 6, 12)], []), [disc([22, 8], 2), rect(3, 2, 4, 3)]);
    const whole = await stamp(mode, shape);
    let seed = 7;
    const rnd = (a: number, b: number) => a + ((b - a) * (seed = (seed * 1664525 + 1013904223) >>> 0)) / 4294967296;
    for (let k = 0; k < 12; k++) {
      let parts = shape;
      for (let j = 0; j < 3; j++) {
        const a = rnd(0, Math.PI), c: Vec2 = [rnd(3, 24), rnd(2, 12)];
        const line: CutLine = [[c[0] - 40 * Math.cos(a), c[1] - 40 * Math.sin(a)], [c[0] + 40 * Math.cos(a), c[1] + 40 * Math.sin(a)]];
        parts = parts.flatMap((g) => sliceRegion(g, [line]).parts);
      }
      expect(parts.length).toBeGreaterThan(1);
      const cut = await stamp(mode, parts);
      // The cuts round to 1e-4 mm, which can move the walls' slope a little on a tight shape.
      expect(Math.abs(cut.volume - whole.volume) / whole.volume).toBeLessThan(0.002);
      await stamp(mode, parts, parts.map((_, i) => [3, 2.5, 2][i % 3]!));
    }
  }, 120_000);

  it('builds quarters that meet only at the crossing of two cuts', async () => {
    const quarters = sliceRegion(rect(0, 0, 20, 10), [[[10, -1], [10, 11]], [[-1, 5], [21, 5]]]).parts;
    expect(quarters).toHaveLength(4);
    const left = (g: Region) => Math.min(...g.outer.map((p) => p[0])) < 5, low = (g: Region) => Math.min(...g.outer.map((p) => p[1])) < 3;
    const diagonal = quarters.filter((g) => left(g) === low(g));
    expect(diagonal).toHaveLength(2);
    await stamp(mode, diagonal);
    await stamp(mode, quarters, quarters.map((g) => (diagonal.includes(g) ? 2 : 3)));
  });
});

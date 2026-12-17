/**
 * Pieces of a picture that touch after a cut: the stamp is the same solid as before the cut, and
 * pieces of different depths get walls of their own. Checked on the exported STL.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { sliceRegion, type Region } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT, 100_000);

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
});

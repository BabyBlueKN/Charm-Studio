import { beforeAll, expect, it } from 'vitest';
import { getOC, measureVolume, type Shape3D } from 'replicad';
import { debossStamp, designArtwork, rect } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, type StampNode } from '@charm-studio/document';
import { buildPolySolid } from '../src/occt/faceted';
import { polyMesh, registerRelief } from '../src/occt/meshFaces';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

function solidCount(s: Shape3D) {
  const oc = getOC();
  const e = new oc.TopExp_Explorer(s.wrapped as never, oc.TopAbs_ShapeEnum.TopAbs_SOLID as never, oc.TopAbs_ShapeEnum.TopAbs_SHAPE as never);
  let count = 0;
  for (; e.More(); e.Next()) count++;
  e.delete();
  return count;
}

function difference(a: Shape3D, b: Shape3D) {
  const cut = a.cut(b);
  try { return Math.abs(measureVolume(cut)); }
  finally { cut.delete(); }
}

it('joins cached relief and backing exactly across piece edits and history', () => {
  const cache: NonNullable<Parameters<typeof debossStamp>[3]> = { pieces: new Map() };
  const outline = [rect(0, 0, 40, 30)];
  const frame = { outer: rect(2, 2, 28, 28).outer, holes: [rect(5, 5, 25, 25).outer.reverse()] };
  const store = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(store, { name: 'Frame', artwork: { detail: [frame], silhouette: outline, source: null } });
  const base = designFromOutlines([frame], { heightMm: 3, draftDeg: 2, crownMm: 0.5, silhouette: outline });
  const line = (x: number, heightMm = 2, widthMm = 2) => {
    const d = structuredClone(base);
    d.treatments.push({ ...d.treatments[0]!, id: 'line-height', heightMm });
    d.entities.push({
      kind: 'stroke', name: 'Line', id: 'line', treatmentId: 'line-height', cap: 'butt', widthMm,
      path: { id: 'path', closed: false, points: [{ id: 'p0', at: [x, 10] }, { id: 'p1', at: [x, 18] }] },
    });
    return d;
  };
  const apply = (d: typeof base) => {
    const generated = designArtwork(d);
    expect(commands.setStampDesign(store, stampId, d, { generated })).toEqual([]);
  };
  const states: [string, () => void, number?][] = [
    ['initial', () => apply(line(10, 3))],
    ['height', () => apply(line(10))],
    ['move', () => apply(line(11))],
    ['delete', () => apply(base)],
    ['add', () => apply(line(12))],
    ['line width', () => apply(line(12, 2, 3))],
    ['undo', () => store.undo()],
    ['redo', () => store.redo()],
    ['backing', () => {}, 5],
  ];
  for (const [label, edit, backingMm = 4] of states) {
    edit();
    const { detail, detailHeights, silhouette } = (store.project.nodes[stampId] as StampNode).artwork;
    const params = { detailHeights: detailHeights!, backingMm, detailMm: 3, draftDeg: 2, filletMm: 0, backingClearanceMm: 1, mirror: true, recess: null };
    const previous = cache.body;
    const wall = cache.relief?.values().next().value;
    const cached = debossStamp(detail, silhouette, params, cache).solids[0]!.faces;
    const full = debossStamp(detail, silhouette, params).solids[0]!.faces;
    if (previous && backingMm === 4) {
      expect(cache.body!.blocks).toBe(previous.blocks);
      expect(cache.relief!.values().next().value).toBe(wall);
    }
    expect(cached, label).toEqual(full);
    cache.relief!.forEach(registerRelief);
    const mesh = polyMesh(cached), fresh = polyMesh(full);
    const segments = (edges: Float32Array) => Array.from({ length: edges.length / 6 }, (_, i) => edges.slice(i * 6, i * 6 + 6).join()).sort();
    expect({ ...mesh, edges: segments(mesh.edges) }).toEqual({ ...fresh, edges: segments(fresh.edges) });
    const a = buildPolySolid(cached), b = buildPolySolid(full);
    try {
      expect(measureVolume(a)).toBeCloseTo(measureVolume(b), 9);
      expect(a.boundingBox.bounds).toEqual(b.boundingBox.bounds);
      expect(a.faces.length).toBe(b.faces.length);
      expect([solidCount(a), solidCount(b)]).toEqual([1, 1]);
      expect(difference(a, b) + difference(b, a), label).toBeLessThan(1e-6);
    } finally {
      a.delete();
      b.delete();
    }
  }
}, 120_000);

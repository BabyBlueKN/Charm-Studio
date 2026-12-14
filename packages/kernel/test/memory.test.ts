/**
 * Opt-in (MEMORY=1): kernel time and WebAssembly memory across repeated rebuilds of the owner's
 * jumpsuit set, changing one piece's height each time. Lead measurement 2026-12-14 (Node): 29–32 s
 * per build, 2934 MB after the first and 3471 MB after 8 (the 4 GB wasm32 limit crashed the
 * kernel in Chrome after about 25 rebuilds). Baseline for CX-12.
 */
import { beforeAll, expect, it } from 'vitest';
import { buildStampNode, stampParams } from '../src/occt/stampNodes';
import { getOC, measureShapeVolumeProperties } from 'replicad';
import { readFileSync } from 'node:fs';
import { contourDefaults } from '@charm-studio/defaults';
import { debossStamp, defaultContourOptions, designArtwork, thicken, traceRaster } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, type StampNode } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';
import { decodePng } from '../../contours/test/png';

beforeAll(setupOCCT);

it('reuses drafts across height edits and invalidates them when a neighbouring crown moves', () => {
  const box = (x: number) => ({ outer: [[x, 0], [x + 6, 0], [x + 6, 6], [x, 6]] as [number, number][], holes: [] });
  const store = new DocumentStore(createProject());
  const detail = [box(0), box(6.4)];
  const { stampId } = commands.addCookieSet(store, { name: 'Pair', handle: false, artwork: { source: null, detail, silhouette: detail } });
  const stamp = store.project.nodes[stampId] as StampNode;
  const cache: NonNullable<Parameters<typeof debossStamp>[3]> = { pieces: new Map() };
  const params = { ...stampParams(stamp.settings), detailHeights: [3.2, 2.8], mount: null, recess: null };
  debossStamp(detail, detail, params, cache);
  const original = new Set(cache.pieces.values());
  params.detailHeights[0] = 3.7;
  const edited = debossStamp(detail, detail, params, cache);
  expect([...cache.pieces.values()].filter(d => original.has(d))).toHaveLength(1);
  expect(edited).toEqual(debossStamp(detail, detail, params));
  const moved = [box(0), box(6.2)];
  const updated = debossStamp(moved, moved, params, cache);
  expect([...cache.pieces.values()].some(d => original.has(d))).toBe(false);
  expect(updated).toEqual(debossStamp(moved, moved, params));
});

it.runIf(process.env.MEMORY === '1')('kernel memory across jumpsuit rebuilds', async () => {
  const img = decodePng(readFileSync(new URL('../../../fixtures/artwork/jumpsuit-decoded.png', import.meta.url)));
  const art = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 59.1107 } });
  const th = thicken(art.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm: 59.1107 });
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'js', artwork: { detail: th.regions, silhouette: art.silhouette, source: null } });
  const st = () => s.project.nodes[ids.stampId] as StampNode;
  const d = designFromOutlines(st().artwork.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: st().artwork.silhouette });
  const ev = new Evaluator();
  let gen = 0;
  const oc = getOC() as unknown as Record<string, unknown>;
  const heap = () => (oc.wasmMemory as { buffer: ArrayBuffer }).buffer.byteLength;
  const heaps: number[] = [];
  // OCCT full-blank cut at 23abd9a, local bounds followed by volume in mm?.
  const baseline = [
    [-22.1429, -32.3753, 0, 22.2734, 32.5201, 7.1, 10810.598191395515],
    [-22.1517, -32.384, 0, 22.2822, 32.5289, 7.2, 10846.294416294319],
  ];
  const samples: StampNode[] = [];
  function compare(actual: number[], expected: number[]) {
    for (let i = 0; i < 6; i++) expect(Math.abs(actual[i]! - expected[i]!)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(actual[6]! / expected[6]! - 1)).toBeLessThanOrEqual(0.001);
  }
  const size = (e: (typeof d.entities)[number]) => (e.kind === 'stroke' ? 0 : e.outer.segments.length);
  const outline = d.entities.reduce((a, b) => (size(b) > size(a) ? b : a));
  for (let k = 0; k < 8; k++) {
    const x = structuredClone(d);
    const e = x.entities.find((q) => q.id === outline.id)!;
    x.treatments.push({ ...x.treatments[0]!, id: `t${k}`, heightMm: 3 + 0.1 * (k + 1) });
    e.treatmentId = `t${k}`;
    const g = designArtwork(x);
    const issues = commands.setStampDesign(s, ids.stampId, x, { generated: { detail: g.detail, silhouette: g.silhouette, detailHeights: g.detailHeights } });
    const t0 = performance.now();
    const r = await ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] });
    heaps.push(heap());
    console.log('MEM', k, Math.round(performance.now() - t0), 'ms heap', Math.round(heap() / 1e6), 'MB', ev.stats());
    expect(issues).toEqual([]);
    expect(r.results).toHaveLength(3);
    expect(ev.stats()).toEqual({ shapes: 3, meshes: 3 });
    for (const q of r.results) {
      expect(q.error).toBeUndefined();
      expect(q.mesh?.indices.length).toBeGreaterThan(0);
    }
    const stamp = r.results.find(q => q.id === ids.stampId)!;
    if (baseline[k]) {
      samples.push(st());
      compare([...stamp.localBounds!.min, ...stamp.localBounds!.max, stamp.volume!], baseline[k]!);
    }
  }
  ev.reset();
  expect(Math.max(...heaps)).toBeLessThan(1.5e9);
  expect(heaps.at(-1)!).toBeLessThanOrEqual(heaps[0]! * 1.05);

  // Force the exact B-reps separately, outside the eight interactive measurements.
  samples.forEach((sample, k) => {
    const start = performance.now();
    const shape = buildStampNode(sample).shape!;
    try {
      const bounds = shape.boundingBox;
      const props = measureShapeVolumeProperties(shape);
      try {
        const actual = [...bounds.bounds.flat(), props.volume];
        console.log('B-rep', k, actual, Math.round(performance.now() - start), 'ms', Math.round(heap() / 1e6), 'MB');
        compare(actual, baseline[k]!);
      } finally {
        props.delete();
        bounds.delete();
      }
    } finally {
      shape.delete();
    }
  });
  expect(heap()).toBeLessThan(1.5e9);
}, 1_800_000);

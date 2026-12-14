/**
 * Opt-in (MEMORY=1): kernel time and WebAssembly memory across repeated rebuilds of the owner's
 * jumpsuit set, changing one piece's height each time. Lead measurement 2026-12-14 (Node): 29–32 s
 * per build, 2934 MB after the first and 3471 MB after 8 (the 4 GB wasm32 limit crashed the
 * kernel in Chrome after about 25 rebuilds). Baseline for CX-12.
 */
import { beforeAll, it } from 'vitest';
import { getOC } from 'replicad';
import { readFileSync } from 'node:fs';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, designArtwork, thicken, traceRaster } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, type StampNode } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';
import { decodePng } from '../../contours/test/png';

beforeAll(setupOCCT);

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
  const heap = () => Math.round((oc.wasmMemory as { buffer: ArrayBuffer }).buffer.byteLength / 1e6);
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
    console.log('MEM', k, 'issues', issues.length, 'errors', r.results.filter((q) => q.error).map((q) => q.error).join('|') || 'none', Math.round(performance.now() - t0), 'ms heap', heap(), 'MB');
  }
}, 1_800_000);

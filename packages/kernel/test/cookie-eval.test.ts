/** A teddy cookie set through the evaluator, meshing included, rebuilt repeatedly (regression: OCCT crash). */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { defaultContourOptions, importSvgArtwork, thicken } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';
beforeAll(setupOCCT);
it('eval cookie set', async () => {
  const art = importSvgArtwork(readFileSync('fixtures/artwork/teddy-bear.svg', 'utf8'), defaultContourOptions());
  const t = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Teddy', artwork: { detail: t.regions, silhouette: art.silhouette, source: null } });
  const ev = new Evaluator();
  for (let g = 1; g <= 3; g++) {
    if (g > 1) commands.setCutterSettings(s, ids.cutterId!, { heightMm: 20 + g });
    if (g > 1) commands.setStampSettings(s, ids.stampId, { backingMm: 4 + g / 10 });
    const res = await ev.evaluate({ generation: g, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] });
    const [stamp, cutter, handle] = res.results;
    for (const r of res.results) {
      expect(r.error).toBeUndefined();
      expect(r.mesh!.indices.length).toBeGreaterThan(0);
    }
    expect(stamp!.bounds!.max[2] - stamp!.bounds!.min[2]).toBeCloseTo(g > 1 ? 4 + g / 10 + 3 : 7, 6);
    expect(cutter!.bounds!.max[2] - cutter!.bounds!.min[2]).toBeCloseTo(g > 1 ? 20 + g : 17, 6);
    expect(cutter!.info!.clearanceMm).toBeGreaterThanOrEqual(0.35);
    expect(handle!.bounds!.min[2]).toBeCloseTo(0, 6);
  }
}, 600000);

/**
 * Opt-in (MEMORY=1, ~45 s): the owner's jumpsuit stamp with the V7 recess built locally (CX-12,
 * `occt/seat.ts`) is a valid OCCT solid and exports a watertight STL. Lead review 2026-12-14:
 * the earlier boolean cut gave the same volume (10775.025 mm³) but failed BRepCheck. The STL comes
 * from the exact planar faces (no re-tessellation) and must be watertight with no zero-area triangles.
 */
import { beforeAll, expect, it } from 'vitest';
import { getOC, measureShapeVolumeProperties, type Shape3D } from 'replicad';
import { readFileSync } from 'node:fs';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, thicken, traceRaster } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type StampNode } from '@charm-studio/document';
import { buildStampNode } from '../src/occt/stampNodes';
import { Evaluator } from '../src/occt/evaluator';
import { auditStl } from './accuracyMesh';
import { setupOCCT } from './helpers';
import { decodePng } from '../../contours/test/png';

beforeAll(setupOCCT);

it.runIf(process.env.MEMORY === '1')('builds the jumpsuit V7 stamp as a valid solid with a watertight export', async () => {
  const img = decodePng(readFileSync(new URL('../../../fixtures/artwork/jumpsuit-decoded.png', import.meta.url)));
  const art = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 59.1107 } });
  const th = thicken(art.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm: 59.1107 });
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Jumpsuit', artwork: { detail: th.regions, silhouette: art.silhouette, source: null } });
  const b = buildStampNode(s.project.nodes[ids.stampId] as StampNode);
  expect(b.info.recessX).toBeDefined();
  const shape = (b.shape ?? b.makeShape!()) as Shape3D;
  const check = new (getOC().BRepCheck_Analyzer)(shape.wrapped as never, true, false, false);
  expect(check.IsValid()).toBe(true);
  check.delete();
  const vp = measureShapeVolumeProperties(shape);
  expect(vp.volume).toBeCloseTo(10775.025, 2);
  vp.delete();
  const t0 = performance.now();
  const stl = await new Evaluator().exportStl({ nodes: s.project.nodes, rootIds: [ids.stampId] });
  const exportMs = performance.now() - t0;
  console.log(`jumpsuit stamp STL: ${Math.round(exportMs)} ms, ${stl.triangles} triangles`);
  const audit = auditStl(stl.bytes, shape);
  expect(audit).toMatchObject({ badEdges: 0, badVertices: 0, degenerate: 0, reversed: 0, positive: true });
  // Faceted export (exact planar faces, lead 2026-12-14): 2.5-2.8 s here, was ~40 s through OCCT tessellation.
  expect(exportMs).toBeLessThan(10_000);
}, 600_000);

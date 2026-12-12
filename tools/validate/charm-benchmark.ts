/** Native-size R21 crown reference. Already in stamp coordinates. Do not mirror or re-fit it. */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { contourDefaults } from '@webcad/defaults';
import { defaultCutterSettings } from '@webcad/document';
import { bounds, importSvg, silhouetteCutter } from '@webcad/contours';
import { buildPolySolid } from '../../packages/kernel/src/occt/faceted';
import { setupOCCT } from '../../packages/kernel/test/helpers';

const source = 'reference/charm-cookie-cutter/R23.3-P1/Reference/R21_Artwork/artwork/R21_BOY_75_crown.svg';
const svg = readFileSync(source, 'utf8');
assert.match(svg, /mirrored stamp face/);
const start = performance.now();
// Separate the gold crown from pale backing by luminance. Keep both in the same SVG frame.
const art = importSvg(svg, { flatteningMm: contourDefaults.svgFlatteningMm, threshold: 200,
  limits: contourDefaults.limits, targetLongestMm: null, invert: false, removeBackground: false });
assert.ok(art.physicalSize && art.detail.length > 1);
const b = bounds(art.silhouette)!;
const height = b.max[1] - b.min[1];
console.log({ height, width: b.max[0] - b.min[0], regions: art.detail.length, readMs: performance.now() - start });
assert.ok(Math.abs(height - 75) < 0.01);
const result = silhouetteCutter(art.silhouette, defaultCutterSettings());
console.log({ clearance: result.clearanceMeasuredMm, size: result.sizeMm, issues: result.issues });
assert.ok(result.clearanceMeasuredMm >= 0.35 && result.clearanceMeasuredMm <= 0.36);
assert.equal(result.solids.length, 1);
await setupOCCT();
const solid = buildPolySolid(result.solids[0]!.faces);
const analyzer = new (getOC().BRepCheck_Analyzer)(solid.wrapped as never, true, false, false);
try {
  assert.ok(analyzer.IsValid());
  console.log({ volume: measureVolume(solid), totalMs: performance.now() - start });
} finally {
  analyzer.delete();
  solid.delete();
}

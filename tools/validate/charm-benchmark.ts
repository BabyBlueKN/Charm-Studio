/** Native-size R21 crown reference. Already in stamp coordinates. Do not mirror or re-fit it. */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { getOC, measureVolume } from 'replicad';
import { writeBinaryStl } from '@charm-studio/io';
import { weldMesh } from '../../packages/kernel/src/meshClean';
import { contourDefaults, modelingDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings } from '@charm-studio/document';
import { bounds, importSvg, silhouetteCutter } from '@charm-studio/contours';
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
assert.ok(Math.abs(result.sizeMm.width - (b.max[0] - b.min[0] + 12.7)) <= 0.01);
assert.ok(Math.abs(result.sizeMm.depth - (height + 12.7)) <= 0.01);
// Only the cutting face and back can be horizontal.
for (const { outer } of result.solids[0]!.faces) {
  if (outer.every((p) => p[2] === outer[0]![2])) {
    assert.ok(outer[0]![2] === 0 || outer[0]![2] === 15);
    assert.ok(outer.length > 3);
  }
}
// Compare intermediate face sections with the perpendicular distance to the bore.
const bore = result.inner[0]!.outer;
for (const z of [2.51, 2.875, 3.25, 3.625, 3.99, 4.01, 6.75, 9.5, 12.25, 14.99]) {
  const nominal = z < 4 ? 2 + 4*(4-z)/1.5 : 2 - 1.25*(z-4)/11;
  const samples = [];
  for (const { outer } of result.solids[0]!.faces) {
    if (outer.length !== 3) continue;
    for (let i = 0; i < 3; i++) {
      const a = outer[i]!, b = outer[(i+1)%3]!;
      if (!(a[2] < z && z < b[2])) continue;
      const t = (z-a[2])/(b[2]-a[2]);
      const x = a[0] + (b[0]-a[0])*t, y = a[1] + (b[1]-a[1])*t;
      let best = Infinity;
      for (let j = 0; j < bore.length; j++) {
        const p = bore[j]!, q = bore[(j+1)%bore.length]!;
        const u = q[0]-p[0], v = q[1]-p[1];
        const k = Math.max(0, Math.min(1, ((x-p[0])*u+(y-p[1])*v)/(u*u+v*v)));
        best = Math.min(best, (x-p[0]-k*u)**2 + (y-p[1]-k*v)**2);
      }
      samples.push(Math.sqrt(best));
    }
  }
  const error = Math.max(...samples.map((x) => Math.abs(x - nominal)));
  console.log({ z, nominal, error, samples: samples.length });
  assert.ok(samples.length > 0 && error <= 0.01, 'Radial section failed at Z=' + z);
}
await setupOCCT();
const solid = buildPolySolid(result.solids[0]!.faces);
const analyzer = new (getOC().BRepCheck_Analyzer)(solid.wrapped as never, true, false, false);
try {
  assert.ok(analyzer.IsValid());
  console.log({ volume: measureVolume(solid), totalMs: performance.now() - start });
  const mesh = solid.mesh(modelingDefaults.exportTessellation);
  const welded = weldMesh(new Float32Array(mesh.vertices), new Uint32Array(mesh.triangles));
  const dir = 'tools/validate/out';
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + '/crown-cutter.stl', writeBinaryStl([welded]));
  writeFileSync(dir + '/crown-outline.json', JSON.stringify(art.silhouette[0]!.outer));
} finally {
  analyzer.delete();
  solid.delete();
}

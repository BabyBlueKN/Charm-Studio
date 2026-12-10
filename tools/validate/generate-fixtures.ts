/**
 * Writes analytic geometry fixtures exported by the app's real export path (exact OCCT B-rep →
 * manufacturing tessellation → binary STL, and STEP). Expectations are computed from closed-form
 * formulas here, NOT from the kernel's own measurements, so validate.py checks the export independently.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commands, createProject, DocumentStore, type NodeId } from '@webcad/document';
import { Evaluator, initOCCT } from '@webcad/kernel';
import { writeBinaryStl } from '@webcad/io';
import { defaultContourOptions, importSvgArtwork, thicken, traceRaster, type Region } from '@webcad/contours';
import { readFileSync } from 'node:fs';
import { decodePng } from '../../packages/contours/test/png';

const require = createRequire(import.meta.url);
const outDir = join(dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(outDir, { recursive: true });

await initOCCT(require.resolve('replicad-opencascadejs/wasm'));
const ev = new Evaluator();

interface Case {
  name: string;
  file: string;
  kind: 'stl' | 'step' | 'contour';
  expect: Record<string, unknown>;
}
const cases: Case[] = [];
const PI = Math.PI;

async function fixture(
  name: string,
  build: (s: DocumentStore) => NodeId,
  expectBounds: number[][],
  volume: number,
  curved: boolean,
): Promise<void> {
  const s = new DocumentStore(createProject(name));
  const id = build(s);
  const p = s.project;
  // Evaluate first so groups use the same path as the app.
  await ev.evaluate({ generation: Date.now(), nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
  const meshes = await ev.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds, only: [id] });
  writeFileSync(join(outDir, `${name}.stl`), writeBinaryStl(meshes));
  cases.push({
    name: `${name} (STL)`,
    file: `${name}.stl`,
    kind: 'stl',
    expect: { bounds: expectBounds, boundsTol: 0.01, volume, volumeRelTol: curved ? 0.001 : 1e-5, watertight: true, bodies: 1 },
  });
  writeFileSync(join(outDir, `${name}.step`), await ev.exportStep({ nodes: p.nodes, rootIds: p.rootIds, only: [id] }));
  cases.push({
    name: `${name} (STEP)`,
    file: `${name}.step`,
    kind: 'step',
    expect: { bounds: expectBounds, boundsTol: 0.01, volume, volumeRelTol: 1e-5, bodies: 1 },
  });
}

await fixture('box_20', (s) => commands.addPrimitive(s, 'box'), [[-10, -10, 0], [10, 10, 20]], 8000, false);
await fixture(
  'box_37.5x12.25x3.1_offset',
  (s) => commands.addPrimitive(s, 'box', { params: { width: 37.5, depth: 12.25, height: 3.1 }, offset: [50, -20, 1] }),
  [[50 - 18.75, -20 - 6.125, 1], [50 + 18.75, -20 + 6.125, 4.1]],
  37.5 * 12.25 * 3.1,
  false,
);
await fixture('cylinder_r10_h20', (s) => commands.addPrimitive(s, 'cylinder'), [[-10, -10, 0], [10, 10, 20]], PI * 100 * 20, true);
await fixture('sphere_r10', (s) => commands.addPrimitive(s, 'sphere'), [[-10, -10, 0], [10, 10, 20]], (4 / 3) * PI * 1000, true);
await fixture('torus_R10_r3', (s) => commands.addPrimitive(s, 'torus'), [[-13, -13, 0], [13, 13, 6]], 2 * PI * PI * 10 * 9, true);
await fixture(
  'cone_frustum_20_10_15',
  (s) => commands.addPrimitive(s, 'cone', { params: { bottomDiameter: 20, topDiameter: 10, height: 15 } }),
  [[-10, -10, 0], [10, 10, 15]],
  (PI * 15 * (100 + 50 + 25)) / 3,
  true,
);
await fixture(
  'rounded_box_40x15x7_r5',
  (s) => commands.addPrimitive(s, 'roundedBox', { params: { width: 40, depth: 15, height: 7, radius: 5 } }),
  [[-20, -7.5, 0], [20, 7.5, 7]],
  (40 * 15 - (4 - PI) * 25) * 7,
  true,
);
await fixture(
  'tube_d30_w2.4_h12',
  (s) => commands.addPrimitive(s, 'tube', { params: { diameter: 30, wall: 2.4, height: 12 } }),
  [[-15, -15, 0], [15, 15, 12]],
  PI * (15 * 15 - 12.6 * 12.6) * 12,
  true,
);
await fixture(
  'pyramid_24x16x9',
  (s) => commands.addPrimitive(s, 'pyramid', { params: { width: 24, depth: 16, height: 9 } }),
  [[-12, -8, 0], [12, 8, 9]],
  (24 * 16 * 9) / 3,
  false,
);
await fixture(
  'hexagon_d20_h5',
  // Circumscribed diameter 20, first vertex on +X: X spans ±10, Y spans ±10·sin 60°.
  (s) => commands.addPrimitive(s, 'polygon', { params: { sides: 6, diameter: 20, height: 5 } }),
  [[-10, -10 * Math.sin(PI / 3), 0], [10, 10 * Math.sin(PI / 3), 5]],
  3 * 100 * Math.sin(PI / 3) * 5,
  false,
);
await fixture(
  'box_rotated_z90',
  (s) => {
    const id = commands.addPrimitive(s, 'box', { params: { width: 40, depth: 10, height: 6 } });
    commands.setTransform(s, id, { rotation: [0, 0, 90], position: [3, 4, 0] });
    return id;
  },
  [[-2, -16, 0], [8, 24, 6]],
  2400,
  false,
);
await fixture(
  'wedge_mirrored_x',
  (s) => {
    const id = commands.addPrimitive(s, 'wedge', { params: { width: 30, depth: 10, height: 12 } });
    commands.setTransform(s, id, { mirror: [true, false, false] });
    return id;
  },
  [[-15, -5, 0], [15, 5, 12]],
  (30 * 10 * 12) / 2,
  false,
);
await fixture(
  'box_minus_cylinder_hole',
  (s) => {
    const box = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 20, height: 10 } });
    const cyl = commands.addPrimitive(s, 'cylinder', { params: { width: 8, depth: 8, height: 14 }, offset: [5, 0, -2] });
    commands.setRole(s, [cyl], 'hole');
    return commands.group(s, [box, cyl]);
  },
  // Group origin is the mean of child positions when no bounds are given; world placement is unchanged.
  [[-15, -10, 0], [15, 10, 10]],
  30 * 20 * 10 - PI * 16 * 10,
  true,
);

// ---------------------------------------------------------------- Phase 2: imported artwork
// Expectations here are the spec's requirements (65 mm longest side, nothing eroded, no merges, no
// narrowed gaps) and shapely's own measurements of the contour files; nothing comes from the app.
{
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const o = defaultContourOptions();
  const svgArt = importSvgArtwork(readFileSync(join(root, 'fixtures/artwork/teddy-bear.svg'), 'utf8'), o);
  const pngArt = traceRaster(decodePng(readFileSync(join(root, 'fixtures/artwork/teddy-bear.png'))), o);
  const thick = thicken(svgArt.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
  const save = (name: string, regions: Region[]) => writeFileSync(join(outDir, name), JSON.stringify({ units: 'mm', regions }));
  save('teddy_svg_detail.json', svgArt.detail);
  save('teddy_svg_silhouette.json', svgArt.silhouette);
  save('teddy_png_detail.json', pngArt.detail);
  save('teddy_png_silhouette.json', pngArt.silhouette);
  save('teddy_svg_thickened.json', thick.regions);
  const c = (name: string, file: string, expect: Record<string, unknown>) => cases.push({ name, file, kind: 'contour', expect });
  c('teddy SVG detail', 'teddy_svg_detail.json', { longestMm: 65, sizeTol: 0.01 });
  c('teddy SVG silhouette', 'teddy_svg_silhouette.json', { longestMm: 65, sizeTol: 0.01, holes: 0, regions: 1 });
  // The PNG is sized on its footprint (the silhouette, checked to 0.01 mm). Its ink is traced at a
  // luminance threshold, so its outer edge may sit up to half a source pixel (0.04 mm here) inside.
  c('teddy PNG detail', 'teddy_png_detail.json', { longestMm: 65, sizeTol: 0.04, compareTo: 'teddy_svg_detail.json', minIoU: 0.97 });
  c('teddy PNG silhouette', 'teddy_png_silhouette.json', { longestMm: 65, sizeTol: 0.01, compareTo: 'teddy_svg_silhouette.json', minIoU: 0.995 });
  c('teddy thickened', 'teddy_svg_thickened.json', { original: 'teddy_svg_detail.json', minGapMm: 0.6, minWidthMm: 1 });

  // The extruded outline through the real export path; volume and bounds from shapely's area.
  const s = new DocumentStore(createProject('teddy'));
  const id = commands.addProfile(s, { name: 'Teddy', regions: thick.regions, height: 3 });
  const p = s.project;
  await ev.evaluate({ generation: Date.now(), nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
  const meshes = await ev.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds, only: [id] });
  writeFileSync(join(outDir, 'teddy_outline_h3.stl'), writeBinaryStl(meshes));
  writeFileSync(join(outDir, 'teddy_outline_h3.step'), await ev.exportStep({ nodes: p.nodes, rootIds: p.rootIds, only: [id] }));
  const fromContour = { file: 'teddy_svg_thickened.json', height: 3 };
  cases.push({ name: 'teddy outline h3 (STL)', file: 'teddy_outline_h3.stl', kind: 'stl', expect: { fromContour, boundsTol: 0.01, volumeRelTol: 1e-5, watertight: true, bodies: thick.regions.length } });
  cases.push({ name: 'teddy outline h3 (STEP)', file: 'teddy_outline_h3.step', kind: 'step', expect: { fromContour, boundsTol: 0.01, volumeRelTol: 1e-5, bodies: thick.regions.length } });
}

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify({ cases }, null, 2));
console.log(`Wrote ${cases.length} fixture cases to ${outDir}`);

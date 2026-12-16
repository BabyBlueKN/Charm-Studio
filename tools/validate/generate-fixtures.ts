/**
 * Writes analytic geometry fixtures exported by the app's real export path (exact OCCT B-rep →
 * manufacturing tessellation → binary STL, and STEP). Expectations are computed from closed-form
 * formulas here, NOT from the kernel's own measurements, so validate.py checks the export independently.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commands, createProject, defaultHandleSettings, defaultStampSettings, defaultTextSpec, DocumentStore, workplaneTransform, type NodeId, type StampMode } from '@charm-studio/document';
import { addEntity, addPoint, addRectangle, emptySketch } from '@charm-studio/sketch';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { Evaluator, initOCCT } from '@charm-studio/kernel';
import { writeBinaryStl } from '@charm-studio/io';
import { defaultContourOptions, importSvgArtwork, rect, thicken, traceRaster, type Region } from '@charm-studio/contours';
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
  const svgArt = importSvgArtwork(readFileSync(join(root, 'fixtures/artwork/goat.svg'), 'utf8'), o);
  const pngArt = traceRaster(decodePng(readFileSync(join(root, 'fixtures/artwork/goat.png'))), o);
  const thick = thicken(svgArt.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
  const save = (name: string, regions: Region[]) => writeFileSync(join(outDir, name), JSON.stringify({ units: 'mm', regions }));
  save('goat_svg_detail.json', svgArt.detail);
  save('goat_svg_silhouette.json', svgArt.silhouette);
  save('goat_png_detail.json', pngArt.detail);
  save('goat_png_silhouette.json', pngArt.silhouette);
  save('goat_svg_thickened.json', thick.regions);
  const c = (name: string, file: string, expect: Record<string, unknown>) => cases.push({ name, file, kind: 'contour', expect });
  // The artwork is sized on its footprint (the silhouette, checked to 0.01 mm). Its ink is traced at a
  // luminance threshold, so its outer edge may sit up to half a source pixel inside on each side. The
  // goat picture is 1310 px tall, so that is one pixel, 0.05 mm, in all; the SVG holds the same trace.
  const inkTol = 65 / 1310;
  c('goat SVG detail', 'goat_svg_detail.json', { longestMm: 65, sizeTol: inkTol });
  c('goat SVG silhouette', 'goat_svg_silhouette.json', { longestMm: 65, sizeTol: 0.01, holes: 0, regions: 1 });
  c('goat PNG detail', 'goat_png_detail.json', { longestMm: 65, sizeTol: inkTol, compareTo: 'goat_svg_detail.json', minIoU: 0.99 });
  c('goat PNG silhouette', 'goat_png_silhouette.json', { longestMm: 65, sizeTol: 0.01, compareTo: 'goat_svg_silhouette.json', minIoU: 0.995 });
  c('goat thickened', 'goat_svg_thickened.json', { original: 'goat_svg_detail.json', minGapMm: 0.6, minWidthMm: 1 });

  // The extruded outline through the real export path; volume and bounds from shapely's area.
  const s = new DocumentStore(createProject('goat'));
  const id = commands.addProfile(s, { name: 'Goat', regions: thick.regions, height: 3 });
  const p = s.project;
  await ev.evaluate({ generation: Date.now(), nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
  const meshes = await ev.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds, only: [id] });
  writeFileSync(join(outDir, 'goat_outline_h3.stl'), writeBinaryStl(meshes));
  writeFileSync(join(outDir, 'goat_outline_h3.step'), await ev.exportStep({ nodes: p.nodes, rootIds: p.rootIds, only: [id] }));
  const fromContour = { file: 'goat_svg_thickened.json', height: 3 };
  cases.push({ name: 'goat outline h3 (STL)', file: 'goat_outline_h3.stl', kind: 'stl', expect: { fromContour, boundsTol: 0.01, volumeRelTol: 1e-5, watertight: true, bodies: thick.regions.length } });
  cases.push({ name: 'goat outline h3 (STEP)', file: 'goat_outline_h3.step', kind: 'step', expect: { fromContour, boundsTol: 0.01, volumeRelTol: 1e-5, bodies: thick.regions.length } });
}

// ---- Phase 3: cookie sets. Simple artwork (a strip, a square) so every default has a closed-form
// expected value; FreeCAD measures horizontal sections of the exported exact solids.
{
  const t3 = Math.tan((3 * PI) / 180);
  async function exportPart(file: string, s: DocumentStore, id: NodeId, step: Record<string, unknown>, stl: Record<string, unknown>) {
    const p = s.project;
    const r = await ev.evaluate({ generation: Date.now(), nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
    const res = r.results.find((x) => x.id === id);
    if (!res || res.error) throw new Error(`${file}: ${res?.error ?? 'no result'}`);
    writeFileSync(join(outDir, `${file}.stl`), writeBinaryStl(await ev.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds, only: [id] })));
    writeFileSync(join(outDir, `${file}.step`), await ev.exportStep({ nodes: p.nodes, rootIds: p.rootIds, only: [id] }));
    cases.push({ name: `${file} (STL)`, file: `${file}.stl`, kind: 'stl', expect: { watertight: true, bodies: 1, ...stl } });
    cases.push({ name: `${file} (STEP)`, file: `${file}.step`, kind: 'step', expect: { bodies: 1, ...step } });
  }
  // Handle mounts: V7.1 WedgeLock for new sets; V7, V6.1 and V6.0 as saved projects still rebuild theirs.
  for (const [file, standard, size] of [
    ['v71', undefined, [15, 15, 17.22]],
    ['v7', 'V7', [15, 15, 17.22]],
    ['v61', 'V6.1', [30, 30, 20.66]],
    ['v6', 'V6.0', [29.92, 29.92, 20.98]],
  ] as const) {
    const s = new DocumentStore(createProject('TwistLock'));
    const ids = commands.addCookieSet(s, { name: file, standard, cutter: false, stampSettings: { filletMm: 0 },
      artwork: { detail: [rect(-6,-6,6,6)], silhouette: [rect(-20,-20,20,20)], source: null } });
    await exportPart(`${file}_handle`, s, ids.handleId!, { size: [...size] }, { size: [...size], sizeTol: 0.02 });
    const side = 40 + 2 * (2 + 3 * Math.tan(5 * PI / 180));
    await exportPart(`${file}_stamp`, s, ids.stampId, { size: [side,side,7] }, { size: [side,side,7] });
  }
  // The flat handle V7.1F, glued onto a thin stamp with no recess.
  {
    const s = new DocumentStore(createProject('FlatHandle'));
    const ids = commands.addCookieSet(s, { name: 'v71f', cutter: false, hole: false, handle: true, stampSettings: { filletMm: 0, backingMm: 2 },
      artwork: { detail: [rect(-6,-6,6,6)], silhouette: [rect(-20,-20,20,20)], source: null } });
    await exportPart('v71f_handle', s, ids.handleId!, { size: [15, 15, 15.1] }, { size: [15, 15, 15.1], sizeTol: 0.02 });
    const side = 40 + 2 * (2 + 3 * Math.tan(5 * PI / 180));
    await exportPart('v71f_stamp', s, ids.stampId, { size: [side, side, 5] }, { size: [side, side, 5] });
  }
  function cookieSet(mode: StampMode, detail: Region[], silhouette: Region[]) {
    const s = new DocumentStore(createProject(mode));
    const ids = commands.addCookieSet(s, { standard: 'R23.3-P1', name: mode, mode, artwork: { detail, silhouette, source: null } });
    // No root fillet, so the wall is a pure draft (5° debossing, 3° embossing); recess centred so its position is known.
    commands.setStampSettings(s, ids.stampId, { filletMm: 0, recess: { ...defaultStampSettings(mode).recess, manual: { x: 0, y: 0, angleDeg: 0 } } });
    return { s, ids };
  }
  // Straight socket minus the 64-sided pin and its 45 degree tip frustum.
  const k64 = (64 / (2 * PI)) * Math.sin((2 * PI) / 64);
  const pinVol = k64 * PI * (1.85 * 1.1 ** 2 + 0.15 / 3 * (1.1 ** 2 + 1.1 * 0.95 + 0.95 ** 2));
  const recessVol = 15 * 15 * 2 - pinVol;
  const socket = (outer: number[]) => [
    { z: 0.075, wires: [outer, [15, 15], [2.05, 2.05]], label: 'pin tip chamfer' },
    { z: 0.35, wires: [outer, [15, 15], [2.2, 2.2]], label: 'straight pin' },
    { z: 1.995, wires: [outer, [15, 15], [2.2, 2.2]], label: 'straight recess' },
  ];

  // Debossing: a 1 mm × 30 mm strip on a 30 × 40 silhouette. Raised top 1.0 mm, base 1 + 2·3·tan 5°
  // (debossing draft 5° per side since 1.1.4, owner's decision; was 3°: base 1.31445).
  {
    const t5 = Math.tan((5 * PI) / 180);
    const { s, ids } = cookieSet('deboss', [rect(-0.5, -15, 0.5, 15)], [rect(-15, -20, 15, 20)]);
    const r = 3 * t5 + 2; // backing edge: full draft travel + 2 mm backing clearance
    const W = 30 + 2 * r, L = 40 + 2 * r;
    const backingArea = 30 * 40 + 2 * 70 * r + PI * r * r;
    const detailVol = 90 + 62 * t5 * 4.5 + PI * t5 * t5 * 9; // ∫ (A + P s + π s²) dz, s = (3 − z) tan 5°
    const volume = 4 * backingArea - recessVol + detailVol;
    const strip = (z: number) => [1 + 2 * (7 - z) * t5, 30 + 2 * (7 - z) * t5];
    await exportPart('stamp_deboss_strip', s, ids.stampId, {
      size: [W, L, 7], volume, volumeRelTol: 0.002,
      sections: [
        { z: 7.005, wires: [], label: 'nothing above 7.0 total' },
        { z: 6.995, wires: [strip(6.995)], label: 'raised top 1.0 mm wide' },
        { z: 4.005, wires: [strip(4.005)], label: 'raised base 1.52496 mm (5°)' },
        { z: 3.995, wires: [[W, L]], label: 'backing top at 4.0' },
        { z: 2.005, wires: [[W, L]], label: 'socket 2.0 deep' },
        ...socket([W, L]),
      ],
    }, { size: [W, L, 7], volume, volumeRelTol: 0.002 });
    // R23.3 section evaluated independently of the contour implementation.
    const I = [W + 0.7, L + 0.7];
    const out = (z: number) => z > 4 ? 2 - 1.25 * (z - 4) / 11 : 2 + 4 * Math.min(1, (4 - z) / 1.5);
    const ring = (z: number) => [[I[0]! + 2 * out(z), I[1]! + 2 * out(z)], I];
    const size = [I[0]! + 12, I[1]! + 12, 15];
    await exportPart('cutter_deboss_strip', s, ids.cutterId!, {
      size, sizeTol: 0.02,
      sections: [
        { z: 15.005, wires: [], label: 'height 15' },
        ...[14.995, 10, 4.001, 3.25, 0.5].map((z) => ({ z, wires: ring(z), tol: 0.02, label: 'slim section' })),
      ],
    }, { size, sizeTol: 0.02 });
    await exportPart('handle_default', s, ids.handleId!, {
      size: [14.8, 16.9, 14.8],
      sections: [
        ...[0.6, 1.5, 7.4].map((z) => ({ z, wires: [[14.8, 16.9], [3, 3]], label: 'square base and grip hole' })),
      ],
    }, { size: [14.8, 16.9, 14.8], sizeTol: 0.02 });
    // The 1.0 knob (still available): 15 × 15 × 1.5 square base, knob from the body defaults.
    commands.setHandleSettings(s, ids.handleId!, { style: 'knob', baseWidthMm: 15, baseLengthMm: 15, baseThicknessMm: 1.5, baseStraightMm: 1.5, baseChamferDeg: 0, pinHole: { ...defaultHandleSettings().pinHole, enabled: false } });
    await exportPart('handle_knob', s, ids.handleId!, {
      size: [24, 24, 1.5 + 10 + 7 + 8],
      sections: [
        { z: 1.505, wires: [[10, 10]], label: 'base 1.5 thick, stem 10' },
        { z: 0.75, wires: [[15, 15]], label: 'base 15 × 15' },
        { z: 21, wires: [[24, 24]], label: 'grip 24' },
      ],
    }, { size: [24, 24, 26.5], sizeTol: 0.02 });
  }

  // Embossing: a 20 mm square engraved 3.0 mm into a 6.5 mm backing on a 40 × 40 silhouette; the
  // socket sits under the engraving, so 6.5 − 3.0 − 2.0 = 1.5 mm remains.
  {
    const { s, ids } = cookieSet('emboss', [rect(-10, -10, 10, 10)], [rect(-20, -20, 20, 20)]);
    const r = 3 * t3 + 2;
    const W = 40 + 2 * r;
    const backingArea = 40 * 40 + 2 * 80 * r + PI * r * r;
    const pocketVol = 1200 + 80 * t3 * 4.5 + PI * t3 * t3 * 9; // floor exact, walls flare 3° going up
    const volume = 6.5 * backingArea - recessVol - pocketVol;
    const pocket = (z: number) => [20 + 2 * (z - 3.5) * t3, 20 + 2 * (z - 3.5) * t3];
    await exportPart('stamp_emboss_square', s, ids.stampId, {
      size: [W, W, 6.5], volume, volumeRelTol: 0.002,
      sections: [
        { z: 6.495, wires: [[W, W], pocket(6.495)], label: 'engraving opening, 3° draft' },
        { z: 3.505, wires: [[W, W], pocket(3.505)], label: 'engraving floor = artwork' },
        { z: 3.495, wires: [[W, W]], label: 'engraving depth 3.0' },
        { z: 2.005, wires: [[W, W]], label: '1.5 mm remains above the socket' },
        ...socket([W, W]),
      ],
    }, { size: [W, W, 6.5], volume, volumeRelTol: 0.002 });
  }

  // The goat cookie set (real artwork, defaults): valid closed solids at the default heights.
  {
    const o = defaultContourOptions();
    const art = importSvgArtwork(readFileSync(join(fileURLToPath(new URL('../../', import.meta.url)), 'fixtures/artwork/goat.svg'), 'utf8'), o);
    const thick = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
    const s = new DocumentStore(createProject('goat set'));
    const ids = commands.addCookieSet(s, { standard: 'R23.3-P1', name: 'Goat', artwork: { detail: thick.regions, silhouette: art.silhouette, source: null } });
    await exportPart('goat_stamp', s, ids.stampId, { size: [null, null, 7] }, { size: [null, null, 7] });
    await exportPart('goat_cutter', s, ids.cutterId!, { size: [null, null, 15] }, { size: [null, null, 15] });
  }
}

// ---- Phase 4: text. Expected values are the user's dimensions (capital height, manual backing
// size, stamp heights), not the kernel's own measurements.
{
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const font = (f: string) => loadFont(new Uint8Array(readFileSync(join(root, 'apps/web/public/fonts', f))));
  const dejavu = font('dejavu-sans/DejaVuSans.ttf'), butLua = font('but-lua/ButLua-Regular.ttf');
  async function exportNode(file: string, s: DocumentStore, id: NodeId, step: Record<string, unknown>) {
    const p = s.project;
    const r = await ev.evaluate({ generation: Date.now(), nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
    const res = r.results.find((x) => x.id === id);
    if (!res || res.error) throw new Error(`${file}: ${res?.error ?? 'no result'}`);
    writeFileSync(join(outDir, `${file}.stl`), writeBinaryStl(await ev.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds, only: [id] })));
    writeFileSync(join(outDir, `${file}.step`), await ev.exportStep({ nodes: p.nodes, rootIds: p.rootIds, only: [id] }));
    const { sections: _s, volume: _v, volumeRelTol: _t, ...stl } = step;
    cases.push({ name: `${file} (STL)`, file: `${file}.stl`, kind: 'stl', expect: { watertight: true, ...stl } });
    cases.push({ name: `${file} (STEP)`, file: `${file}.step`, kind: 'step', expect: step });
  }
  // "H" in DejaVu Sans: flat top and baseline, so its ink height is the 10.0 mm capital height.
  {
    const text = { ...defaultTextSpec('H', 'dejavu-sans', 'DejaVu Sans') };
    const art = textArtwork(dejavu, text);
    const s = new DocumentStore(createProject('text H'));
    const id = commands.addText(s, { text, regions: art.regions, heightMm: 2 });
    await exportNode('text_H_dejavu', s, id, { size: [null, 10, 2], bodies: 1 });
  }
  // Bút Lụa text stamp on a manual 70 × 30 mm pill: the backing size is exactly the user's.
  {
    const text = defaultTextSpec('Bánh quy');
    const art = textArtwork(butLua, text);
    const s = new DocumentStore(createProject('text stamp'));
    const ids = commands.addCookieSet(s, { standard: 'R23.3-P1', name: 'Bánh quy', artwork: { detail: art.regions, silhouette: art.regions, source: null, text }, backing: { shape: 'pill', sizing: 'manual', widthMm: 70, heightMm: 30 } });
    await exportNode('text_stamp_pill_70x30', s, ids.stampId, {
      size: [70, 30, 7], bodies: 1,
      sections: [
        { z: 7.005, wires: [], label: 'nothing above 7.0 total' },
        { z: 3.995, wires: [[70, 30]], label: 'manual pill backing 70 × 30' },
        { z: 0.35, wires: [[70, 30], [15, 15], [2.2, 2.2]], label: 'handle socket 15 × 15 with its pin' },
      ],
    });
    await exportNode('text_cutter_pill_70x30', s, ids.cutterId!, { size: [70 + 0.7 + 12, 30 + 0.7 + 12, 15], sizeTol: 0.02, bodies: 1 });
  }
  // Vietnamese text on an arc, circle backing fitted automatically: a valid single solid.
  {
    const text = { ...defaultTextSpec('Chúc mừng'), curve: { ...defaultTextSpec().curve, mode: 'arc' as const, radiusMm: 30 } };
    const art = textArtwork(butLua, text);
    const s = new DocumentStore(createProject('arc stamp'));
    const ids = commands.addCookieSet(s, { standard: 'R23.3-P1', name: 'Chúc mừng', artwork: { detail: art.regions, silhouette: art.regions, source: null, text }, backing: { shape: 'circle' } });
    await exportNode('text_stamp_arc_circle', s, ids.stampId, { size: [null, null, 7], bodies: 1 });
  }
}

// ---- Phase 8: sketch solids, loft, sweep and the feature history. Expected volumes and bounds
// are closed-form (frustum, Pappus, fillet and chamfer prisms), never the kernel's measurements.
{
  const rad = (d: number) => (d * PI) / 180;
  const T = workplaneTransform(null);
  const rectSk = (x0: number, y0: number, x1: number, y1: number) => addRectangle(emptySketch(), x0, y0, x1, y1);
  const circleSk = (cx: number, cy: number, r: number, base = emptySketch()) => {
    const c = addPoint(base, cx, cy);
    return addEntity(c.sketch, { kind: 'circle', c: c.id, r }).sketch;
  };
  const extrude = (depthMm: number, draftDeg = 0) => ({ kind: 'extrude' as const, depthMm, draftDeg, symmetric: false });
  await fixture('p8_sketch_plate_hole', (s) => commands.addSketchNode(s, { sketch: circleSk(20, 12.5, 5, rectSk(0, 0, 40, 25)), operation: extrude(7.5), transform: T }), [[0, 0, 0], [40, 25, 7.5]], (1000 - 25 * PI) * 7.5, true);
  {
    const top = 20 - 2 * 10 * Math.tan(rad(5));
    await fixture('p8_draft_square', (s) => commands.addSketchNode(s, { sketch: rectSk(-10, -10, 10, 10), operation: extrude(10, 5), transform: T }), [[-10, -10, 0], [10, 10, 10]], (10 / 3) * (400 + top * top + 20 * top), false);
    const r2 = 10 - 10 * Math.tan(rad(5));
    await fixture('p8_draft_circle', (s) => commands.addSketchNode(s, { sketch: circleSk(0, 0, 10), operation: extrude(10, 5), transform: T }), [[-10, -10, 0], [10, 10, 10]], ((PI * 10) / 3) * (100 + r2 * r2 + 10 * r2), true);
  }
  await fixture('p8_revolve_tube', (s) => commands.addSketchNode(s, { sketch: rectSk(8, 0, 10, 30), operation: { kind: 'revolve', angleDeg: 360 }, transform: T }), [[-10, -10, 0], [10, 10, 30]], PI * (100 - 64) * 30, true);
  await fixture('p8_loft_cone', (s) => commands.addLoft(s, { sections: [{ zMm: 0, sketch: circleSk(0, 0, 10) }, { zMm: 15, sketch: circleSk(0, 0, 5) }], ruled: true, transform: T }), [[-10, -10, 0], [10, 10, 15]], ((PI * 15) / 3) * (100 + 25 + 50), true);
  {
    // Quarter arc of radius 20 about (20, 0) in XZ, from (20, 20) to (0, 0); a 3 mm radius circle swept along it.
    let path = emptySketch();
    const c = addPoint(path, 20, 0); path = c.sketch;
    const a = addPoint(path, 20, 20); path = a.sketch;
    const b = addPoint(path, 0, 0); path = b.sketch;
    path = addEntity(path, { kind: 'arc', c: c.id, a: a.id, b: b.id }).sketch;
    await fixture('p8_sweep_quarter_torus', (s) => commands.addSweep(s, { profile: circleSk(0, 0, 3), path, transform: T }), [[-3, -3, 0], [20, 3, 23]], PI * 9 * ((PI * 20) / 2), true);
  }
  const boxWith = (f: Parameters<typeof commands.addFeature>[2], params = { width: 20, depth: 20, height: 20 }) => (s: DocumentStore) => {
    const id = commands.addPrimitive(s, 'box', { params });
    commands.addFeature(s, id, f);
    return id;
  };
  const box20: number[][] = [[-10, -10, 0], [10, 10, 20]];
  await fixture('p8_fillet_vertical_r2', boxWith({ kind: 'fillet', radiusMm: 2, edges: 'vertical' }), box20, 8000 - 4 * (4 - PI) * 20, true);
  await fixture('p8_chamfer_top_d1', boxWith({ kind: 'chamfer', distanceMm: 1, edges: 'top' }), box20, 8000 - 4 * 0.5 * 20 + 4 / 3, false);
  await fixture('p8_shell_open_top_t2', boxWith({ kind: 'shell', thicknessMm: 2, open: 'top' }), box20, 8000 - 16 * 16 * 18, false);
  await fixture('p8_linear_pattern_overlap', boxWith({ kind: 'linearPattern', count: 3, spacingMm: 15, axis: 'x' }), [[-10, -10, 0], [40, 10, 20]], 20000, false);
  await fixture('p8_circular_pattern_cross', boxWith({ kind: 'circularPattern', count: 4, angleDeg: 360, centreX: 0, centreY: 0 }, { width: 20, depth: 4, height: 3 }), [[-10, -10, 0], [10, 10, 3]], 2 * 240 - 48, false);
}

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify({ cases }, null, 2));
console.log(`Wrote ${cases.length} fixture cases to ${outDir}`);

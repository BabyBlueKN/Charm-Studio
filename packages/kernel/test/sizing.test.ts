import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { getOC, Face, type Shape3D } from 'replicad';
import { cookieShape, defaultContourOptions, importSvgArtwork, thicken, traceRaster, type Region } from '@charm-studio/contours';
import { contourDefaults as d, studioDefaults, twistLock } from '@charm-studio/defaults';
import { commands, createProject, defaultStampSettings, defaultTextSpec, DocumentStore, type CutterNode, type StampNode } from '@charm-studio/document';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { decodePng } from '../../contours/test/png';
import { buildCutterNode, buildStampNode } from '../src/occt/stampNodes';
import { measureSet, shapeTrial, stampSpan } from '../src/occt/sizing';
import { solveSize } from '../src/sizing';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

it('reuses only a matching measured cutter and consumes it once', () => {
  const detail = cookieShape('egg', 66, 52);
  const art = { detail, silhouette: detail };
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'egg', artwork: { ...art, source: null, text: null } });
  const nodes = structuredClone(store.project.nodes);
  const stamp = nodes[ids.stampId] as StampNode, cutter = nodes[ids.cutterId!] as CutterNode;
  const build = () => buildCutterNode(cutter, nodes).faces;
  const expected = build();
  expect(expected?.length).toBeGreaterThan(0);
  const size = measureSet(art, stamp.settings, cutter.settings);
  expect(stampSpan(art, stamp.settings)).toBe(size.stamp);
  expect(build()).toEqual(expected);
  measureSet(art, stamp.settings, { ...cutter.settings, clearanceMm: 1.3 });
  expect(build()).toEqual(expected);
  const circle = cookieShape('circle', 70, 70);
  measureSet({ detail: circle, silhouette: circle }, stamp.settings, cutter.settings);
  expect(build()).toEqual(expected);
});
const svg = readFileSync('fixtures/artwork/goat.svg', 'utf8');
const png = decodePng(readFileSync('fixtures/artwork/goat.png'));

function goat(kind: string, longestMm: number) {
  const opts = defaultContourOptions();
  opts.size = { mode: 'fit', longestMm };
  const art = kind === 'svg' ? importSvgArtwork(svg, opts) : traceRaster(png, opts);
  const detail = thicken(art.detail, { minFeatureWidthMm: d.minFeatureWidthMm, minGapMm: d.minGapMm, stepMm: d.thickenStepMm, longestMm }).regions;
  return { detail, silhouette: art.silhouette };
}

// The cutter builder emits the cutting plane first. Walk OCCT directly because
// replicad's solid.faces deduplicates all face pairs on large faceted solids.
function cutterDimensions(solid: Shape3D) {
  const oc = getOC();
  const t = oc.TopAbs_ShapeEnum;
  const explorer = new oc.TopExp_Explorer(solid.wrapped, t.TopAbs_FACE, t.TopAbs_SHAPE);
  const raw = explorer.Current();
  const face = new Face(oc.TopoDS.Face(raw));
  const box = solid.boundingBox;
  const [lo, hi] = box.bounds;
  try {
    const wires = face.innerWires(); // consumes face
    expect(wires).toHaveLength(1);
    const wire = wires[0]!;
    const b = wire.boundingBox;
    const [min, max] = b.bounds;
    b.delete();
    wire.delete();
    expect(min[2]).toBeCloseTo(hi[2], 5);
    return [Math.max(hi[0] - lo[0], hi[1] - lo[1]), Math.max(max[0] - min[0], max[1] - min[1])] as const;
  } finally {
    box.delete();
    raw.delete();
    explorer.delete();
    solid.delete();
  }
}

function measure(name: string, art: { detail: Region[]; silhouette: Region[] }, clearance?: number) {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, {
    name, artwork: { ...art, source: null },
    backing: name === 'text' ? { shape: 'pill' } : {},
    stampSettings: clearance == null ? {} : { backingClearanceMm: clearance },
  });
  const nodes = store.project.nodes;
  const st = buildStampNode(nodes[ids.stampId] as StampNode);
  const solid = st.shape ?? st.makeShape!();
  const box = solid.boundingBox;
  const [lo, hi] = box.bounds;
  const stamp = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  box.delete();
  solid.delete();
  const [outer, bore] = cutterDimensions(buildCutterNode(nodes[ids.cutterId!] as CutterNode, nodes).makeShape!());
  return { stamp, bore, outer };
}

it.each([
  ['svg', 'stamp', studioDefaults.stampFootprintMm, undefined],
  ['png', 'stamp', studioDefaults.stampFootprintMm, undefined],
  ['svg', 'bore', 80, undefined],
  ['svg', 'bore', 80, 3.25],
] as const)('goat %s, %s target %i mm, clearance %s', async (kind, basis, target, clearance) => {
  const settings = defaultStampSettings('deboss', twistLock.revision);
  if (clearance != null) settings.backingClearanceMm = clearance;
  const trial = await solveSize(basis, target, async (mm) => {
    const art = goat(kind, mm);
    return { art, size: measureSet(art, settings) };
  });
  const actual = measure(kind, trial!.art, clearance);
  expect(actual[basis]).toBeCloseTo(basis === 'stamp' ? 65 : 80, 2);
  expect(actual.stamp).toBeCloseTo(trial!.size.stamp, 4);
  expect(actual.bore).toBeCloseTo(trial!.size.bore, 4);
  expect(actual.outer).toBeCloseTo(trial!.size.outer, 4);
}, 300000);

it.each(['circle', 'heart', 'star'] as const)('shape %s', async (id) => {
  const trial = await solveSize('stamp', studioDefaults.stampFootprintMm, async (mm) => shapeTrial(id, mm, true));
  const actual = measure(id, trial!.artwork, 0);
  expect(actual.stamp).toBeCloseTo(65, 2);
  expect(actual.bore).toBeCloseTo(trial!.size.bore, 4);
  expect(actual.outer).toBeCloseTo(trial!.size.outer, 4);
}, 300000);

it('sizes the star by the bore even with rounded tips', async () => {
  const trial = await solveSize('bore', 80, async (mm) => shapeTrial('star', mm, true));
  expect(measure('star', trial!.artwork, 0).bore).toBeCloseTo(80, 2);
}, 300000);

it('refuses an impossible target instead of accepting an oversized mount', async () => {
  const settings = defaultStampSettings('deboss', twistLock.revision);
  await expect(solveSize('stamp', 10, async (mm) => {
    const detail = cookieShape('circle', mm, mm);
    return { size: measureSet({ detail, silhouette: detail }, settings) };
  })).rejects.toThrow(/larger size/);
});

it('preserves explicit text capital height and pill dimensions', () => {
  const font = loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/but-lua/ButLua-Regular.ttf')));
  const text = { ...defaultTextSpec('Banh quy'), capHeightMm: 10 };
  const { regions } = textArtwork(font, text);
  const art = { detail: regions, silhouette: regions, text };
  const actual = measure('text', art);
  expect(actual.stamp).toBeCloseTo(79.0198, 2);
  expect(actual.bore).toBeCloseTo(79.7294, 2);
}, 300000);
// Replacing a picture measures an existing set as it is built (WS-04 findings 1 and 2).
it('measureSet with the set\'s own cutter settings and per-piece heights matches the built stamp and cutter', () => {
  const art = goat('svg', 70);
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'goat', artwork: { ...art, source: null, text: null } });
  commands.setCutterSettings(store, ids.cutterId!, { clearanceMm: 1.2 });
  // Taller pieces than the default detail height: the backing's draft flare grows with the tallest.
  const heights = art.detail.map((_, i) => (i === 0 ? 6 : 3));
  const nodes = structuredClone(store.project.nodes);
  const stNode = nodes[ids.stampId] as StampNode, cuNode = nodes[ids.cutterId!] as CutterNode;
  stNode.artwork.detailHeights = heights;

  const st = buildStampNode(stNode);
  const solid = st.shape ?? st.makeShape!();
  const box = solid.boundingBox;
  const [lo, hi] = box.bounds;
  const stamp = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  box.delete();
  solid.delete();
  const [outer, bore] = cutterDimensions(buildCutterNode(cuNode, nodes).makeShape!());

  const own = measureSet({ ...art, detailHeights: heights }, stNode.settings, cuNode.settings);
  expect(own.stamp).toBeCloseTo(stamp, 2);
  expect(own.bore).toBeCloseTo(bore, 2);
  expect(own.outer).toBeCloseTo(outer, 2);
  // The same artwork measured as a new set (default cutter, default heights) is a different size,
  // so these arguments are what makes the figures right.
  const fresh = measureSet(art, stNode.settings);
  expect(Math.abs(fresh.bore - bore)).toBeGreaterThan(0.5);
  expect(Math.abs(fresh.stamp - stamp)).toBeGreaterThan(0.05);
});

it('leaves no tiny steps beside the notch of the ready-made heart', () => {
  // A step is a short piece between two sharp turns, one to each side.
  const steps = (regions: Region[]) => regions.flatMap((g) => [g.outer, ...g.holes]).flatMap((r) => {
    const at = (i: number) => r[(i + r.length) % r.length]!;
    const turn = (i: number) => {
      const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
      const u = [b[0] - a[0], b[1] - a[1]] as const, v = [c[0] - b[0], c[1] - b[1]] as const;
      return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    };
    return r.filter((b, i) => Math.hypot(at(i + 1)[0] - b[0], at(i + 1)[1] - b[1]) < 0.05
      && Math.min(Math.abs(turn(i)), Math.abs(turn(i + 1))) > Math.PI / 4 && turn(i) * turn(i + 1) < 0);
  });
  for (const mm of [40, 45, 55, 65, 90]) {
    const { artwork, wall } = shapeTrial('heart', mm, true);
    expect(steps(artwork.detail), `rim at ${mm} mm`).toEqual([]);
    expect(steps(artwork.silhouette), `footprint at ${mm} mm`).toEqual([]);
    expect(steps(wall), `cutter at ${mm} mm`).toEqual([]);
  }
});

it('ends on the very size that was asked for, or the nearest one near enough', async () => {
  // The finished stamp is a little more than the drawing, and not by the same part at every size.
  const sized = (more: (mm: number) => number) => { const asked: number[] = []; return { asked, make: async (mm: number) => { asked.push(mm); const s = mm * 1.002 + 5.6 + more(mm); return { size: { stamp: s, bore: s, outer: s } }; } }; };
  for (const mm of [40, 57.3, 65, 80]) {
    const t = sized((v) => 0.0018 * Math.sin(v));
    expect(Math.abs((await solveSize('stamp', mm, t.make))!.size.stamp - mm)).toBeLessThan(1.6e-4);
    expect(t.asked.length).toBeLessThanOrEqual(5);
  }
  // An edge that moves in steps of 0.004 mm: a few more tries, then the nearest.
  const steps = { asked: 0, make: async (mm: number) => { steps.asked++; const s = Math.round(mm / 0.004) * 0.004 + 5.6011; return { size: { stamp: s, bore: s, outer: s } }; } };
  expect(Math.abs((await solveSize('stamp', 65, steps.make))!.size.stamp - 65)).toBeLessThan(0.0021);
  expect(steps.asked).toBeLessThanOrEqual(6);
});

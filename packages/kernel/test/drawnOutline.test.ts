/** A drawn cookie outline (W-63) takes the way of the ready shapes and comes out the same. */
import { beforeAll, describe, expect, it } from 'vitest';
import { bounds, cookieShape, cookieShapeBox, difference, intersection, offset, strokePolylines, thinLines, totalArea, type Region, type Vec2 } from '@charm-studio/contours';
import { contourDefaults, studioDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type CutterNode, type StampNode } from '@charm-studio/document';
import { addReadyShape, emptySketch, sampleSegment, sketchProfile } from '@charm-studio/sketch';
import { buildCutterNode, buildStampNode, cookiePreviewRegions } from '../src/occt/stampNodes';
import { outlineTrial, shapeTrial } from '../src/occt/sizing';
import { solveSize } from '../src/sizing';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const poly = (...p: Vec2[]): Region[] => [{ outer: p, holes: [] }];
const HOUSE = poly([10, 5], [55, 5], [55, 35], [32.5, 53], [10, 35]);
const codes = (o: Region[], mm: number, mount: 'none' | 'lock' = 'lock') => outlineTrial(o, mm, mount).notes.map((n) => n.code);

function build(artwork: { detail: Region[]; silhouette: Region[] }) {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Drawn', artwork: { ...artwork, source: null }, backing: { shape: 'auto' }, stampSettings: { backingClearanceMm: studioDefaults.shapeBackingClearanceMm } });
  const nodes = store.project.nodes, stamp = nodes[ids.stampId] as StampNode, cutter = nodes[ids.cutterId!] as CutterNode;
  const measure = (r: ReturnType<typeof buildStampNode> | ReturnType<typeof buildCutterNode>) => {
    const solid = 'shape' in r && r.shape ? r.shape : r.makeShape!();
    const box = solid.boundingBox, [lo, hi] = box.bounds;
    box.delete();
    solid.delete();
    return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  };
  const s = buildStampNode(stamp), c = buildCutterNode(cutter, nodes);
  return { stamp: measure(s), cutter: measure(c), errors: [...s.issues, ...c.issues].filter((i) => i.severity === 'error'), stampSettings: stamp.settings, cutterSettings: cutter.settings, cookie: cookiePreviewRegions(stamp, cutter.settings.clearanceMm).outline };
}

describe('a drawn outline', () => {
  it.each(['circle', 'heart'] as const)('a drawn %s gives the same set as the ready one', async (id) => {
    // Drawn somewhere else and at another size.
    const drawn = cookieShape(id, ...cookieShapeBox(id, 41)).map((g) => ({ outer: g.outer.map(([x, y]): Vec2 => [x + 13, y - 7]), holes: [] }));
    const ready = (await solveSize('stamp', 65, async (mm) => shapeTrial(id, mm, 'lock')))!;
    const mine = (await solveSize('stamp', 65, async (mm) => outlineTrial(drawn, mm, 'lock')))!;
    expect(mine.notes).toEqual([]);
    for (const k of ['stamp', 'bore', 'outer'] as const) expect(mine.size[k]).toBeCloseTo(ready.size[k], 2);
    const a = build(ready.artwork), b = build(mine.artwork);
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
    expect(b.stampSettings).toEqual(a.stampSettings);
    expect(b.cutterSettings).toEqual(a.cutterSettings);
    for (const part of ['stamp', 'cutter'] as const) b[part].forEach((v, i) => expect(v).toBeCloseTo(a[part][i]!, 2));
    expect(totalArea(b.cookie) / totalArea(a.cookie)).toBeCloseTo(1, 3);
  }, 300_000);

  it('a heart of lines and curves from the drawing page gives the set of the ready heart', async () => {
    const s = addReadyShape(emptySketch(), 'heart', 12, 8, 65)!.sketch;
    const drawn = [{ outer: sketchProfile(s).regions[0]!.outer.segments.flatMap((g) => sampleSegment(g, 0.008)), holes: [] }];
    const ready = (await solveSize('stamp', 65, async (mm) => shapeTrial('heart', mm, 'lock')))!, mine = (await solveSize('stamp', 65, async (mm) => outlineTrial(drawn, mm, 'lock')))!;
    expect(mine.notes).toEqual([]);
    // The curves lie within 0.1 mm of the ready shape, on each side.
    const a = build(ready.artwork), b = build(mine.artwork);
    expect(b.errors).toEqual([]);
    expect(b.stampSettings).toEqual(a.stampSettings);
    expect(b.cutterSettings).toEqual(a.cutterSettings);
    for (const part of ['stamp', 'cutter'] as const) b[part].forEach((v, i) => expect(Math.abs(v - a[part][i]!)).toBeLessThan(0.2));
    expect(Math.abs(totalArea(b.cookie) / totalArea(a.cookie) - 1)).toBeLessThan(0.005);
  }, 300_000);

  it('a house keeps its shape, and the cookie reads as drawn, not mirrored', () => {
    // A chimney on the right side only.
    const house = poly([10, 5], [55, 5], [55, 35], [50, 39], [50, 50], [42, 50], [42, 45.4], [32.5, 53], [10, 35]);
    const t = outlineTrial(house, 80, 'lock');
    expect(t.notes).toEqual([]);
    const made = build(t.artwork), b = bounds(house)!, k = 80 / (b.max[1] - b.min[1]);
    expect(made.errors).toEqual([]);
    const wanted = house.map((g) => ({ outer: g.outer.map(([x, y]): Vec2 => [(x - 32.5) * k, (y - 29) * k]), holes: [] }));
    const grown = offset(wanted, made.cutterSettings.clearanceMm, 0.01);
    for (const got of [t.bore, made.cookie]) {
      expect(totalArea(difference(got, offset(grown, 0.3, 0.01)))).toBeLessThan(0.01);
      expect(totalArea(difference(offset(grown, -1, 0.01), got))).toBeLessThan(0.01);
    }
  }, 300_000);

  it('says when it cannot come out as drawn', () => {
    expect(codes(HOUSE, 65)).toEqual([]);
    expect(codes(poly([0, 0], [60, 0], [60, 5], [0, 5]), 60)).toContain('narrow');
    expect(codes(poly([0, 0], [60, 0], [60, 14], [0, 14]), 60)).toContain('bulge');
    // The same without a hole for the handle.
    expect(codes(poly([0, 0], [60, 0], [60, 14], [0, 14]), 60, 'none')).toEqual([]);
    expect(codes(poly([0, 0], [70, 15], [0, 30]), 70, 'none')).toContain('tip');
    // Two halves held by a neck of 1 mm.
    expect(codes(poly([0, 0], [30, 0], [30, 14.5], [40, 14.5], [40, 0], [70, 0], [70, 30], [40, 30], [40, 15.5], [30, 15.5], [30, 30], [0, 30]), 70, 'none')).toContain('neck');
    // And of 2.2 mm: it stays as drawn, but the dough may tear.
    expect(codes(poly([0, 0], [30, 0], [30, 14.5], [40, 14.5], [40, 0], [70, 0], [70, 30], [40, 30], [40, 16.7], [30, 16.7], [30, 30], [0, 30]), 70, 'none')).toContain('thin');
    expect(() => outlineTrial([], 60, 'none')).toThrow('empty');
  });

  it('no ready shape would get a word', () => {
    for (const id of ['circle', 'square', 'star', 'heart', 'cloud', 'gingerbread'] as const) expect([id, codes(cookieShape(id, ...cookieShapeBox(id, 65)), 65)]).toEqual([id, []]);
  });
});

/** What is drawn inside the edge is pressed by the stamp (slice 6), as the picture of any set is. */
describe('shapes and lines inside a drawn outline', () => {
  const R = 30, disc: Vec2[] = Array.from({ length: 128 }, (_, i) => [R * Math.cos((i * Math.PI) / 64), R * Math.sin((i * Math.PI) / 64)]);
  const round = (x: number, y: number, r: number): Vec2[] => disc.map(([u, v]) => [x + (u * r) / R, y + (v * r) / R]);
  const smile: Vec2[] = Array.from({ length: 31 }, (_, i) => { const a = Math.PI * (1.2 + (0.6 * i) / 30); return [12 * Math.cos(a), 12 * Math.sin(a)]; });
  const face = [{ outer: disc, holes: [] }], area = (rs: Region[]) => totalArea(rs);
  const trial = (rings: Vec2[][], lines: Vec2[][] = [], mm = 60) => outlineTrial(face, mm, 'lock', undefined, undefined, { rings, lines });
  /** What is pressed besides the rim. */
  const pressed = (t: ReturnType<typeof outlineTrial>, mm = 60) => difference(t.artwork.detail, outlineTrial(face, mm, 'lock').artwork.detail);

  it('nothing inside gives exactly the set without', () => {
    expect(trial([], [])).toEqual(outlineTrial(face, 60, 'lock'));
  });

  it('eyes are pressed whole and a smile as a line as wide as the rim, and the set builds', () => {
    const t = trial([round(-9, 6, 3), round(9, 6, 3)], [smile]);
    expect(t.notes).toEqual([]);
    expect(area(pressed(t))).toBeCloseTo(2 * Math.PI * 9 + area(strokePolylines([smile], studioDefaults.borderWidthMm, [false], 'round', 'round')), 0);
    // Where they were drawn, not mirrored, in the size of the cookie; the cutter is that of the empty cookie.
    const one = trial([round(-9, 6, 3)]), b = bounds(pressed(one))!, half = bounds(pressed(trial([round(-9, 6, 3)], [], 90), 90))!;
    expect([...b.min, ...b.max].map((v) => Math.round(v * 10) / 10)).toEqual([-12, 3, -6, 9]);
    expect([...half.min, ...half.max].map((v) => Math.round(v * 10) / 10)).toEqual([-18, 4.5, -9, 13.5]);
    expect(t.bore).toEqual(outlineTrial(face, 60, 'lock').bore);
    const made = build(t.artwork);
    expect(made.errors).toEqual([]);
    expect(made.cutter).toEqual(build(outlineTrial(face, 60, 'lock').artwork).cutter);
  }, 300_000);

  it('a shape or a line in a pressed shape is left standing', () => {
    const window = area(pressed(trial([round(0, 0, 8), round(0, 0, 4)])));
    expect(window).toBeCloseTo(Math.PI * (64 - 16), 0);
    const bar: Vec2[] = [[-4, 0], [4, 0]], cut = pressed(trial([round(0, 0, 8)], [bar]));
    expect(area(cut)).toBeCloseTo(Math.PI * 64 - area(strokePolylines([bar], studioDefaults.borderWidthMm, [false], 'round', 'round')), 0);
  });

  it('keeps the distance of the rim to the edge, and says so', () => {
    const t = trial([], [[[0, 0], [40, 0]]]);
    expect(t.notes.map((n) => n.code)).toEqual(['edge']);
    expect(area(intersection(t.artwork.detail, difference(face, offset(face, -studioDefaults.borderInsetMm + 0.02, 0.01))))).toBeLessThan(0.01);
  });

  it('thin and crowded parts are made as those of a picture are, and said', () => {
    const { minFeatureWidthMm } = contourDefaults, hair: Vec2[] = [[-8, 0], [8, 0], [8, 0.2], [-8, 0.2]], t = trial([hair]);
    expect(t.notes.map((n) => n.code)).toEqual(['thickened']);
    expect(thinLines(t.artwork.detail, minFeatureWidthMm)).toEqual([]);
    expect(trial([], [[[-8, 0], [8, 0]], [[-8, 1.5], [8, 1.5]]]).notes.map((n) => n.code)).toEqual(['crowded']);
    expect(trial([], [[[-8, 0], [8, 0]], [[-8, 3], [8, 3]]]).notes).toEqual([]);
  });
});

/** A drawn cookie outline (W-63) takes the way of the ready shapes and comes out the same. */
import { beforeAll, describe, expect, it } from 'vitest';
import { bounds, cookieShape, cookieShapeBox, difference, offset, totalArea, type Region, type Vec2 } from '@charm-studio/contours';
import { studioDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type CutterNode, type StampNode } from '@charm-studio/document';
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

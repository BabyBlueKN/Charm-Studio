import { beforeAll, expect, it } from 'vitest';
import { getOC, type Shape3D } from 'replicad';
import { backingMarginMm, difference, mapRegions, offset, rect, silhouetteCutter, stampBacking, type Region } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, DocumentStore, stampSettingsForMount, type StampNode } from '@charm-studio/document';
import { buildStampNode, cookiePreviewRegions, stampParams } from '../src/occt/stampNodes';
import { buildPolySolid } from '../src/occt/faceted';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

it('fills a hole drawn in the plate; only a set older than the current standards keeps it', () => {
  const p = stampParams(stampSettingsForMount('deboss', 'none'));
  const frame = difference([rect(-30, -30, 30, 30)], [rect(-10, -10, 10, 10)]);
  expect(stampBacking([rect(-5, -23, 5, -18)], frame, p)[0]!.holes).toEqual([]);
  const old = stampParams({ ...stampSettingsForMount('deboss', 'none'), standard: 'legacy' });
  expect(stampBacking([rect(-5, -23, 5, -18)], frame, old)[0]!.holes).toHaveLength(1);
});

it.each([-0.2, 0.2, 0.75, 2.5, 5.5])('matches the real cutter with %f mm per side beyond the backing margin', (extra) => {
  const p = stampParams(stampSettingsForMount('deboss', 'none'));
  const h = backingMarginMm(p) + extra;
  const silhouette: Region[] = [{ outer: [[-30,-20],[-20,-30],[20,-30],[30,-20],[30,20],[20,30],[10,30],[h,16],[8,2],[6,-8],[-5,-10],[-8,3],[-h,16],[-12,30],[-20,30],[-30,20]], holes: [] }];
  const store = new DocumentStore(createProject());
  const artwork = { detail: [rect(-5, -23, 5, -18)], silhouette, source: null };
  const ids = commands.addCookieSet(store, { name: 'Bay', hole: false, artwork });
  const node = store.project.nodes[ids.stampId] as StampNode;
  const backing = stampBacking(node.artwork.detail, silhouette, p);
  expect(backing[0]!.holes).toHaveLength(0);
  const settings = { ...defaultCutterSettings(), clearanceMm: 0.45 };
  const cutter = silhouetteCutter(backing, settings);
  expect(cutter.clearanceMeasuredMm).toBeGreaterThanOrEqual(settings.clearanceMm);
  const preview = cookiePreviewRegions(node, settings, true);
  const read = (rs: Region[]) => p.mirror ? mapRegions(rs, ([x, y]) => [-x, y], true) : rs;
  expect(preview.outline).toEqual(read(cutter.inner));
  expect(preview.cutter).toEqual({ edge: read(cutter.edge), lip: read(cutter.lip) });
  expect(cookiePreviewRegions(node, settings).outline).toEqual(preview.outline);
  expect(preview.outline[0]!.holes).toHaveLength(0);
  if (extra < 0) expect(offset(silhouette, backingMarginMm(p))[0]!.holes.length).toBeGreaterThan(0);
  if (extra === 0.2) expect(offset(backing, settings.clearanceMm)[0]!.holes.length).toBeGreaterThan(0);

  // Measure a straight side away from the bay at each change of slope.
  const faces = cutter.solids[0]!.faces;
  const boreX = Math.max(...cutter.inner[0]!.outer.map(([x]) => x));
  for (const [z, wall] of [
    [settings.heightMm, settings.cuttingEdgeMm],
    [settings.lipHeightMm, settings.baseWallMm],
    [settings.lipFlangeMm, settings.baseWallMm + settings.lipExtensionMm],
  ] as const) {
    let maxX = -Infinity;
    for (const face of faces) for (const [x, , height] of face.outer) if (height === z) maxX = Math.max(maxX, x);
    expect(Math.abs(maxX - boreX - wall)).toBeLessThan(0.01);
  }
  checkSolid(buildPolySolid(faces));
  const stamp = buildStampNode(node);
  checkSolid(stamp.shape ?? stamp.makeShape!());
}, 120000);

function checkSolid(solid: Shape3D) {
  const check = new (getOC().BRepCheck_Analyzer)(solid.wrapped as never, true, false, false);
  try {
    expect(check.IsValid()).toBe(true);
  } finally {
    check.delete();
    solid.delete();
  }
}

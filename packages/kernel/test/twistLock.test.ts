import { beforeAll, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject, validateHandleSettings, type ProfileRegion } from '@charm-studio/document';
import { measureVolume, makeBox } from 'replicad';
import { setupOCCT } from './helpers';
import { buildCutterNode, buildStampNode, buildHandleNode, stampParams } from '../src/occt/stampNodes';
import { centroid, difference, mapRegions, recessFits, stampBacking } from '@charm-studio/contours';

beforeAll(setupOCCT);
const square = (r: number): ProfileRegion => ({ outer: [[-r,-r],[r,-r],[r,r],[-r,r]], holes: [] });
const buildSet = (standard?: 'V6.0') => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Review', standard, artwork: { source: null, detail:[square(18)], silhouette:[square(22)] } });
  const project = parseProject(serializeProject(store.project));
  const stamp = project.nodes[ids.stampId]!, handle = project.nodes[ids.handleId!]!;
  if (stamp.kind !== 'stamp' || handle.kind !== 'handle') throw Error('missing parts');
  return { stamp, handle };
};
// Volumes are cross-checked against the CadQuery generators (click61_fit.py: handle 4256.93 mm³, 35 mm coupon 3332.36 mm³).
it.each([
  ['V6.1', undefined, 4256.93, 3332.358, 5.66],
  ['V6.0', 'V6.0' as const, 4417.832, 3332.831, 5.98],
])('builds the reviewed %s upright solid and circular mount from a saved set', (revision, standard, handleVolume, couponVolume, base) => {
  const { stamp, handle } = buildSet(standard);
  expect(handle.settings.standard).toBe(revision);
  expect(stamp.settings.standard).toBe(revision);
  expect(handle.settings.baseThicknessMm).toBeCloseTo(base, 6);
  const h = buildHandleNode(handle.settings).shape!;
  expect(measureVolume(h)).toBeCloseTo(handleVolume, 0);
  expect(h.boundingBox.bounds[0][2]).toBeCloseTo(0,4);
  const part = buildStampNode(stamp);
  expect(part.info.minRemainingMm).toBe(1.5);
  const sample = part.shape!.intersect(makeBox([-17.5,-17.5,0],[17.5,17.5,4]));
  expect(measureVolume(sample)).toBeCloseTo(couponVolume, 1);
  stamp.settings.recess.manual = { x: 18, y: 0, angleDeg: 45 };
  if (revision === 'V6.0') expect(() => buildStampNode(stamp)).toThrow(/V6 needs/);
  else {
    // V6.1 ignores a saved manual pose: the handle stays on the balance point and locks horizontally (0°).
    const kept = buildStampNode(stamp);
    expect(kept.info.recessX).toBeCloseTo(0, 6);
    expect(kept.info.recessY).toBeCloseTo(0, 6);
    expect(kept.info.recessAngleDeg).toBe(0);
    expect(measureVolume(kept.shape!.intersect(makeBox([-17.5,-17.5,0],[17.5,17.5,4])))).toBeCloseTo(couponVolume, 1);
  }
});

it('keeps V6.0 and V6.1 handles distinct and matched to their own stamp revision', () => {
  const a = buildSet('V6.0').handle, b = buildSet().handle;
  if (a.kind !== 'handle' || b.kind !== 'handle') throw Error('missing handle');
  const ha = buildHandleNode(a.settings).shape!, hb = buildHandleNode(b.settings).shape!;
  // V6.1 inserts 1.96 mm (0.54 mm floor gap, seat on a 0.16 mm layer boundary) against V6.0's 2.28 mm, so it stands 0.32 mm lower.
  expect(ha.boundingBox.bounds[1][2] - hb.boundingBox.bounds[1][2]).toBeCloseTo(0.32, 3);
  expect(validateHandleSettings({ ...b.settings, baseThicknessMm: a.settings.baseThicknessMm })).toMatch(/fixed dimensions/);
});

it('defaults to a continuous 1.5 mm web under the V6 engraving', () => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Engraved', mode: 'emboss',
    artwork: { source: null, detail: [square(8)], silhouette: [square(22)] } });
  const stamp = store.project.nodes[ids.stampId]!;
  if (stamp.kind !== 'stamp') throw Error('missing stamp');
  expect(stamp.settings.backingMm).toBe(7);
  expect(buildStampNode(stamp).info.minRemainingMm).toBe(1.5);
});

it('grows a thin V6.1 backing for the Ø30 mount and keeps the cutter on it; V6.0 is unchanged', () => {
  const strip: ProfileRegion = { outer: [[-30,-3],[30,-3],[30,3],[-30,3]], holes: [] };
  const make = (standard?: 'V6.0') => {
    const store = new DocumentStore(createProject());
    const ids = commands.addCookieSet(store, { name: 'Strip', standard, artwork: { source: null, detail: [strip], silhouette: [strip] } });
    return { store, ids };
  };
  const v61 = make();
  const stamp = v61.store.project.nodes[v61.ids.stampId]!, cutter = v61.store.project.nodes[v61.ids.cutterId!]!;
  if (stamp.kind !== 'stamp' || cutter.kind !== 'cutter') throw Error('missing parts');
  const built = buildStampNode(stamp);
  expect(built.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
  expect(built.info.minRemainingMm).toBe(1.5);
  // The mount (Ø30 + 2 × 2 mm margin) fits inside the grown backing, and the cutter is fitted around that backing.
  const sb = built.shape!.boundingBox.bounds;
  expect(sb[1][1] - sb[0][1]).toBeGreaterThanOrEqual(34 - 1e-3);
  // Grown around the strip's balance point (its centre), not beside it.
  expect(built.info.recessX).toBeCloseTo(0, 6);
  expect(built.info.recessY).toBeCloseTo(0, 6);
  expect(sb[1][1] + sb[0][1]).toBeCloseTo(0, 3);
  const cb = buildCutterNode(cutter, v61.store.project.nodes).makeShape!().boundingBox.bounds;
  expect(cb[1][1] - cb[0][1]).toBeGreaterThan(34);
  const v60 = make('V6.0');
  const old = v60.store.project.nodes[v60.ids.stampId]!;
  if (old.kind !== 'stamp') throw Error('missing stamp');
  expect(() => buildStampNode(old)).toThrow(/V6 needs/);
});

it('refuses a V6 backing that leaves too little web under the engravings, saying how much remains', () => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Thin', mode: 'emboss', stampSettings: { backingMm: 5.5 },
    artwork: { source: null, detail: [square(8)], silhouette: [square(22)] } });
  const stamp = store.project.nodes[ids.stampId]!;
  if (stamp.kind !== 'stamp') throw Error('missing stamp');
  expect(() => buildStampNode(stamp)).toThrow(/Only 0\.00 mm would remain under the engravings.*at least 1\.5 mm/);
});

// Lopsided artwork: a 20 mm square and a 4 mm square 22 mm apart. The raised tops balance at
// x = (−20 × 400 + 12 × 16) / 416 = −18.769 mm, mirrored to +18.769 on the stamp.
const big: ProfileRegion = { outer: [[-30,-10],[-10,-10],[-10,10],[-30,10]], holes: [] };
const small: ProfileRegion = { outer: [[10,-2],[14,-2],[14,2],[10,2]], holes: [] };
const lopsided = (opts: { mode?: 'emboss' } = {}) => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Lopsided', mode: opts.mode,
    artwork: { source: null, detail: [big, small], silhouette: [big, small] } });
  const stamp = store.project.nodes[ids.stampId]!;
  if (stamp.kind !== 'stamp') throw Error('missing stamp');
  return stamp;
};
const mountSpec = { circular: true, widthMm: 30, lengthMm: 30, depthMm: 2.5, marginMm: 2 };

it('centres the V6.1 handle on the pressing balance point of lopsided artwork and grows the backing there', () => {
  const stamp = lopsided();
  expect(stamp.settings.mirror).toBe(true);
  const built = buildStampNode(stamp);
  expect(built.info.recessX).toBeCloseTo(7808 / 416, 6);
  expect(built.info.recessY).toBeCloseTo(0, 6);
  expect([built.info.balanceX, built.info.balanceY]).toEqual([built.info.recessX, built.info.recessY]);
  expect(built.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
  const backing = stampBacking(stamp.artwork.detail, stamp.artwork.silhouette, stampParams(stamp.settings));
  expect(recessFits(backing, { center: [built.info.recessX!, 0], angleDeg: 0 }, mountSpec)).toBe(true);
});

it('settles the embossed V6.1 handle on the balance point of the grown stamp face', () => {
  const stamp = lopsided({ mode: 'emboss' });
  const built = buildStampNode(stamp);
  const p = stampParams(stamp.settings);
  const backing = stampBacking(stamp.artwork.detail, stamp.artwork.silhouette, p);
  // The face that touches the dough is the backing minus the engravings; the handle sits on its centroid.
  const face = difference(backing, mapRegions([big, small], ([x, y]) => [-x, y], true));
  const c = centroid(face)!;
  expect(built.info.recessX).toBeCloseTo(c[0], 6);
  expect(built.info.recessY).toBeCloseTo(c[1], 6);
  expect(recessFits(backing, { center: c, angleDeg: 0 }, mountSpec)).toBe(true);
});

it('enlarges a fitted backing shape around the balance point, and refuses a fixed size rather than move the handle', () => {
  const base = lopsided();
  const withBacking = (b: Partial<typeof base.settings.backing>) => ({ ...base, settings: { ...base.settings, backing: { ...base.settings.backing, ...b } } });
  const fitted = withBacking({ shape: 'circle', sizing: 'auto' });
  const grown = buildStampNode(fitted);
  expect(grown.info.recessX).toBeCloseTo(7808 / 416, 6);
  expect(grown.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
  const fixed = withBacking({ shape: 'rectangle', sizing: 'manual', widthMm: 52, heightMm: 30 });
  expect(() => buildStampNode(fixed)).toThrow(/must sit on the stamp's pressing balance point \(18\.8, 0\.0 mm\).*never moved off the balance point/);
});

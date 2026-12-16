import { beforeAll, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject, validateHandleSettings, type ProfileRegion } from '@charm-studio/document';
import { measureVolume, makeBox } from 'replicad';
import { setupOCCT } from './helpers';
import { buildCutterNode, buildStampNode, buildHandleNode, stampParams } from '../src/occt/stampNodes';
import { centroid, difference, mapRegions, recessFits, stampBacking } from '@charm-studio/contours';

beforeAll(setupOCCT);
// V7 and V7.1 35 mm coupon volumes, measured from the compiled tools and cross-checked in wedge.py (4 mm backing minus the Ø15 × 2.5 recess with its tabs, ramps and stops).
const V7_COUPON = 4491.509, V71_COUPON = 4493.233;
const square = (r: number): ProfileRegion => ({ outer: [[-r,-r],[r,-r],[r,r],[-r,r]], holes: [] });
type Rev = 'V6.0' | 'V6.1' | 'V7' | undefined;
const buildSet = (standard?: Rev) => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Review', standard, artwork: { source: null, detail:[square(18)], silhouette:[square(22)] } });
  const project = parseProject(serializeProject(store.project));
  const stamp = project.nodes[ids.stampId]!, handle = project.nodes[ids.handleId!]!;
  if (stamp.kind !== 'stamp' || handle.kind !== 'handle') throw Error('missing parts');
  return { stamp, handle };
};
// Handle volumes are cross-checked against the CadQuery generators (wedge.py 1346.0 mm³, click61_fit.py 4256.93 mm³).
it.each([
  ['V7.1', undefined, 1346.03, V71_COUPON, 2.22],
  ['V7', 'V7' as const, 1346.03, V7_COUPON, 2.22],
  ['V6.1', 'V6.1' as const, 4256.93, 3332.358, 5.66],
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
    // V7 and V6.1 ignore a saved manual pose: the handle stays on the balance point and locks horizontally (0°).
    const kept = buildStampNode(stamp);
    expect(kept.info.recessX).toBeCloseTo(0, 6);
    expect(kept.info.recessY).toBeCloseTo(0, 6);
    expect(kept.info.recessAngleDeg).toBe(0);
    expect(measureVolume(kept.shape!.intersect(makeBox([-17.5,-17.5,0],[17.5,17.5,4])))).toBeCloseTo(couponVolume, 1);
  }
});

it('builds the flat handle V7.1F: the V7.1 handle above the stamp, on a flat base, for a stamp with no recess', () => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Flat', hole: false, handle: true, stampSettings: { backingMm: 2 }, artwork: { source: null, detail: [square(18)], silhouette: [square(22)] } });
  const stamp = store.project.nodes[ids.stampId]!, handle = store.project.nodes[ids.handleId!]!;
  if (stamp.kind !== 'stamp' || handle.kind !== 'handle') throw Error('missing parts');
  expect(handle.settings.standard).toBe('V7.1F');
  const flat = buildHandleNode(handle.settings).shape!, lock = buildHandleNode(buildSet().handle.settings).shape!;
  // Its height on the stamp is what the recessed handle shows above it: 17.22 less the 2.12 inserted.
  const z = (s: typeof flat) => s.boundingBox.bounds;
  expect(z(flat)[0][2]).toBeCloseTo(0, 4);
  expect(z(flat)[1][2]).toBeCloseTo(15.1, 3);
  expect(z(flat)[1][2]).toBeCloseTo(z(lock)[1][2] - 2.12, 3);
  expect(measureVolume(flat)).toBeCloseTo(1038.45, 0);
  // The whole Ø15 underside is the glue face.
  expect(measureVolume(flat.clone().intersect(makeBox([-10, -10, 0], [10, 10, 0.05])))).toBeCloseTo(Math.PI * 7.5 ** 2 * 0.05, 1);
  // A 2 mm backing with nothing cut out of it.
  const part = buildStampNode(stamp);
  expect(part.info.recessX).toBeUndefined();
  expect(measureVolume(part.makeShape!().intersect(makeBox([-17.5, -17.5, 0], [17.5, 17.5, 2])))).toBeCloseTo(35 * 35 * 2, 1);
});

it('the hole switched on leaves an engraved stamp that builds, at depths that do not add up exactly in binary', () => {
  for (const detailMm of [3.1, 3.6]) {
    const store = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(store, { name: 'Engraved', mode: 'emboss', hole: false, handle: false, stampSettings: { detailMm }, artwork: { source: null, detail: [square(12)], silhouette: [square(22)] } });
    commands.setSetParts(store, stampId, { hole: true });
    const stamp = store.project.nodes[stampId]!;
    if (stamp.kind !== 'stamp') throw Error('missing stamp');
    expect(buildStampNode(stamp).info.minRemainingMm).toBeCloseTo(1.5, 6);
  }
});

it('keeps V7.1 handles distinct from V6 and matched to their own stamp revision', () => {
  const v7 = buildSet().handle, v61 = buildSet('V6.1').handle;
  if (v7.kind !== 'handle' || v61.kind !== 'handle') throw Error('missing handle');
  const h7 = buildHandleNode(v7.settings).shape!.boundingBox.bounds;
  // 17.22 mm tall (2.12 inserted + 15.1 above the stamp) against V6.1's 20.66, and Ø15 against Ø30.
  expect(h7[1][2] - h7[0][2]).toBeCloseTo(17.22, 3);
  expect(h7[1][0] - h7[0][0]).toBeCloseTo(15, 3);
  expect(validateHandleSettings({ ...v7.settings, baseThicknessMm: v61.settings.baseThicknessMm })).toMatch(/V7\.1 has fixed dimensions/);
});

it('keeps V6.0 and V6.1 handles distinct and matched to their own stamp revision', () => {
  const a = buildSet('V6.0').handle, b = buildSet('V6.1').handle;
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

it.each([
  ['V7.1', undefined, 19],
  ['V6.1', 'V6.1' as const, 34],
])('grows a thin %s backing for its mount and keeps the cutter on it; V6.0 is unchanged', (_rev, standard, clear) => {
  const strip: ProfileRegion = { outer: [[-30,-3],[30,-3],[30,3],[-30,3]], holes: [] };
  const make = (standard?: Rev) => {
    const store = new DocumentStore(createProject());
    const ids = commands.addCookieSet(store, { name: 'Strip', standard, artwork: { source: null, detail: [strip], silhouette: [strip] } });
    return { store, ids };
  };
  const v = make(standard);
  const stamp = v.store.project.nodes[v.ids.stampId]!, cutter = v.store.project.nodes[v.ids.cutterId!]!;
  if (stamp.kind !== 'stamp' || cutter.kind !== 'cutter') throw Error('missing parts');
  const built = buildStampNode(stamp);
  expect(built.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
  expect(built.info.minRemainingMm).toBe(1.5);
  // The clear area (mount + 2 × 2 mm margin) fits inside the grown backing, and the cutter is fitted around that backing.
  const sb = built.shape!.boundingBox.bounds;
  expect(sb[1][1] - sb[0][1]).toBeGreaterThanOrEqual(clear - 1e-3);
  expect(sb[1][1] - sb[0][1]).toBeLessThan(clear + 2);
  // Grown around the strip's balance point (its centre), not beside it.
  expect(built.info.recessX).toBeCloseTo(0, 6);
  expect(built.info.recessY).toBeCloseTo(0, 6);
  expect(sb[1][1] + sb[0][1]).toBeCloseTo(0, 3);
  const cb = buildCutterNode(cutter, v.store.project.nodes).makeShape!().boundingBox.bounds;
  expect(cb[1][1] - cb[0][1]).toBeGreaterThan(clear);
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
const lopsided = (opts: { mode?: 'emboss'; standard?: Rev } = {}) => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Lopsided', mode: opts.mode, standard: opts.standard,
    artwork: { source: null, detail: [big, small], silhouette: [big, small] } });
  const stamp = store.project.nodes[ids.stampId]!;
  if (stamp.kind !== 'stamp') throw Error('missing stamp');
  return stamp;
};
const mountOf = (d: number) => ({ circular: true, widthMm: d, lengthMm: d, depthMm: 2.5, marginMm: 2 });
const revs = [['V7.1', undefined, 15], ['V6.1', 'V6.1' as const, 30]] as const;

it.each(revs)('centres the %s handle on the pressing balance point of lopsided artwork and grows the backing there', (_r, standard, d) => {
  const mountSpec = mountOf(d);
  const stamp = lopsided({ standard });
  expect(stamp.settings.mirror).toBe(true);
  const built = buildStampNode(stamp);
  expect(built.info.recessX).toBeCloseTo(7808 / 416, 6);
  expect(built.info.recessY).toBeCloseTo(0, 6);
  expect([built.info.balanceX, built.info.balanceY]).toEqual([built.info.recessX, built.info.recessY]);
  // V6.1's Ø34 clear area needs more backing there; V7's Ø19 already fits on the 20 mm square.
  if (d === 30) expect(built.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
  const backing = stampBacking(stamp.artwork.detail, stamp.artwork.silhouette, stampParams(stamp.settings));
  expect(recessFits(backing, { center: [built.info.recessX!, 0], angleDeg: 0 }, mountSpec)).toBe(true);
});

it.each(revs)('settles the embossed %s handle on the balance point of the grown stamp face', (_r, standard, d) => {
  const mountSpec = mountOf(d);
  const stamp = lopsided({ mode: 'emboss', standard });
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
  const base = lopsided({ standard: 'V6.1' });
  const withBacking = (b: Partial<typeof base.settings.backing>) => ({ ...base, settings: { ...base.settings, backing: { ...base.settings.backing, ...b } } });
  const fitted = withBacking({ shape: 'circle', sizing: 'auto' });
  const grown = buildStampNode(fitted);
  expect(grown.info.recessX).toBeCloseTo(7808 / 416, 6);
  expect(grown.issues.map((i) => i.code)).toContain('backing-grown-for-recess');
  const fixed = withBacking({ shape: 'rectangle', sizing: 'manual', widthMm: 52, heightMm: 30 });
  expect(() => buildStampNode(fixed)).toThrow(/must sit on the stamp's pressing balance point \(18\.8, 0\.0 mm\).*never moved off the balance point/);
});

it('refuses a fixed V7.1 backing too small for the Ø19 clear area on the balance point instead of moving the handle', () => {
  const strip: ProfileRegion = { outer: [[-30,-3],[30,-3],[30,3],[-30,3]], holes: [] };
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Strip', artwork: { source: null, detail: [strip], silhouette: [strip] } });
  const st = store.project.nodes[ids.stampId]!;
  if (st.kind !== 'stamp') throw Error('missing stamp');
  const fixed = { ...st, settings: { ...st.settings, backing: { ...st.settings.backing, shape: 'rectangle' as const, sizing: 'manual' as const, widthMm: 66, heightMm: 14 } } };
  expect(() => buildStampNode(fixed)).toThrow(/V7\.1 handle must sit on the stamp's pressing balance point \(0\.0, 0\.0 mm\).*Ø19\.00/);
});

import { beforeAll, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject, validateHandleSettings, type ProfileRegion } from '@charm-studio/document';
import { measureVolume, makeBox } from 'replicad';
import { setupOCCT } from './helpers';
import { buildCutterNode, buildStampNode, buildHandleNode } from '../src/occt/stampNodes';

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
  stamp.settings.recess.manual = { x: 18, y: 0, angleDeg: 0 };
  expect(() => buildStampNode(stamp)).toThrow(/V6 needs/);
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

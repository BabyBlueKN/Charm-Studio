import { beforeAll, expect, it } from 'vitest';
import { measureVolume } from 'replicad';
import { lockParts } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type CutterNode, type ProfileRegion, type StampMode, type StampNode } from '@charm-studio/document';
import { setupOCCT } from './helpers';
import { Evaluator } from '../src';
import { buildCutterNode, buildStampNode } from '../src/occt/stampNodes';
import { lockPart } from '../src/occt/duolock';

beforeAll(setupOCCT);
const circle = (r: number): ProfileRegion => ({ outer: Array.from({ length: 128 }, (_, i) => [r * Math.cos((i * Math.PI) / 64), r * Math.sin((i * Math.PI) / 64)] as [number, number]), holes: [] });
const set = (r = 30, mode: StampMode = 'deboss') => {
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Lock', mode, handle: false, hole: true, artwork: { source: null, detail: [circle(r * 0.5)], silhouette: [circle(r)] } });
  const run = async () => {
    const ev = new Evaluator();
    return (await ev.evaluate({ generation: 1, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] })).results;
  };
  const volumes = () => {
    const st = s.project.nodes[ids.stampId]!, c = s.project.nodes[ids.cutterId!]!;
    if (st.kind !== 'stamp' || c.kind !== 'cutter') throw new Error('missing parts');
    const a = buildStampNode(st).shape ?? buildStampNode(st).makeShape!(), b = buildCutterNode(c, s.project.nodes).makeShape!();
    return { stamp: measureVolume(a), cutter: measureVolume(b) };
  };
  return { s, ...ids, run, volumes };
};

it.each(['deboss', 'emboss'] as const)('%s: the lock cuts two grooves in the stamp and gives the cutter two ears; off brings both back', async (mode) => {
  const t = set(30, mode), plain = t.volumes();
  commands.setSetParts(t.s, t.stampId, { duoLock: true });
  expect((await t.run()).map((r) => r.error ?? null)).toEqual([null, null]);
  const locked = t.volumes();
  if (mode === 'deboss') expect(plain.stamp - locked.stamp).toBeGreaterThan(50);
  // Two ears with their holes: about 124 mm3 each (docs/research/duolock).
  expect(locked.cutter - plain.cutter).toBeGreaterThan(200);
  commands.setSetParts(t.s, t.stampId, { duoLock: false, keepLockHoles: true });
  expect((await t.run()).map((r) => r.error ?? null)).toEqual([null, null]);
  expect(t.volumes().cutter).toBeCloseTo(locked.cutter, 3);
  commands.setSetParts(t.s, t.stampId, { keepLockHoles: false });
  expect(t.volumes().cutter).toBeCloseTo(plain.cutter, 3);
});

it('says why when there is no room, on the stamp and on its cutter', async () => {
  const t = set(13);
  commands.setSetParts(t.s, t.stampId, { duoLock: true });
  const errors = (await t.run()).map((r) => r.error ?? '');
  expect(errors).toHaveLength(2);
  for (const e of errors) expect(e).toMatch(/turn the lock off/);
});

it('a cutter of another size is refused instead of getting holes in the wrong place', () => {
  const t = set();
  commands.setSetParts(t.s, t.stampId, { duoLock: true });
  commands.setCutterSettings(t.s, t.cutterId!, { clearanceMm: 4 });
  expect(() => t.volumes()).toThrow(/do not fit this cutter/);
});

it('refuses a cutter that another locking stamp borrows, and a cutter too low for the dough', async () => {
  const square = (w: number, h: number, y = 0): ProfileRegion => ({ outer: [[-w, y - h], [w, y - h], [w, y + h], [-w, y + h]], holes: [] });
  const s = new DocumentStore(createProject());
  const make = (y: number) => commands.addCookieSet(s, { name: 'Pair', mode: 'deboss', handle: false, hole: true, artwork: { source: null, detail: [square(15, 4, y)], silhouette: [circle(20)] } });
  const a = make(0), b = make(9);
  for (const id of [a.stampId, b.stampId]) commands.setStampSettings(s, id, { backing: { ...(s.project.nodes[id] as StampNode).settings.backing, shape: 'circle', sizing: 'manual', widthMm: 70, heightMm: 70 } });
  commands.setSetParts(s, b.stampId, { duoLock: true });
  commands.setSetParts(s, a.stampId, { duoLock: true });
  const cut = () => buildCutterNode(s.project.nodes[a.cutterId!] as CutterNode, s.project.nodes);
  expect(cut).not.toThrow();
  // Its own cutter goes: from here on it would borrow the other one.
  commands.setSetParts(s, b.stampId, { cutter: false });
  expect(cut).toThrow(/would not line up/);
  commands.setSetParts(s, b.stampId, { duoLock: false });
  expect(cut).not.toThrow();
  expect(() => commands.setSetParts(s, b.stampId, { duoLock: true })).toThrow(/cookie cutter of its own/);
  commands.setCutterSettings(s, a.cutterId!, { heightMm: 10 });
  expect(cut).toThrow(/at least 11\.25 mm tall/);
});

it('V6.1 stamps keep the lock clear of their 30 mm handle', () => {
  const s = new DocumentStore(createProject());
  const small = commands.addCookieSet(s, { name: 'Old', standard: 'V6.1', artwork: { source: null, detail: [circle(5)], silhouette: [circle(20)] } });
  const large = commands.addCookieSet(s, { name: 'Old', standard: 'V6.1', artwork: { source: null, detail: [circle(5)], silhouette: [circle(40)] } });
  for (const id of [small.stampId, large.stampId]) commands.setSetParts(s, id, { duoLock: true });
  expect(() => buildStampNode(s.project.nodes[small.stampId] as StampNode)).toThrow(/turn the lock off/i);
  expect(() => buildStampNode(s.project.nodes[large.stampId] as StampNode)).not.toThrow();
});

it('keeps what the stamp asks for above the grooves, and reports what is left', () => {
  const t = set(30, 'emboss');
  commands.setSetParts(t.s, t.stampId, { hole: false });
  commands.setStampSettings(t.s, t.stampId, { minRemainingMm: 3, backingMm: 6.55 });
  commands.setSetParts(t.s, t.stampId, { duoLock: true });
  const st = t.s.project.nodes[t.stampId] as StampNode;
  expect(st.settings.backingMm).toBeCloseTo(st.settings.detailMm + 2.05 + 3, 6);
  expect(buildStampNode(st).info.minRemainingMm).toBeCloseTo(3, 6);
});

it('builds every loose part, with the outline the plate is planned with', async () => {
  const s = new DocumentStore(createProject());
  commands.addLockParts(s, lockParts.map((p, i) => ({ part: p.id, at: [i * 40, 0] as const })));
  const r = (await new Evaluator().evaluate({ generation: 1, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] })).results;
  expect(r.map((x) => x.error ?? null)).toEqual([null, null, null, null]);
  for (const p of lockParts) {
    const shape = lockPart(p.id), [a, b] = shape.boundingBox.bounds;
    expect(a[2]).toBeCloseTo(0, 6);
    expect(b[0]).toBeCloseTo(p.widthMm / 2, 2);
    expect(a[0]).toBeCloseTo(-p.widthMm / 2, 2);
    expect(b[1]).toBeCloseTo(p.depthMm / 2, 2);
    shape.delete();
  }
});

import { beforeAll, expect, it } from 'vitest';
import { measureVolume } from 'replicad';
import { lockParts } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type ProfileRegion, type StampMode } from '@charm-studio/document';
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

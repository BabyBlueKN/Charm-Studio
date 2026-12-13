/** Kernel regression tests for the whole-repository review (Codex, 2026-12-11). */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { commands, createProject, defaultFeature, defaultTextSpec, DocumentStore, type ProfileRegion } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

let gen = 5000;
const evaluate = (ev: Evaluator, s: DocumentStore) => ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] });

/** Counts calls of `method` on replicad solids (objects of the sample's class) while `fn` runs. */
async function counting<T>(method: 'clone' | 'delete', sample: object, fn: () => Promise<T>): Promise<{ result: T; calls: number }> {
  let proto: object | null = sample;
  while (proto && !Object.prototype.hasOwnProperty.call(proto, method)) proto = Object.getPrototypeOf(proto);
  if (!proto) throw new Error(`no ${method}`);
  const original = (proto as Record<string, (...a: unknown[]) => unknown>)[method]!;
  let calls = 0;
  (proto as Record<string, unknown>)[method] = function (this: unknown, ...a: unknown[]) {
    if (this instanceof (sample.constructor as new () => object)) calls++;
    return original.apply(this, a);
  };
  try {
    return { result: await fn(), calls };
  } finally {
    (proto as Record<string, unknown>)[method] = original;
  }
}

/** A built shape of the evaluator, to find replicad's prototypes. */
async function sampleShape(): Promise<Shape3D> {
  const ev = new Evaluator();
  const s = new DocumentStore(createProject());
  const b = commands.addPrimitive(s, 'box', { params: { width: 5, depth: 5, height: 5 } });
  await evaluate(ev, s);
  const r = await (ev as unknown as { build: (...a: unknown[]) => Promise<{ shape: Shape3D }> }).build(s.project.nodes, b, (ev as unknown as { geomKey: (...a: unknown[]) => string }).geomKey(s.project.nodes, b, new Map()), new Map(), { built: 0, hits: 0 });
  return r.shape;
}

describe('OCCT memory is released (review 2026-12-11)', () => {
  it('measuring the distance between two objects clones each object once, not twice', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 } });
    const b = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [30, 0, 0] });
    await evaluate(ev, s);
    const { result, calls } = await counting('clone', await sampleShape(), () => ev.properties({ nodes: s.project.nodes, rootIds: s.project.rootIds, ids: [a, b] }));
    expect(calls).toBe(2); // the two placed copies, which are freed afterwards
    expect(result.distance!.mm).toBeGreaterThan(0);
  });

  it('two overlapping objects still measure 0 mm apart', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 } });
    const b = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [5, 0, 0] });
    await evaluate(ev, s);
    const pr = await ev.properties({ nodes: s.project.nodes, rootIds: s.project.rootIds, ids: [a, b] });
    expect(pr.distance!.mm).toBe(0);
  });

  it('a build superseded just before its features are applied frees the solid it built', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 10 } });
    commands.addFeature(s, box, { ...defaultFeature('fillet'), radiusMm: 2, edges: 'vertical' } as never);
    const g = ++gen;
    ev.onCheckpoint = () => ev.supersede(g + 1); // the first checkpoint is the one before the features
    const { result, calls } = await counting('delete', await sampleShape(), () =>
      ev.evaluate({ generation: g, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] }),
    );
    ev.onCheckpoint = undefined;
    expect(result.cancelled).toBe(true);
    expect(calls).toBe(1); // the box built for the feature, freed when the newer edit took over
    expect(ev.stats().shapes).toBe(0); // and nothing was cached for it
  });
});

describe('cached results belong to their own node (review 2026-12-11)', () => {
  it('two empty text objects of the same height keep their own error message', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const empty = commands.addText(s, { text: defaultTextSpec('   '), regions: [] as ProfileRegion[] });
    const noGlyphs = commands.addText(s, { text: defaultTextSpec('Hello', 'none', 'Missing Font'), regions: [] as ProfileRegion[], offset: [40, 0, 0] });
    const r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === empty)!.error).toBe('The text is empty.');
    expect(r.results.find((x) => x.id === noGlyphs)!.error).toMatch(/No letters could be drawn with Missing Font/);
  });

  // Round 2: a group's cached error embedded its failing child's name, so another group with the same
  // geometry, or the same group after a rename, showed the wrong name.
  it('a group error names its own failing child, also after a rename and when nested', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const groupWithEmptyText = (name: string, x: number) => {
      const box = commands.addPrimitive(s, 'box', { params: { width: 4, depth: 4, height: 4 }, offset: [x, 0, 0] });
      const t = commands.addText(s, { text: defaultTextSpec('   '), regions: [] as ProfileRegion[], offset: [x, 0, 0] });
      commands.rename(s, t, name);
      return { g: commands.group(s, [box, t]), t };
    };
    const a = groupWithEmptyText('Alpha label', 0);
    const b = groupWithEmptyText('Beta label', 0);
    let r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === a.g)!.error).toBe('"Alpha label": The text is empty.');
    expect(r.results.find((x) => x.id === b.g)!.error).toBe('"Beta label": The text is empty.');
    commands.rename(s, b.t, 'Gamma label');
    r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === b.g)!.error).toBe('"Gamma label": The text is empty.');
    const outer = commands.group(s, [a.g]);
    commands.rename(s, a.g, 'Inner group');
    r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === outer)!.error).toBe('"Inner group": "Alpha label": The text is empty.');
  });

  it('a feature error names the failing feature by its own position, whatever is suppressed', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { params: { width: 4, depth: 4, height: 4 } });
    const b = commands.addPrimitive(s, 'box', { params: { width: 4, depth: 4, height: 4 }, offset: [20, 0, 0] });
    const big = { ...defaultFeature('fillet'), radiusMm: 5, edges: 'all' } as never;
    commands.addFeature(s, a, big); // feature 1 fails
    const off = commands.addFeature(s, b, { ...defaultFeature('fillet'), radiusMm: 0.5, edges: 'vertical' } as never);
    commands.updateFeature(s, b, off, { suppressed: true });
    commands.addFeature(s, b, big); // feature 2 fails (feature 1 is suppressed)
    const r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === a)!.error).toMatch(/^Feature 1:/);
    expect(r.results.find((x) => x.id === b)!.error).toMatch(/^Feature 2:/);
  });

  it('a stamp edit that cannot change its backing keeps the cutter cached; one that can rebuilds it', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const sq: ProfileRegion[] = [{ outer: [[0, 0], [30, 0], [30, 20], [0, 20]], holes: [] }];
    const ids = commands.addCookieSet(s, { name: 'Box', artwork: { detail: sq, silhouette: sq, source: null }, handle: false });
    const key = (r: Awaited<ReturnType<typeof evaluate>>, id: string) => r.results.find((x) => x.id === id)!.geomKey;
    const r0 = await evaluate(ev, s);
    commands.setStampSettings(s, ids.stampId, { minRemainingMm: 1.6, minFaceWallMm: 0.9 });
    const r1 = await evaluate(ev, s);
    expect(key(r1, ids.stampId)).not.toBe(key(r0, ids.stampId));
    expect(key(r1, ids.cutterId!)).toBe(key(r0, ids.cutterId!));
    expect(r1.timings.built).toBe(1); // the stamp only
    commands.setStampSettings(s, ids.stampId, { backingClearanceMm: 3 });
    const r2 = await evaluate(ev, s);
    expect(key(r2, ids.cutterId!)).not.toBe(key(r1, ids.cutterId!));
    expect(r2.results.find((x) => x.id === ids.cutterId)!.bounds!.max[0] - r2.results.find((x) => x.id === ids.cutterId)!.bounds!.min[0]).toBeGreaterThan(
      r1.results.find((x) => x.id === ids.cutterId)!.bounds!.max[0] - r1.results.find((x) => x.id === ids.cutterId)!.bounds!.min[0] + 1.9,
    );
  }, 120000);

  it('the transformed-bounds memo of faceted parts stays bounded', () => {
    const ev = new Evaluator();
    const faces = [{ outer: [[0, 0, 0], [10, 0, 0], [10, 10, 0]] as [number, number, number][], holes: [] }];
    const entry = { shape: {}, volume: 1, localBounds: { min: [0, 0, 0], max: [10, 10, 0] }, faces };
    const wb = (ev as unknown as { worldBounds: (k: string, e: unknown, c: unknown[]) => unknown }).worldBounds.bind(ev);
    for (let i = 0; i < 2100; i++) wb('k', entry, [{ position: [0, 0, 0], rotation: [0, 0, i * 0.1], scale: [1, 1, 1], mirror: [false, false, false] }]);
    expect(ev.boundsMemoSize()).toBeLessThanOrEqual(2000);
  });
});


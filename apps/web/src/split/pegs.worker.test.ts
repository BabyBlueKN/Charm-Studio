/**
 * The parts as they are finished beside the model's own worker: pegs, pockets for magnets, rooms inside. Run here, on a figure made here:
 * a block with a head on top, an arm on each side and a foot below, cut off flat one after the other.
 */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { connect, cutAtPlane, cutInlay, keepJoints, loadEngine, volume, type Engine, type Magnet, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { PegWorkerApi } from './pegs.worker';
import { pegsAt } from './newSize';
import { goOn } from './magnets';
import { isHand, jointKey, readOverride } from './recipe';

let api!: PegWorkerApi;
vi.mock('comlink', () => ({ expose: (a: PegWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./pegs.worker');

type Mesh = TriMesh & { source: Int32Array };
let engine: Engine, parts: Mesh[];
/** Body, head, right arm, left arm, foot, and a small ear that touches the head and the right arm. */
beforeAll(async () => {
  engine = await loadEngine();
  const M = engine.Manifold, box = (x: number, y: number, z: number, at: Vec3) => M.cube([x, y, z], true).translate(at);
  const g = M.union([box(30, 24, 40, [0, 0, 0]), M.sphere(17, 48).translate([0, 0, 30]), box(26, 14, 14, [24, 0, 8]), box(26, 14, 14, [-24, 0, 8]), box(20, 20, 16, [0, 0, -26])]).getMesh();
  const whole = connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts }), cut = (part: Mesh, normal: Vec3, point: Vec3): Mesh[] =>
    cutAtPlane(engine, part, { normal, point }).parts.map(({ mesh, side }) => { const m = mesh as Mesh; return { side, m: { ...m, source: m.source.map((s) => (s < 0 ? -1 : part.source[s]!)) } }; }).sort((a, b) => a.side - b.side).map((p) => p.m);
  const start = { ...whole, source: Int32Array.from({ length: whole.indices.length / 3 }, (_, i) => i) } as Mesh;
  const [low, head] = cut(start, [0, 0, 1], [0, 0, 19]), [noRight, right] = cut(low!, [1, 0, 0], [14.5, 0, 0]), [left, noLeft] = cut(noRight!, [1, 0, 0], [-14.5, 0, 0]), [foot, body] = cut(noLeft!, [0, 0, 1], [0, 0, -19]);
  parts = [body!, head!, right!, left!, foot!];
}, 60_000);

const print = (list: readonly Mesh[]): string => { const h = createHash('sha256'); for (const p of list) h.update(Buffer.from(p.positions.slice().buffer)).update(Buffer.from(p.indices.slice().buffer)).update(Buffer.from(p.source.slice().buffer)); return h.digest('hex').slice(0, 16); };
const solid = (): null[] => parts.map(() => null);

describe('loose pegs across a second cut', () => {
  const sizes = splitterDefaults.pegs, loose = { mode: 'on', count: 3, loose: true, widthMm: 6, depthMm: 4, gapMm: 0.22 } as const;
  const split = (part: Mesh, normal: Vec3, point: Vec3): Mesh[] => cutAtPlane(engine, part, { normal, point }).parts.map(({ mesh }) => {
    const m = mesh as Mesh;
    return { ...m, source: m.source.map((s) => s < 0 ? -1 : part.source[s]!) };
  });
  async function fixture(mode: 'on' | 'filament' | 'dowel' = 'on') {
    const box = engine.Manifold.cube([120, 60, 40], true), g = box.getMesh();
    const whole = connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts });
    box.delete();
    const [a, b] = split({ ...whole, source: Int32Array.from({ length: whole.indices.length / 3 }, (_, i) => i) }, [0, 0, 1], [0, 0, 0]);
    const choice = mode === 'on' ? loose : { mode };
    const before = await api.make([a!, b!], sizes, [null, null], [], { joints: [[0, 1, choice]] });
    const original = before.joints[0]!.pegs;
    if (mode === 'on') expect(original).toHaveLength(3);
    expect(original.length).toBeGreaterThan(0);
    const next = ['0.1.1', '0.1.2'], key = '0.1|0.2';
    const after = goOn({ on: true, gapMm: sizes.gapMm, joints: { [key]: choice } }, new Map([['0.1', next]]), new Set(['0.1', '0.2']), new Map([[key, original]]));
    const cut = async (x: number, legacy = false) => {
      const children = split(a!, [1, 0, 0], [x, 0, 0]);
      const inherited = (i: number) => {
        if (legacy) return choice;
        const hand = readOverride(JSON.parse(JSON.stringify(after.joints![jointKey(next[i]!, '0.2')])));
        if (!isHand(hand)) throw new Error('The shared joint did not reopen.');
        const { on: _, ...settings } = hand;
        expect(settings.count).toBeUndefined();
        return settings;
      };
      return api.make([...children, b!], sizes, [null, null, null], [], { layout: legacy ? 11 : 16, joints: [[0, 1, { mode: 'off' }], [0, 2, inherited(0)], [1, 2, inherited(1)]] });
    };
    return { original, cut, a: a!, b: b!, receiver: volume(before.parts[1]!) };
  }
  it('keeps a manual count of three after a second preview fails', async () => {
    const { original } = await fixture();
    const initial = { on: true, gapMm: sizes.gapMm, joints: { 'a|b': loose } };
    const once = goOn(initial, new Map([['a', ['a.1', 'a.2']]]), new Set(['a', 'b']), new Map([['a|b', original]]));
    const twice = goOn(once, new Map([['a.1', ['a.1.1', 'a.1.2']]]), new Set(['a.1', 'a.2', 'b']), undefined, undefined, true);
    expect(twice.joints!['a.1.1|b']).toEqual(loose);
  });
  it('keeps three positions across both children while old independent choices still make six pegs', async () => {
    const { original, cut, receiver } = await fixture(), made = await cut(10);
    expect(volume(made.parts[2]!)).toBeCloseTo(receiver, 4);
    expect((await cut(10, true)).shapes).toHaveLength(6);
    expect(made.shapes).toHaveLength(3);
    expect(made.joints.flatMap((j) => j.pegs.map((p) => p.at.join()))).toEqual(expect.arrayContaining(original.map((p) => p.at.join())));
    expect(made.holes).toHaveLength(6);
    expect(made.holes.filter((h) => h.into === 2)).toHaveLength(3);
    made.joints.forEach((j, i) => {
      for (const part of j.parts) expect(made.holes.filter((h) => h.joint === i && h.into === part)).toHaveLength(j.pegs.length);
    });
  });
  it.each(['dowel', 'filament'] as const)('keeps %s holes across the cut', async (mode) => {
    const { original, cut } = await fixture(mode), made = await cut(10);
    expect(made.joints.flatMap((j) => j.pegs.map((p) => p.at.join())).sort()).toEqual(original.map((p) => p.at.join()).sort());
  });
  it('keeps the two magnet pairs and their markings when the face is split', async () => {
    const { a, b } = await fixture();
    const choice = { mode: 'magnet', magnet: { diameterMm: 5, thickMm: 2 }, hold: 'two' } as const;
    const before = await api.make([a, b], sizes, [null, null], [], { joints: [[0, 1, choice]] });
    const pairs = before.magnets[0]!.pairs;
    expect(pairs).toHaveLength(2);
    const inherited = readOverride(JSON.parse(JSON.stringify({ ...choice, sharedPairs: pairs })));
    if (inherited?.mode !== 'magnet') throw new Error('The magnet positions did not reopen.');
    const scaled = readOverride(pegsAt({ on: true, gapMm: 0.15, joints: { pair: inherited } }, 20).joints!.pair);
    if (scaled?.mode !== 'magnet') throw new Error('The resized pockets did not reopen.');
    for (const [i, pair] of pairs.entries()) for (const [j, pocket] of pair.pockets.entries()) {
      const next = scaled.sharedPairs![i]!.pockets[j]!;
      expect(next.at).toEqual(pocket.at.map((v) => v * 20));
      expect(next.depthMm).toBe(pocket.depthMm);
      expect(next.diameterMm).toBe(pocket.diameterMm);
      expect(next.magnetAt[2]).toBeCloseTo(pocket.magnetAt[2]);
    }
    const children = split(a, [1, 0, 0], [10, 0, 0]);
    const after = await api.make([...children, b], sizes, [null, null, null], [], { joints: [[0, 1, { mode: 'off' }], [0, 2, inherited], [1, 2, inherited]] });
    const marks = (list: typeof pairs) => list.flatMap((p) => p.pockets.map((q) => q.at.join() + q.mark)).sort();
    expect(marks(after.magnets.flatMap((m) => m.pairs))).toEqual(marks(pairs));
  });
  it('leaves out a hole when the new wall would be too thin', async () => {
    const { original, cut } = await fixture();
    const first = original[0]!, x = first.at[0], made = await cut(x - Math.sign(x || 1) * (first.widthMm / 2 + 0.4));
    expect(made.joints.flatMap((j) => j.pegs.map((p) => p.at.join()))).not.toContain(first.at.join());
  });
  it('drops intersected holes on both sides', async () => {
    const { original, cut } = await fixture(), x = original[0]!.at[0], made = await cut(x);
    const keep = original.filter((p) => Math.abs(p.at[0] - x) > 5);
    expect(made.shapes).toHaveLength(keep.length);
    expect(made.holes).toHaveLength(2 * keep.length);
    expect(made.joints.flatMap((j) => j.pegs.map((p) => p.at.join()))).toEqual(expect.arrayContaining(keep.map((p) => p.at.join())));
  });
});

describe('a split saved before there were magnets', () => {
  it('is finished exactly as before', async () => {
    const pegs = splitterDefaults.pegs, wall = { ...splitterDefaults.hollow }, out: Record<string, string> = {};
    for (const [name, f] of Object.entries({
      usual: () => api.make(parts, pegs, solid(), [], { joints: [], layout: 4 }),
      layout1: () => api.make(parts, pegs, solid(), [], { joints: [], layout: 1 }),
      layout3: () => api.make(parts, pegs, solid(), [], { joints: [], layout: 3 }),
      byHand: () => api.make(parts, { ...pegs, gapMm: 0.2 }, solid(), [3], { shape: 'round', joints: [[0, 1, { mode: 'on', shape: 'hex', widthMm: 8 }], [0, 2, { mode: 'off' }], [0, 3, { mode: 'on' }]], layout: 4 }),
      hollow: () => api.make(parts, pegs, parts.map((_, i) => (i === 0 ? wall : null)), [], { joints: [], layout: 4 }),
      noPegs: () => api.make(parts, null, solid()),
    })) { const r = await f(); out[name] = `${print(r.parts)} ${r.joints.map((j) => j.pegs.length || j.why).join()} ${r.shapes.length}`; }
    // What the code before (25f23c82) gave.
    expect(out).toEqual({
      usual: '51245bd1541e0ca2 1,1,1,1,held,held,held,held 4', layout1: '7ae07544e85f2bfe 1,1,2,2,held,held,held,held 6', layout3: '51245bd1541e0ca2 1,1,1,1,held,held,held,held 4',
      byHand: 'c8b7914d4e350b2d off,1,1,1,seated,no-room,no-room,seated 3', hollow: '492afb8b4622b5ec 1,1,1,1,held,held,held,held 4', noPegs: '3d855bd4a4dd5d0e  0',
    });
  }, 60_000);
});

describe('filament as the connector', () => {
  const pegs = splitterDefaults.pegs, fil = pegs.loose.filament;
  it('goes into every joint with room when it is chosen for all, and none of it is printed as a peg', async () => {
    const r = await api.make(parts, pegs, solid(), [], { joints: [], all: 'filament' }), made = r.joints.filter((j) => j.pegs.length);
    expect(made).toHaveLength(4);
    for (const j of made) { expect(j.posts ?? j.pins ?? j.taper).toBeUndefined(); for (const p of j.pegs) expect(p).toMatchObject({ widthMm: fil.widthMm, filament: { holeMm: fil.holeMm } }); }
    // One joint of its own beside others that stay as they were.
    const one = await api.make(parts, pegs, solid(), [], { joints: [[0, 1, { mode: 'filament' }]] }), with_ = one.joints.filter((j) => j.pegs.some((p) => p.filament));
    expect(with_.map((j) => [...j.parts].sort())).toEqual([[0, 1]]);
  }, 60_000);
  it('is known to fit or not before it is chosen, with what fits instead', async () => {
    expect(await api.filament([parts[0]!, parts[1]!], pegs, {})).toEqual({ why: null, taper: false });
    const rod = engine.Manifold.cube([3.6, 3.6, 40], true).getMesh(), whole = connect({ positions: Float32Array.from(rod.vertProperties), indices: rod.triVerts }), thin = cutAtPlane(engine, whole, { normal: [0, 0, 1], point: [0, 0, 3] }).parts.map((p) => p.mesh as Mesh);
    expect(await api.filament([thin[0]!, thin[1]!], pegs, {})).toMatchObject({ why: 'no-room' });
    // Two that do not meet.
    expect(await api.filament([parts[2]!, parts[3]!], pegs, {})).toEqual({ why: 'off', taper: false });
  }, 60_000);
});

describe('magnets in the parts', () => {
  const pegs = splitterDefaults.pegs, room = magnetDefaults.roomMm, five: Magnet = { diameterMm: 5, thickMm: 2 }, wide: Magnet = { diameterMm: 30, thickMm: 3 };
  const by = (magnet: Magnet) => ({ mode: 'magnet' as const, magnet }), sorted = (n: readonly number[]): number[] => [...n].sort((a, b) => a - b);
  it('get their pockets, with no peg there, and pegs stay in the other joints', async () => {
    const r = await api.make(parts, pegs, solid(), [], { joints: [[1, 0, by(five)]], layout: 4 });
    expect(r.magnets).toHaveLength(1);
    expect(r.magnets[0]).toMatchObject({ hold: 'two', why: null });
    expect(sorted(r.magnets[0]!.parts)).toEqual([0, 1]);
    expect(r.joints.find((j) => j.parts.includes(0) && j.parts.includes(1))?.pegs).toEqual([]);
    expect(r.joints.filter((j) => j.pegs.length)).toHaveLength(3);
    // Two pockets in the head, as large as drawn.
    const pocket = r.magnets[0]!.pairs[0]!.pockets[0];
    expect(volume(parts[1]!) - volume(r.holed[1]!)).toBeCloseTo(2 * Math.PI * (pocket.diameterMm / 2) ** 2 * pocket.depthMm, -1);
    expect(r.pulls[0]).toBeGreaterThan(1);
    // Four magnets to show, two in each part, each pair with one mark that is seen or two. Not one of them is a peg or a part.
    expect(sorted(r.discs.map((d) => d.part))).toEqual([0, 0, 1, 1]);
    expect(r.discs.filter((d) => d.mark)).toHaveLength(2);
    expect(r.shapes).toHaveLength(3);
    expect(r.parts).toHaveLength(parts.length);
  }, 60_000);
  it('a size that does not fit gives the joint its glued peg back, with the reason and the largest that does', async () => {
    const r = await api.make(parts, pegs, solid(), [], { joints: [[0, 2, by(wide)]], layout: 4 }), plain = await api.make(parts, pegs, solid(), [], { joints: [], layout: 4 });
    expect(r.magnets[0]).toMatchObject({ hold: null, pairs: [] });
    expect(r.magnets[0]!.text).not.toBe('');
    expect(r.magnets[0]!.largest).toBeDefined();
    expect(print(r.parts)).toBe(print(plain.parts));
    expect(r.discs).toEqual([]);
  }, 60_000);
  it('work in a hollow part and beside a part in its seat', async () => {
    const r = await api.make(parts, pegs, parts.map((_, i) => (i === 0 ? { ...splitterDefaults.hollow } : null)), [3], { joints: [[0, 1, by(five)], [0, 3, { ...by(five), hold: 'one' as const }]], layout: 4 });
    expect(r.roomsMm3[0]).toBeGreaterThan(0);
    expect(sorted(r.magnets.map((m) => m.pairs.length))).toEqual([1, 2]);
    expect(volume(r.parts[0]!)).toBeLessThan(volume(r.holed[0]!));
  }, 60_000);
  it('tell of a wall too thin to print, in a part made hollow with a thin wall, and of none otherwise', async () => {
    const asks = { joints: [[0, 1, by(five)]] as [number, number, ReturnType<typeof by>][], layout: 4 }, wallMm = 0.8, make = (wall: number | null) => api.make(parts, pegs, parts.map((_, i) => (i === 0 && wall ? { ...splitterDefaults.hollow, wallMm: wall } : null)), [], asks);
    expect((await make(null)).walls).toEqual([null]);
    expect((await make(splitterDefaults.hollow.wallMm)).walls).toEqual([null]);
    const [thin] = (await make(wallMm)).walls;
    expect(thin?.part).toBe(0);
    expect(thin!.mm).toBeGreaterThan(wallMm - 0.1);
    expect(thin!.mm).toBeLessThan(magnetDefaults.wallMm);
  }, 60_000);
  it('are measured for each common size, and tried for many joints without making anything', async () => {
    const fits = await api.fits([parts[0]!, parts[1]!], pegs, room);
    expect(fits.map((f) => f.magnet)).toEqual(magnetDefaults.common.map((m) => ({ ...m })));
    expect(fits[0]!.fit).toBe(2);
    const tries = await api.tries(parts, pegs, room, [[0, 1, { magnet: five }], [0, 2, { magnet: wide }]]);
    expect(tries).toHaveLength(2);
    expect(tries.find((t) => t.parts.includes(1))).toMatchObject({ hold: 'two' });
    expect(tries.find((t) => t.parts.includes(2))).toMatchObject({ hold: null });
  }, 60_000);
});

/** An eye as a ball in the head, and the head locked: what is cut beside it since must not change either of them. */
describe('a ball eye in a locked head', () => {
  const inlay = { ...splitterDefaults.inlay, gapMm: splitterDefaults.pegs.gapMm, ledgeMm: splitterDefaults.clean.sizes.ledgeMm }, eye = { mode: 'eye', eye: 'turn' } as const;
  /** Body and head of a block with a ball on it, the eye in the front of the head, and the body cut once more. */
  function figure(): { body: Mesh; halves: Mesh[]; head: Mesh; eye: Mesh } {
    const M = engine.Manifold, g = M.union([M.cube([30, 24, 40], true), M.sphere(17, 96).translate([0, 0, 30]).refineToLength(0.8)]).getMesh(), whole = connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts });
    const split = (part: Mesh, z: number): Mesh[] => cutAtPlane(engine, part, { normal: [0, 0, 1], point: [0, 0, z] }).parts.map(({ mesh, side }) => { const m = mesh as Mesh; return { side, m: { ...m, source: m.source.map((q) => (q < 0 ? -1 : part.source[q]!)) } }; }).sort((a, b) => a.side - b.side).map((p) => p.m);
    const [body, top] = split({ ...whole, source: Int32Array.from({ length: whole.indices.length / 3 }, (_, i) => i) }, 19) as [Mesh, Mesh];
    const on = Uint8Array.from({ length: top.source.length }, (_, t) => { const at = (k: number): number => [0, 1, 2].reduce((sum, q) => sum + top.positions[3 * top.indices[3 * t + q]! + k]! / 3, 0); return Number(top.source[t]! >= 0 && at(1) < 0 && Math.hypot(at(0), at(2) - 32) < 4); });
    const cut = cutInlay(engine, top, on, inlay, splitterDefaults.inlayPlug).parts;
    return { body, halves: split(body, -5), head: cut[1]!.mesh as Mesh, eye: cut[0]!.mesh as Mesh };
  }
  it('takes no peg beside its ball, whatever is known of the seats of the cut', async () => {
    const f = figure();
    for (const seats of [[], [[1, 2]]] as [number, number][][]) {
      const made = await api.make([f.body, f.head, f.eye], splitterDefaults.pegs, [null, null, null], [2], { joints: [[1, 2, eye]], layout: 11, seats }), joint = made.joints.filter((j) => j.parts.includes(2));
      expect(made.eyes).toMatchObject([{ made: true }]);
      expect(joint).toMatchObject([{ parts: [1, 2], pegs: [], why: 'seated' }]);
      expect(joint[0]!.posts ?? joint[0]!.pins ?? joint[0]!.taper).toBeUndefined();
    }
  }, 120_000);
  it('both stay the very same when the body below is cut', async () => {
    const f = figure(), pegs = splitterDefaults.pegs, first = await api.make([f.body, f.head, f.eye], pegs, [null, null, null], [2], { joints: [[1, 2, eye]], layout: 8 });
    expect(first.eyes).toMatchObject([{ made: true, eye: 2, parts: [1, 2] }]);
    const kept = JSON.parse(JSON.stringify(keepJoints(first.joints, first.magnets, 1, pegs.gapMm, first.eyes))) as ReturnType<typeof keepJoints>;
    // What holds the head on the body is kept. The ball is not one of those: it is made again from the same two parts.
    expect(kept.joints).toHaveLength(1);

    const [low, high] = f.halves as [Mesh, Mesh], next = await api.make([low, high, f.head, f.eye], pegs, [null, null, null, null], [3], { joints: [[2, 3, eye]], layout: 8, locked: [{ part: 2, ...kept }] });
    expect(next.eyes).toMatchObject([{ made: true, eye: 3, parts: [2, 3], text: first.eyes[0]!.text }]);
    expect(print([next.parts[2]!, next.parts[3]!])).toBe(print([first.parts[1]!, first.parts[2]!]));
    // The upper half has the other end of the connector now.
    expect(next.joints.find((j) => j.parts.includes(1) && j.parts.includes(2))).toBeDefined();
    expect(volume(next.parts[1]!)).not.toBe(volume(high));
  }, 60_000);
});

import { readModel, writeBinaryStl } from '@charm-studio/io';
import { connect, loadEngine, pegsToPrint, withSpares, type Peg, type TriMesh } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { assemble, partedBy, pegList, places, slantedWays, type AssemblyPart, type LoosePeg, type Meeting, type PartThen } from './assembly';
import type { CutStep } from './recipe';
import type { PartClean } from './worker';

const plane = (part: string): CutStep => ({ part, plane: { normal: [0, 0, 1], point: [0, 0, 0] }, at: null }), object = (part: string): CutStep => ({ part, object: 'x' }), loop = (part: string): CutStep => ({ part, loop: { points: [], way: [1, 0, 0] } });
const got = (...kinds: PartClean['connectors'][number]['kind'][]): PartClean => ({ filled: true, connectors: kinds.map((kind) => ({ kind, areaMm2: 9, depthMm: 2, holeMm: 2.4, share: 0.5 })), why: kinds.length ? null : 'small', supportMm3: null });
const peg: LoosePeg = { shape: 'square', widthMm: 10, lengthMm: 18 };

/** Two eyes off the whole, an arm off the rest, then the head off the body: as Split it for me does it. The last piece of each cut is the rest. */
const cuts = [object('0'), object('0.2'), loop('0.2.2'), plane('0.2.2.2')];
const [eyeL, eyeR, arm, head, body] = ['0.1', '0.2.1', '0.2.2.1', '0.2.2.2.1', '0.2.2.2.2'] as const;
const then: PartThen[] = [
  { key: '0', way: [0, 0, 0] }, { key: eyeL, way: [0, -9, 0], clean: got('seat') }, { key: '0.2', way: [0, 0, 0] }, { key: eyeR, way: [0, -9, 0], clean: got('seat') }, { key: '0.2.2', way: [0, 0, 0] },
  { key: arm, way: [5, 0, 0] }, { key: '0.2.2.2', way: [0, 0, 0] }, { key: head, way: [0, 0, 4] }, { key: body, way: [0, 0, -4] },
];
const parts = ([[eyeL, 2, 3], [eyeR, 2.1, 3.1], [arm, 30, 7], [head, 70, 9], [body, 100, 12]] as const).map(([key, volumeMm3, wide]): AssemblyPart => ({ ...then.find((t) => t.key === key)!, volumeMm3, size: [wide, wide, wide] }));
const meetings: Meeting[] = [{ between: [head, body], at: [0, 0, 1], pegs: [peg] }, { between: [arm, body], at: [1, 0, 0], pegs: [peg, { ...peg, widthMm: 6 }] }, { between: [eyeL, head], at: [0, 0, 2] }, { between: [eyeR, head], at: [0, 0, 3] }];
const middle = (key: string): Vec3 => ({ [eyeL]: [1, -3, 8], [eyeR]: [-1, -3, 8], [arm]: [6, 0, 2], [head]: [0, 0, 8], [body]: [0, 0, 0] } as unknown as Record<string, Vec3>)[key]!;
const make = (m: Meeting[] = meetings, p = parts, c = cuts) => assemble(p, m, c, new Map(then.map((t) => [t.key, t])), middle);

describe('the order of assembly', () => {
  it('goes back through the cuts from the large part most others join, two alike parts together', () => {
    const a = make();
    expect(a.first).toBe(body);
    // The head was cut off last, so it goes on first; the eyes were cut off first, so they come last, on the head.
    expect(a.steps.map((s) => s.map((j) => j.part))).toEqual([[head], [arm], [eyeR, eyeL]]);
    expect(a.steps.flat().map((j) => j.onto)).toEqual([body, body, head, head]);
    expect(a.steps.flat().every((j) => j.sure)).toBe(true);
  });
  it('starts with what the others are pegged to, not with what most only touch', () => {
    // The head is large here and touches everything, but the arm and the head hang on the body.
    const p = parts.map((q) => (q.key === eyeL ? { ...q, volumeMm3: 8 } : q.key === eyeR ? { ...q, volumeMm3: 8 } : q)), touching: Meeting[] = [...meetings, { between: [arm, head], at: [1, 0, 1], pegs: [] }];
    expect(make(touching, p).first).toBe(body);
  });
  it('tells the way a part came off, also when what it goes on was cut later', () => {
    const [h, r, e] = make().steps.map((s) => s[0]!);
    expect([h!.out, r!.out, e!.out]).toEqual([[0, 0, 1], [1, 0, 0], [0, -1, 0]]);
    // The other way round when the part that moved is the one it goes on.
    const heavy = make(meetings, parts.map((p) => (p.key === head ? { ...p, volumeMm3: 900 } : p)));
    expect(heavy.first).toBe(head);
    expect(heavy.steps[0]![0]).toMatchObject({ part: body, onto: head, out: [0, 0, -1] });
  });
  it('tells what holds each part, and on which of the two it is', () => {
    const [h, r, e] = make().steps.map((s) => s[0]!);
    expect(h!.holds).toEqual([{ kind: 'pegs', pegs: [peg] }]);
    expect(r!.holds.map((x) => x.kind)).toEqual(['pegs', 'recess']);
    expect(r!.holds[1]).toEqual({ kind: 'recess', on: arm });
    expect(e!.holds).toEqual([{ kind: 'seat', on: eyeR, count: 1 }]);
    // Without pegs a straight cut is two flat faces, and nothing shows its place.
    const bare = make(meetings.map(({ between, at }) => ({ between, at }))).steps.flat();
    expect(bare[0]!.holds).toEqual([{ kind: 'flat' }]);
    expect(places(bare[0]!.holds)).toBe(false);
    expect(places(bare[1]!.holds)).toBe(true);
  });
  it('magnets hold parts as pegs do, and are told with their size and number', () => {
    const magnet = { diameterMm: 5, thickMm: 2 }, held = (hold: 'two' | 'one' | null, seat = false) => ({ hold, seat, magnet, pairs: Array.from({ length: hold === 'two' ? 2 : hold ? 1 : 0 }) }) as unknown as NonNullable<Meeting['magnets']>;
    const of = (magnets: Meeting['magnets'], pegs: LoosePeg[] = []) => make(meetings.map((m) => (m.between[0] === arm ? { ...m, pegs, why: 'off' as const, magnets: magnets! } : m))).steps.flat().find((j) => j.part === arm)!.holds;
    expect(of(held('two'))).toEqual([{ kind: 'magnets', magnet, count: 2, turns: false }, { kind: 'recess', on: arm }]);
    expect(of(held('one'))[0]).toMatchObject({ count: 1, turns: true });
    expect(of(held('one', true))[0]).toMatchObject({ turns: false });
    expect(places([{ kind: 'magnets', magnet, count: 2, turns: false }])).toBe(true);
    // None fit: the peg that took its place is told, and no magnets.
    expect(of(held(null), [peg]).map((h) => h.kind)).toEqual(['pegs', 'recess']);
    // A second joint of the same step by magnets is shown too.
    const both = make([...meetings.filter((m) => m.between[0] !== arm), { between: [arm, body], at: [1, 0, 0], pegs: [], magnets: held('two') }, { between: [arm, head], at: [1, 0, 1], pegs: [], magnets: held('one') }]).steps.flat();
    expect(both.find((j) => j.part === arm)!.also.map((o) => [o.onto, o.holds.map((h) => h.kind)])).toEqual([[head, ['magnets']]]);
  });
  it('round pins and a taper hold parts too, on the part they are made on, and are no loose pieces (CX-57)', () => {
    const built = (kind: 'pin' | 'taper'): Meeting[] => [{ between: [head, body], at: [0, 0, 1], built: { kind, on: head, count: kind === 'pin' ? 2 : 1, widthMm: 6, lengthMm: 5 } }, ...meetings.slice(1)], first = (m: Meeting[]) => make(m).steps[0]![0]!.holds;
    expect(first(built('pin'))).toEqual([{ kind: 'pins', on: head, count: 2, widthMm: 6, lengthMm: 5 }]);
    expect(first(built('taper'))).toEqual([{ kind: 'plug', on: head, count: 1 }]);
    expect(places(first(built('pin')))).toBe(true);
  });
  it('an object without a connector, and several connectors of one kind', () => {
    const with_ = (clean: PartClean) => assemble(parts, meetings, cuts, new Map(then.map((t) => [t.key, t.key === eyeL ? { ...t, clean } : t])), middle).steps.flat().find((j) => j.part === eyeL)!.holds;
    expect(with_(got())).toEqual([{ kind: 'none' }]);
    expect(with_(got('bars', 'bars'))).toEqual([{ kind: 'bars', on: eyeL, count: 2 }]);
    // Pegs put where the body has room are told of as one connector, with how many they are.
    expect(with_({ ...got(), connectors: [{ ...got('peg').connectors[0]!, placed: 2 }], why: null })).toEqual([{ kind: 'peg', on: eyeL, count: 2 }]);
  });
  it('a part that touches nothing in place is put on what it was cut from last, and that is marked as not sure', () => {
    const a = make(meetings.slice(0, 3)), j = a.steps.flat().find((x) => x.part === eyeR)!;
    expect(j).toMatchObject({ sure: false, at: null });
    expect(a.steps.flat()).toHaveLength(4);
    // Never in one step with another: the picture has no place to point at.
    expect(a.steps.every((s) => s.length === 1)).toBe(true);
  });
  it('a part pegged to two parts in place names both', () => {
    const a = make([...meetings, { between: [arm, head], at: [1, 0, 1], pegs: [peg] }]).steps.flat().find((j) => j.part === arm)!;
    expect(a.onto).toBe(body);
    expect(a.also).toEqual([{ part: arm, onto: head, holds: [{ kind: 'pegs', pegs: [peg] }], at: [1, 0, 1] }]);
  });
  it('puts a piece that was cut again together by itself first: with pegs both ways it could not go on in halves', () => {
    // Cut flat, then the lower half in two: the halves are pegged to each other sideways, and both to the upper one from below.
    const q = ['0.1', '0.2.1', '0.2.2'] as const, was = new Map<string, PartThen>([['0.1', [0, 0, 5]], ['0.2', [0, 0, -5]], ['0.2.1', [-5, 0, -5]], ['0.2.2', [5, 0, -5]]].map(([key, way]) => [key as string, { key: key as string, way: way as Vec3 }]));
    const p = q.map((key, i): AssemblyPart => ({ ...was.get(key)!, volumeMm3: [100, 48, 50][i]!, size: [9, 9, 9] })), at: Vec3 = [0, 0, 0];
    const a = assemble(p, [{ between: ['0.1', '0.2.1'], at, pegs: [peg] }, { between: ['0.1', '0.2.2'], at, pegs: [peg] }, { between: ['0.2.1', '0.2.2'], at, pegs: [peg] }], [plane('0'), plane('0.2')], was, () => at);
    expect(a.first).toBe('0.2.2');
    expect(a.steps).toHaveLength(2);
    expect(a.steps[0]![0]).toMatchObject({ part: '0.2.1', onto: '0.2.2', along: [], base: ['0.2.2'], out: [-1, 0, 0] });
    expect(a.steps[1]![0]).toMatchObject({ onto: '0.1', base: ['0.1'], out: [0, 0, -1] });
    expect([a.steps[1]![0]!.part, ...a.steps[1]![0]!.along].sort()).toEqual(['0.2.1', '0.2.2']);
    expect(a.steps[1]![0]!.also).toHaveLength(1);
    expect(pegList(a.steps)).toEqual([{ ...peg, count: 3, steps: [1, 2] }]);
    // Round pins of one size are one line only when they are equally loose, and none of them is one to turn on.
    const pin: LoosePeg = { shape: 'round', widthMm: 3, lengthMm: 12, sized: true, drill: true, roomMm: 0.05 }, holds = [{ kind: 'pegs' as const, pegs: [pin, { ...pin, roomMm: 0 }, pin, { ...pin, pivot: true as const }] }];
    expect(pegList([[{ ...a.steps[1]![0]!, holds, also: [] }]]).map((p) => [p.count, p.roomMm, !!p.pivot])).toEqual([[2, 0.05, false], [1, 0, false], [1, 0.05, true]]);
  });
  it('makes two steps of two parts that are not alike', () => {
    expect(make(meetings, parts.map((p) => (p.key === eyeR ? { ...p, size: [3, 3, 6] } : p))).steps.map((s) => s.length)).toEqual([1, 1, 1, 1]);
  });
  it('finds the step that parted two parts by their names', () => {
    expect(partedBy(eyeL, body, cuts)).toEqual({ step: 0, a: '0.1', b: '0.2' });
    expect(partedBy(head, arm, cuts)).toEqual({ step: 2, a: '0.2.2.2', b: '0.2.2.1' });
    expect(partedBy('0.10', '0.1', [object('0')])).toEqual({ step: 0, a: '0.10', b: '0.1' });
    expect(partedBy('0.1', '0.1.1', cuts)).toBeNull();
  });
  it('lists the loose pegs by size, with the steps they are for', () => {
    expect(pegList(make().steps)).toEqual([{ ...peg, count: 2, steps: [1, 2] }, { ...peg, widthMm: 6, count: 1, steps: [2] }]);
  });
});

describe('where a connector leans', () => {
  const axis: Vec3 = [0.6, 0, 0.8], up: Vec3 = [0, 0, 1];
  it('the part goes on along it', () => {
    const [on] = make([{ ...meetings[0]!, between: [body, head], axis }, ...meetings.slice(1)]).steps.map((s) => s[0]!), back = make([{ ...meetings[0]!, between: [head, body], axis }, ...meetings.slice(1)]).steps[0]![0]!;
    expect(on!.out).toEqual(axis);
    expect(back.out).toEqual(axis.map((v) => -v));
  });
  it('the parts are shown apart along it, as far as before, with what hangs on them', () => {
    const ways = new Map<string, Vec3>([['a', [0, 0, -4]], ['b', [0, 0, 4]], ['c', [9, 0, 4]], ['d', [0, 9, -4]], ['e', [0, -9, -4]]]), hangs = [{ between: ['b', 'c'] as const }, { between: ['a', 'd'] as const }, { between: ['a', 'e'] as const }];
    const out = slantedWays(ways, [{ between: ['a', 'b'], square: up, axis }, ...hangs]);
    expect(out.get('b')).toEqual([expect.closeTo(6), 0, expect.closeTo(4)]);
    expect(out.get('c')).toEqual([expect.closeTo(15), 0, expect.closeTo(4)]);
    for (const k of ['a', 'd', 'e']) expect(out.get(k)).toEqual(ways.get(k));
    // Seen from the other part the same.
    expect(slantedWays(ways, [{ between: ['b', 'a'], square: [0, 0, -1], axis: [-0.6, 0, -0.8] }, ...hangs]).get('b')).toEqual([expect.closeTo(6), expect.closeTo(0), expect.closeTo(4)]);
    expect([...slantedWays(ways, [{ between: ['a', 'b'] }, ...hangs])]).toEqual([...ways]);
  });
});

it('what a deleted part held is not put together: only a cut without one says how to line it up', () => {
  const two = [body, eyeL].map((k) => parts.find((p) => p.key === k)!), kept = make([], two), gone = make([], two, [...cuts, { part: head, drop: true }]);
  expect(kept.steps.flat().map((j) => [j.sure, j.apart])).toEqual([[false, undefined]]);
  expect(gone.steps.flat().map((j) => [j.sure, j.apart])).toEqual([[false, true]]);
  // Where two still touch nothing changes.
  expect(make(meetings, parts.filter((p) => p.key !== eyeL), [...cuts, { part: eyeL, drop: true }]).steps.flat().some((j) => j.apart)).toBe(false);
});

it('counts one spare for equal manual and standard pegs in either order', async () => {
  const engine = await loadEngine();
  const manual: LoosePeg = { shape: 'square', widthMm: 5, lengthMm: 10 };
  const standard: LoosePeg = { ...manual, sized: true };
  for (const pair of [[manual, standard], [standard, manual]]) {
    const rows = pegList(pair.map((p) => [{ ...make().steps[0]![0]!, also: [], holds: [{ kind: 'pegs', pegs: [p] }] }]));
    const pegs = pair.map((p): Peg => ({ at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], widthMm: p.widthMm, lengthMm: p.lengthMm, ...(p.sized && { sized: true }) }));
    const bytes = writeBinaryStl([pegsToPrint(engine, withSpares(pegs), splitterDefaults.pegs)]);
    const mesh = connect(readModel('pegs.stl', bytes) as TriMesh);
    const printed = new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices }));
    const pieces = printed.decompose();
    expect(pieces).toHaveLength(3);
    expect(rows.reduce((n, p) => n + p.count + Number(!!p.sized), 0)).toBe(pieces.length);
    pieces.forEach((p) => p.delete());
    printed.delete();
  }
});

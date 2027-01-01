/** In which order the model worker tries to pull a part straight off (`pullOf`): the cut itself is made up here, so that only the tries are looked at. */
import { beforeAll, expect, it, vi } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { cutObject, FLAT_BACK_CLEANUP, joinsIn, packChoice, unpackChoice, type cleanSplit, loadEngine, MeshError, neighboursOf, SEAM_CLEANUP, type Engine, type TriMesh } from '@charm-studio/mesh';
import { paintedFigure } from '../../../../packages/mesh/test/figure';
import { cleanAsk, CLEANUP, planTries, HELD, readRecipe, STAYS, type MayWait, type ObjectStep } from './recipe';
import type { ModelWorkerApi } from './worker';
import { readFileSync } from 'node:fs';

let api!: ModelWorkerApi;
type Mesh = TriMesh & { source: Int32Array };
const calls: { /** What only the newest cuts have. */ looks: boolean; aside: boolean; joins: boolean; on: Uint8Array; along: boolean; own: boolean; gives: boolean; worth: number; mostWrong: number; less: boolean; lumps: boolean; flat: boolean; smooth: boolean; /** Whether a cut that leaves all of the skin out would do; null when nobody is asked. */ bare: boolean | null }[] = [];
/** Why the next cuts cannot be made. */
let why: 'falls-apart' | 'held' | 'cut-failed' = 'falls-apart';
/** Whether there is skin that nobody sees: then all of it, so that it can be told from what was chosen. */
let unseenToo = false;
/** Whether a band goes round it: then what was chosen with the first triangle that was not. */
let bandToo = false;
/** The sizes each cut had the seams of its parts made even with. */
const evened: unknown[] = [], jumps: unknown[] = [];
/** What each edge was made even with: how near a given line counts, and the lines that were given. */
const lines: { givenMm?: number; curtainMm?: number; given?: unknown }[] = [];
/** What each live cut was asked for besides its sizes. */
const asks: { onlyWay?: number; notWays?: readonly number[]; squareMm?: number; looseAlong?: boolean; againAlong?: boolean }[] = [];
/** What each cut was told that earlier ones had chosen and left behind. */
const behinds: (ReadonlySet<number> | undefined)[] = [];
/** Each time the limit for lost skin was worked out from the size of the model. */
const limits: number[] = [];
/** The real cut, while cuts are to be made and not only counted. */
let live: ((...a: unknown[]) => unknown) | null = null;
/** Set, the cut is made: it takes so many rounds of triangles round what was chosen along. */
let wider: number | null = null;
/** Not set, the cut along its own edge gets no connector: it cannot be made. */
let cleanSplitMade = true;
/** Whether the cut is made after all: along the seam, with a peg built on, as where no flat face fits. */
let pegged = false;
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
const real = vi.hoisted(() => ({ mesh: null as unknown as typeof import('@charm-studio/mesh') }));
vi.mock('@charm-studio/mesh', async (load) => ({
  ...(real.mesh = await load<typeof import('@charm-studio/mesh')>()),
  ...(await load<typeof import('@charm-studio/mesh')>().then((m) => ({ trueSeams: (...a: Parameters<typeof m.trueSeams>) => { evened.push(a[2]); return m.trueSeams(...a); }, lostSkinMost: (...a: Parameters<typeof m.lostSkinMost>) => { const most = m.lostSkinMost(...a); limits.push(most); return most; }, evenSeam: (...a: Parameters<typeof m.evenSeam>) => { lines.push({ givenMm: a[2].givenMm, curtainMm: a[2].givenCurtainMm, given: a[5] }); return m.evenSeam(...a); }, withUnseen: (...a: Parameters<typeof m.withUnseen>) => (unseenToo ? a[1].map(() => 1) : m.withUnseen(...a)), withBands: (...a: Parameters<typeof m.withBands>) => (bandToo ? a[1].map((yes, t) => (yes || t === a[1].indexOf(0) ? 1 : 0)) : m.withBands(...a)) }))),
  cleanSplit: (...a: Parameters<typeof cleanSplit>) => { if (!cleanSplitMade) throw new MeshError('cut-failed', 'not here'); return real.mesh.cleanSplit(...a); },
  cutPull: (e: Engine, m: Mesh, on: Uint8Array, sizes: { behind?: ReadonlySet<number>; own?: boolean; givesMm3: number; pegWorth: number; mostWrong: number; unseenLess?: true; lumpMm2?: number; comesOff?: { aside?: object }; join?: object; flat?: { smooth?: boolean } }, _o: unknown, along: boolean, _f?: unknown, fits?: (cut: unknown) => boolean, ...more: unknown[]) => {
    behinds.push(sizes.behind);
    if (live) { jumps.push((sizes as { jumpMm?: number }).jumpMm); asks.push((({ onlyWay, notWays, squareMm, looseAlong, againAlong }: (typeof asks)[number]) => ({ onlyWay, notWays, squareMm, looseAlong, againAlong }))(sizes as never)); return live(e, m, on, sizes, _o, along, _f, fits, ...more); }
    calls.push({ looks: !!sizes.comesOff, aside: !!sizes.comesOff?.aside, joins: !!sizes.join, flat: !!sizes.flat, smooth: !!sizes.flat?.smooth, bare: fits?.({ parts: [] }) ?? null, on, along, own: sizes.own === true, gives: sizes.givesMm3 > 0, worth: sizes.pegWorth, mostWrong: sizes.mostWrong, less: sizes.unseenLess === true, lumps: sizes.lumpMm2 !== undefined });
    if (pegged) { const { flat: _flat, ...film } = sizes; return real.mesh.cutPull(e, m, on, film as never, _o as never, along); }
    if (wider === null) throw new MeshError(why, 'not here');
    const near = neighboursOf(m.indices, m.positions.length / 3), wide = on.slice();
    for (let i = 0; i < wider; i++) { const was = wide.slice(); near.forEach((o, k) => { if (o >= 0 && was[Math.floor(k / 3)]) wide[o] = 1; }); }
    return { ...cutObject(e, m, wide), way: [0, 0, 1], wrongMm2: 0, pegs: [], places: [] };
  },
}));
await import('./worker');

const kept = readRecipe(JSON.parse(readFileSync(new URL('./fixtures/planned-no-cleanup.json', import.meta.url), 'utf8')))!, strip = kept.cuts[0] as ObjectStep;
const ask = planTries(strip.part, strip.object as string, 'auto', 0.15)[0]!;
const cut = (mayWait: MayWait, kind?: 'peg' | 'plug') => api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, ...(kind && { kind }) }, false, undefined, 0, mayWait);
beforeAll(async () => {
  const bytes = new TextEncoder().encode(paintedFigure(await loadEngine(), 2, 'limbs')).buffer as ArrayBuffer, o = await api.open('figure.obj', bytes);
  api.settle(kept.tallMm / o.size[1]!, kept.turns);
  await api.check();
}, 120_000);

it('every line that something came loose along gets its try with small pieces going along', async () => {
  calls.length = 0;
  why = 'falls-apart';
  await cut(false);
  const first = calls.filter((c) => !c.along), second = calls.filter((c) => c.along && !c.own), last = calls.filter((c) => c.own);
  // The even line and the one along the triangles.
  expect(first).toHaveLength(2);
  expect(second.map((c) => c.on)).toEqual(first.map((c) => c.on));
  // And last with what is large becoming a part of its own; not while it may still wait for others.
  expect(last.map((c) => c.on)).toEqual(first.map((c) => c.on));
  expect(calls.slice(4).every((c) => c.own)).toBe(true);
  calls.length = 0;
  await expect(cut('along')).rejects.toThrow();
  expect(calls.map((c) => [c.along, c.own])).toEqual([[false, false], [false, false], [true, false], [true, false]]);
}, 120_000);

it('tells a cut which skin the ones before it had chosen and left on the piece, and nothing else', async () => {
  let first: { m: Mesh; on: Uint8Array } | undefined;
  // The part comes off without the outermost triangles of what was chosen.
  live = (e, m, on) => {
    const near = neighboursOf((m as Mesh).indices, (m as Mesh).positions.length / 3), less = (on as Uint8Array).slice();
    near.forEach((o, k) => { if (o < 0 || !(on as Uint8Array)[o]) less[Math.floor(k / 3)] = 0; });
    first ??= { m: m as Mesh, on: on as Uint8Array };
    return { ...cutObject(e as Engine, m as Mesh, less), way: [0, 0, 1], wrongMm2: 0, pegs: [], places: [] };
  };
  behinds.length = 0;
  const r = await cut(false).finally(() => { live = null; }), rest = r.parts.find((p) => !p.chosen)!, { m, on } = first!;
  expect(behinds.every((b) => b === undefined)).toBe(true);
  // Something else of the rest: what lies lowest.
  const low = (t: number): number => Math.min(...[0, 1, 2].map((c) => m.positions[3 * m.indices[3 * t + c]! + 2]!)), least = Array.from(on.keys()).reduce((a, t) => Math.min(a, low(t)), Infinity), other = packChoice(m, Uint8Array.from(on, (v, t) => Number(!v && low(t) < least + 3)));
  const next = async (cleanup: number): Promise<ReadonlySet<number> | undefined> => { behinds.length = 0; why = 'held'; await api.cutOut(rest.key, other, null, undefined, { ...cleanAsk(ask)!, cleanup }, false, undefined, 0, 'last').catch(() => null); return behinds[0]; };
  const asked = unpackChoice({ source: Int32Array.from({ length: 1 + m.source.reduce((a, b) => Math.max(a, b), 0) }, (_, t) => t) } as Mesh, ask.object as string), chosen = new Set(Array.from(asked.keys()).filter((t) => asked[t])), behind = (await next(CLEANUP))!;
  expect(behind.size).toBeGreaterThan(0);
  expect([...behind].filter((s) => !chosen.has(s))).toEqual([]);
  expect(behind.size).toBeLessThan(chosen.size);
  expect(behinds.length).toBeGreaterThan(0);
  // A split kept with an earlier one is made again without it.
  expect(await next(38)).toBeUndefined();
  expect(behinds.length).toBeGreaterThan(0);
}, 120_000);

it('a split kept with cleanup 16 is made again with the tries of then', async () => {
  const again = async (cleanup: number): Promise<unknown[]> => {
    const made: unknown[] = [];
    for (why of ['falls-apart', 'held'] as const) {
      calls.length = 0;
      await api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, cleanup }, false, undefined, 0, false);
      made.push(calls.map((c) => `${c.along ? 'along' : 'alone'}${c.own ? ' own' : ''}${c.gives ? ' gives' : ''}`));
    }
    return made;
  };
  expect(await again(16)).toEqual([['alone', 'alone', 'along', 'along'], ['alone', 'alone']]);
  const [loose, held] = (await again(17)) as [string[], string[]];
  expect(loose).toEqual(['alone gives', 'alone gives', 'along gives', 'along gives', 'along own gives', 'along own gives']);
  // Held between two sides of the rest, once more with the skin that nobody sees, where there is any.
  expect(held.slice(0, 2)).toEqual(['alone gives', 'alone gives']);
}, 120_000);

it('with loose pegs, room for a peg counts for little beside skin on the wrong part; a split kept before weighs it as it did', async () => {
  const worths = async (cleanup: number): Promise<number[]> => {
    calls.length = 0;
    why = 'held';
    await api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, cleanup }, false, undefined, 0, false);
    return [...new Set(calls.map((c) => c.worth))];
  };
  expect(await worths(27)).toEqual([splitterDefaults.pull.pegWorth]);
  expect(await worths(28)).toEqual([splitterDefaults.loosePull.pegWorth]);
  expect(splitterDefaults.loosePull.pegWorth).toBeLessThan(splitterDefaults.pull.pegWorth / 2);
}, 120_000);

it('waits for the others where its straight cut fails, as a glove under the hair, and only from cleanup 25', async () => {
  calls.length = 0;
  why = 'cut-failed';
  await expect(cut(true)).rejects.toThrow(HELD);
  expect(calls).toHaveLength(2);
  // With nothing left to wait for it is cut as before, and so is a step kept from an older version.
  expect((await cut(false)).parts.length).toBeGreaterThan(1);
  expect((await api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, cleanup: 18 }, false, undefined, 0, true)).parts.length).toBeGreaterThan(1);
}, 120_000);

it('a split kept with cleanup 23 or 24, before this, is made again without the joining and without another way out', async () => {
  why = 'held';
  for (const [cleanup, now] of [[23, false], [24, false], [25, true]] as const) {
    calls.length = 0;
    await api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, cleanup }, false, undefined, 0, false);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.looks === now && c.joins === now), `${cleanup}`).toBe(true);
  }
  expect([23, 24, 25].map(joinsIn)).toEqual([false, false, true]);
}, 120_000);

it('only a cut of cleanup 24 or later asks for a flat face', async () => {
  why = 'falls-apart';
  for (const cleanup of [16, 23, 24, 25, FLAT_BACK_CLEANUP]) {
    calls.length = 0;
    // Stop before the expensive fallback cut. Only the pull requests matter here.
    await expect(api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, cleanup }, false, undefined, 0, 'along')).rejects.toThrow();
    expect([...new Set(calls.map((c) => c.flat))]).toEqual([cleanup >= 24]);
    expect([...new Set(calls.map((c) => c.smooth))]).toEqual([cleanup >= FLAT_BACK_CLEANUP]);
    // Ways beside that of the cut count as coming off from then on only: before, another cut was looked for.
    expect([...new Set(calls.map((c) => c.aside))]).toEqual([cleanup >= FLAT_BACK_CLEANUP]);
  }
}, 120_000);

it('with no connector asked for, a part that gets no flat face is cut as before: no peg is built on', async () => {
  why = 'held';
  const kinds = async (kind: 'auto' | 'none') => { calls.length = 0; const { parts } = await api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, kind }, false, undefined, 0, false); return [calls.length > 0, parts.flatMap((p) => p.clean?.connectors ?? []).map((c) => c.kind)]; };
  pegged = true;
  try {
    expect(await kinds('auto')).toEqual([true, ['peg']]);
    expect(await kinds('none')).toEqual([true, []]);
  } finally { pegged = false; }
}, 120_000);

it('what is chosen by hand goes straight off only where it keeps nearly all of its skin', async () => {
  const { handWrong, mostWrong } = splitterDefaults.pull;
  calls.length = 0;
  why = 'held';
  await api.cutOut(ask.part, ask.object, null, undefined, cleanAsk({ ...ask, whole: true })!, false, undefined, 0);
  // Along both lines, and as kept before 2026-12-28 not again with the skin that nobody sees.
  expect(calls.map((c) => [c.along, c.mostWrong])).toEqual([[false, handWrong], [false, handWrong]]);
  // Since then it is, as a part of a plan is; what comes loose never becomes a part of its own. A little more skin may go wrong only where each cut is looked at for lumps of it.
  for (why of ['held', 'falls-apart'] as const) {
    calls.length = 0;
    unseenToo = true;
    await api.cutOut(ask.part, ask.object, null, undefined, cleanAsk({ ...ask, whole: 2 })!, false, undefined, 0);
    unseenToo = false;
    expect(calls.map((c) => [c.along, c.own, c.mostWrong])).toEqual([[false, false, handWrong], [false, false, handWrong], [true, false, why === 'held' ? splitterDefaults.byHand.mostWrong : handWrong], [true, false, handWrong]]);
    expect(calls.every((c) => c.lumps && c.bare === false)).toBe(true);
    // Held: first the same choice with what nobody sees counting less, then with all of that going along.
    expect(calls.map((c) => c.less)).toEqual([false, false, why === 'held', false]);
    if (why === 'held') expect([calls[2]!.on, calls[3]!.on.every((yes) => yes === 1)]).toEqual([calls.find((c) => !c.less)!.on, true]);
  }
  why = 'held';
  calls.length = 0;
  await cut(false);
  expect(new Set(calls.map((c) => c.mostWrong))).toEqual(new Set([mostWrong]));
  expect(calls.every((c) => !c.lumps && c.bare === null)).toBe(true);
}, 120_000);

it('what is chosen by hand is tried last with a band that goes round it, whether it was held or something came loose', async () => {
  const many = (on: Uint8Array): number => on.reduce((a, b) => a + b, 0);
  bandToo = true;
  for (why of ['held', 'falls-apart'] as const) {
    calls.length = 0;
    await api.cutOut(ask.part, ask.object, null, undefined, cleanAsk({ ...ask, whole: 2 })!, false, undefined, 0);
    expect(calls.at(-1)!.along).toBe(true);
    expect(many(calls.at(-1)!.on)).toBe(many(calls[0]!.on) + 1);
    // As kept before, there is no such try.
    calls.length = 0;
    await api.cutOut(ask.part, ask.object, null, undefined, cleanAsk({ ...ask, whole: true })!, false, undefined, 0);
    expect(calls.every((c) => c.on === calls[0]!.on || many(c.on) !== many(calls[0]!.on) + 1)).toBe(true);
  }
  bandToo = false;
}, 120_000);

it('has no such try where nothing came loose, nor while it may still wait', async () => {
  calls.length = 0;
  why = 'cut-failed';
  await cut(false);
  expect(calls.map((c) => c.along)).toEqual([false, false]);
  calls.length = 0;
  why = 'falls-apart';
  await expect(cut(true)).rejects.toThrow();
  expect(calls.map((c) => c.along)).toEqual([false, false]);
}, 120_000);

it('leaves on something tiny that is held from all around, when it is only to save changes of filament', async () => {
  const { pull } = splitterDefaults, usual = pull.stayMm2, parts = async (mayWait: MayWait) => (await cut(mayWait)).parts.length;
  why = 'held';
  expect(await parts('last')).toBeGreaterThan(1); // as large as this strip is, it is cut as before
  try {
    (pull as { stayMm2: number }).stayMm2 = 1e6;
    await expect(cut('last')).rejects.toThrow(STAYS);
    expect(await parts(false)).toBeGreaterThan(1); // asked for by hand, or when a split is opened again
    // Nor when it could not be cut so; and before that it waits until all else is off.
    why = 'cut-failed';
    await expect(cut('last')).rejects.toThrow(STAYS);
    await expect(cut(true)).rejects.toThrow(HELD);
    // Something that hangs on it is another matter.
    why = 'falls-apart';
    expect(await parts('last')).toBeGreaterThan(1);
  } finally {
    (pull as { stayMm2: number }).stayMm2 = usual;
  }
}, 120_000);

it('a peg asked for comes straight off as well, a taper asked for never becomes a peg', async () => {
  why = 'cut-failed';
  calls.length = 0;
  await cut(false, 'peg');
  expect(calls.length).toBeGreaterThan(0);
  calls.length = 0;
  const { parts } = await cut(false, 'plug');
  expect(calls).toHaveLength(0);
  expect(parts.flatMap((p) => p.clean?.connectors ?? []).map((c) => c.kind)).not.toContain('peg');
  // An eye gets its tapered back when a taper is asked for, as it does by itself.
  const eye = kept.cuts[2] as ObjectStep, step = planTries(eye.part, eye.object as string, 'plug', 0.15)[0]!;
  const made = await api.cutOut(ask.part, step.object, null, undefined, cleanAsk(step), false);
  expect(made.parts.flatMap((p) => p.clean?.connectors ?? []).map((c) => c.kind)).toEqual(['seat']);
  expect(calls).toHaveLength(0);
}, 120_000);

it('only a whole part chosen by hand, in a split of cleanup 30 or later, has the seam of its parts made even after the cut, and is cut once more along the way it took with the edge of a jump found on the skins; a split kept with an older number is cut as it was', async () => {
  live = (await vi.importActual<typeof import('@charm-studio/mesh')>('@charm-studio/mesh')).cutPull as never;
  try {
    for (const [whole, cleanup] of [[2, undefined], [2, SEAM_CLEANUP], [2, SEAM_CLEANUP - 1], [2, 25], [true, undefined], [undefined, undefined]] as const) {
      evened.length = jumps.length = asks.length = limits.length = 0;
      const { parts } = await api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk({ ...ask, ...(whole && { whole }) })!, ...(cleanup && { cleanup }) }, false, undefined, 0);
      expect(parts).toHaveLength(2);
      const older = cleanup !== undefined && cleanup < SEAM_CLEANUP, newest = whole === 2 && !older, { jumpMm, squareMm, seamAfter } = splitterDefaults.byHand;
      // A split kept before cleanup 30 is made again as it was: its seam stays as the cut left it, and it is cut once.
      expect(jumps[0]).toBeUndefined();
      expect(jumps.slice(1).filter((j) => j !== undefined)).toEqual(newest ? [jumpMm] : []);
      expect(new Set(asks.map((q) => q.squareMm))).toEqual(new Set([newest ? squareMm : undefined]));
      // Any part cut straight off in a split of cleanup 30 or later lets a large loose piece of which little shows go along quietly,
      // and asks a way refused for missing skin once more with loose pieces going along. A split kept before does neither.
      expect(new Set(asks.map((q) => q.looseAlong))).toEqual(new Set([older ? undefined : true]));
      expect(new Set(asks.map((q) => q.againAlong))).toEqual(new Set([older ? undefined : true]));
      // How much skin may be lost follows the size of the model only from that cleanup on: before, it was one size for every model.
      expect(limits.length > 0).toBe(newest);
      // The first cut is asked of any way, the last of the one way that was taken; each cut that passed is measured with its seam made even.
      expect(asks[0]).toMatchObject({ onlyWay: undefined, notWays: undefined });
      if (newest) expect(typeof asks.at(-1)!.onlyWay).toBe('number');
      expect(evened.length).toBe(newest ? evened.length && asks.length : 0);
      expect(new Set(evened)).toEqual(new Set(newest ? [seamAfter] : []));
    }
  } finally {
    live = null;
  }
}, 600_000);

it('the line a part was drawn along goes with its cut to where the edge is made even, and counts from cleanup 30 on', async () => {
  const line = [{ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] as [number, number, number][], closed: true }];
  why = 'cut-failed';
  for (const [seams, drawn] of [[CLEANUP, true], [SEAM_CLEANUP, true], [SEAM_CLEANUP - 1, true], [CLEANUP, false]] as const) {
    lines.length = 0;
    await api.cutOut(ask.part, ask.object, null, undefined, cleanAsk({ ...ask, whole: 2, ...(drawn && { line }) })!, false, undefined, seams).catch(() => undefined);
    expect(lines.length).toBeGreaterThan(0);
    // The line is handed on as it was kept; how near it counts is only said from cleanup 30 on, so an older split is made again as it was.
    expect(lines.map((l) => l.given)).toEqual(lines.map(() => (drawn ? line : undefined)));
    expect(new Set(lines.map((l) => l.givenMm))).toEqual(new Set([seams >= SEAM_CLEANUP ? splitterDefaults.evenGiven.givenMm : undefined]));
    expect(new Set(lines.map((l) => l.curtainMm))).toEqual(new Set([seams >= SEAM_CLEANUP ? splitterDefaults.evenGiven.curtainMm : undefined]));
  }
}, 120_000);

it('a cut that leaves a patch of what is seen on the wrong part is not made by a plan: it waits, and stays on when nothing helps', async () => {
  const made = (mayWait: MayWait, cleanup = 28) => { calls.length = 0; return api.cutOut(ask.part, ask.object, null, undefined, { ...cleanAsk(ask)!, cleanup }, false, undefined, 0, mayWait); };
  try {
    wider = 0;
    expect((await made('last')).parts.length).toBe(2);
    expect(calls).toHaveLength(1); // the first line is good
    wider = 12;
    await expect(made(true)).rejects.toThrow(HELD);
    await expect(made('last')).rejects.toThrow(STAYS);
    // Asked for by hand, or made again from its steps, the first of them is taken; and splits kept before never looked.
    expect((await made(false)).parts).toHaveLength(2);
    cleanSplitMade = false; // nothing with a connector instead
    expect((await made(false)).parts.find((p) => p.chosen)?.clean?.torn).toBe(true);
    cleanSplitMade = true;
    expect(calls.length).toBeGreaterThan(1);
    expect((await made('last', 25)).parts).toHaveLength(2);
  } finally {
    wider = null;
  }
}, 120_000);

/**
 * What the steps of a split made is kept in this browser, so that a large figure opens again quickly, and Undo and Redo too (W-12).
 *
 * It stands around the worker's own functions: asked for something that was worked out before, it gives that; else they do their work as
 * ever, and what they made is kept afterwards. The name of a result says everything that decides it: the bytes of the file, its size, every
 * step up to there with its settings, the version of all code that works out a split (`codeVersion`: with the cleanup and layout numbers
 * in it) and the browser. A mesh whose way here is not known has no name, and nothing made from it is kept.
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import type { Spared } from './keptDesk';
import type { GridPart, HealMark, MeshHealth, TriMesh } from '@charm-studio/mesh';
// Not all of that package: what else is in it does not decide how a split comes out (`splitCode.ts`).
import { ResultLibrary, sizeOf, sumOf } from '@charm-studio/persistence/results';
import { GOALS, type Goal } from './goals';
import type { Goals } from './holding';
import type { TouchSizes } from './recipe';
import type { Held, ModelWorkerApi, PartData, PartWay, PegData } from './worker';

export type Mesh = TriMesh & { source: Int32Array; railRoots?: GridPart['railRoots'] };
export interface Finished { parts: Map<string, Mesh>; joints: PegData['joints']; magnets: PegData['magnets']; eyes: PegData['eyes']; /** With pegs and pockets, before the rooms inside: as they look. */ holed: Mesh[] }
/** What the worker holds, as far as a result has to be put back into it. */
export interface Desk {
  parts: Map<string, Mesh>;
  finished(): Finished | null;
  finish(f: Finished): void;
  dataOf(key: string, mesh?: Mesh): PartData;
  buffersOf(d: PartData): Transferable[];
  checked: WeakMap<Mesh, MeshHealth>;
  /** As the check leaves it. */
  setHealth(mesh: Mesh, health: MeshHealth): void;
  fixed: WeakSet<Mesh>;
  planned: { get(mesh: Mesh): Mesh | undefined; set(mesh: Mesh, before: Mesh, lent?: ReadonlyMap<number, number>): unknown; lent(mesh: Mesh): ReadonlyMap<number, number> | undefined };
  /** Puts back what goes with a model whose colours were touched up (`wasTouched` in worker.ts). What a plan is made on is not kept: it is worked out when a plan asks for it. */
  touched(mesh: Mesh, from: Mesh, marks: readonly HealMark[], sizes: TouchSizes, protect?: Spared): Promise<void>;
  /** Where the skin of a brushed model was before (`LookPlaces`). `key`: of the part it was brushed on. */
  brushed: { was(mesh: Mesh): Float32Array | undefined; set(key: string, mesh: Mesh, was: Float32Array): void };
  held: WeakMap<TriMesh, Partial<Record<Held, Mesh>>>;
  ways: WeakMap<TriMesh, PartWay>;
  /** False when the colours of the model could not be read: what is made then is not what it should be. */
  coloursRead(): Promise<boolean>;
}

/** What goes with a mesh beside its triangles. `under`: what a plan is made on (`planned` in worker.ts): the part it was made from, what that had, or `own`. */
interface Aside { /** Of a model that was brushed: where its points were. */ was?: Float32Array; health?: MeshHealth; fixed?: true; under?: 'from' | 'same' | { own: Mesh; fixed?: true }; /** Where triangles with numbers of their own have their colors from. */ lent?: ReadonlyMap<number, number> }
interface KeptStep { answer: unknown; meshes: { name: string; mesh: Mesh; aside: Aside }[] }
/** Null: the part is as it was before the pegs. */
interface KeptPegs { answer: Omit<PegData, 'parts'>; changed: number[]; parts: (Mesh | null)[]; holed: (Mesh | null)[] }
interface KeptHold { answer: unknown; mesh: Mesh | null }
/** For each part that was asked for: what holds it for each purpose. */
interface KeptGoals { answer: Goals[]; meshes: Partial<Record<Goal, Mesh>>[] }

type Args = unknown[];
const without = (o: unknown, name: string): Record<string, unknown> => { const { [name]: _, ...rest } = o as Record<string, unknown>; return rest; };
/** What decides how a model made ready before comes out: only the jobs that did something are done again. What was `left` is only told. */
function readyAs(ask: unknown, done: unknown): unknown {
  const { jobs, sizes, protect } = ask as { jobs: string[]; sizes: unknown; protect?: unknown }, spared = protect ? { protect } : {};
  return done ? { jobs: jobs.filter((j) => (done as Record<string, unknown>)[j]), sizes, done: without(done, 'left'), ...spared } : { jobs, sizes, ...spared };
}
/**
 * The steps that give new parts. `from`: the parts they are made from. `again`: how the same step is asked for when it is made again from the
 * list of steps, which then has what came out the first time; without it, as it was asked. `whole`: false for an answer that is not kept.
 */
/** A touch without the part it goes on from; with what was protected, if anything was. */
const touchAs = ([k, marks, sizes, , protect]: Args): Args => [k, marks, sizes, ...(protect ? [protect] : [])];
const STEPS: Record<string, { from(a: Args): string[]; again?(a: Args, r: Record<string, unknown>): Args; whole?(r: Record<string, unknown>): boolean; /** Made for the first time: there is nothing to look for. */ first?(a: Args): boolean; /** The answer to a step that is made again, where the step itself says more. */ said?(a: Args, kept: object): object }> = {
  cut: { from: ([k]) => [k as string], again: ([k, plane, , fix], r) => [k, plane, r.at && { at: r.at, of: 0 }, fix], whole: (r) => !!r.parts },
  // Where something could not be made it may have been for want of memory: another time it might be.
  // Whether it could have waited in a plan is no part of the step, and changes nothing of what is cut.
  cutOut: { from: ([k]) => [k as string], again: (a) => a.slice(0, 8), whole: (r) => !r.failed && !r.skipped },
  divide: { from: ([k]) => [k as string], again: ([k, line, along, kind, gap, , fix], r) => [k, line, along, kind, gap, r.sizes, fix], whole: (r) => !r.failed },
  enhance: { from: ([k, , others]) => [k as string, ...(others as string[])], again: ([k, sizes, others], r) => [k, { ...(sizes as object), levels: r.levels }, others] },
  lighten: { from: ([k]) => [k as string], again: ([k, l], r) => [k, { ...without(l, 'done'), done: r.done }], first: ([, l]) => !(l as { done?: unknown }).done },
  makeReady: { from: ([k]) => [k as string], again: ([k, l], r) => [k, readyAs(l, r.done)], first: ([, l]) => !(l as { done?: unknown }).done, whole: (r) => !!r.part, said: ([, l], kept) => ({ ...kept, done: (l as { done: unknown }).done }) },
  smooth: { from: ([k]) => [k as string] },
  free: { from: ([k]) => [k as string], whole: (r) => !!r.part },
  sculpt: { from: ([k]) => [k as string] },
  shift: { from: ([k]) => [k as string] },
  evenOut: { from: ([k]) => [k as string] },
  // The part it goes on from only saves time.
  touch: { from: ([k]) => [k as string], again: touchAs, whole: (r) => !!r.part },
  seamCut: { from: ([k]) => [k as string] },
  loopCut: { from: ([k]) => [k as string] },
  bandCut: { from: ([k]) => [k as string] },
  outlineCut: { from: ([k]) => [k as string] },
  gridCut: { from: ([k]) => [k as string] },
  taperCut: { from: ([k]) => [k as string] },
  base: { from: ([k]) => [k as string] },
  rejoin: { from: ([k, whole, gaps]) => [k as string, whole as string, ...(gaps as string[][]).flat()], whole: (r) => !!r.part },
  repair: { from: ([k, , , others]) => [k as string, ...(others as string[])] },
};
/**
 * What was chosen for the joints of these parts. After Undo in a model that was opened again there are also choices for parts of the step that
 * was taken back: they decide nothing (`byIndex` in worker.ts), so they are not part of the name.
 */
function chosenFor(keys: readonly string[], hand: unknown): unknown {
  const { joints, ...rest } = (hand ?? {}) as { joints?: Record<string, unknown> }, mine = Object.entries(joints ?? {}).filter(([two]) => two.split('|').every((k) => keys.includes(k)));
  return mine.length ? { ...rest, joints: Object.fromEntries(mine) } : rest;
}
/** Looks that only read parts. */
const LOOKS: Record<string, (a: Args) => string[]> = { rough: ([k]) => [(k as string | undefined) ?? '0'], readyLook: ([k]) => [k as string], links: ([keys]) => keys as string[] };

const isPart = (v: unknown): v is PartData => !!v && typeof v === 'object' && 'volumeMm3' in v && 'key' in v;
/** An answer with each part in it changed by `how`. */
function eachPart(v: unknown, how: (p: PartData) => unknown): unknown {
  if (isPart(v)) return how(v);
  if (Array.isArray(v)) return v.map((q) => eachPart(q, how));
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, q]) => [k, eachPart(q, how)]));
}
const alike = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const same = (a: Mesh, b: Mesh): boolean => alike(a.indices, b.indices) && alike(a.source, b.source) && alike(new Uint32Array(a.positions.buffer, a.positions.byteOffset, a.positions.length), new Uint32Array(b.positions.buffer, b.positions.byteOffset, b.positions.length));
const plain = ({ positions, indices, source, railRoots }: Mesh): Mesh => ({ positions, indices, source, ...(railRoots && { railRoots }) });

/**
 * A quick look whether a mesh can be one: lists of the right lengths, corners that are there, and closed. Each edge has to be there once each
 * way: every direction adds a number of its own and takes away that of the other one, and only a closed mesh comes out at nothing.
 */
export function closedMesh({ positions: p, indices: x, source }: Mesh): boolean {
  if (!(p instanceof Float32Array && x instanceof Uint32Array && source instanceof Int32Array) || !x.length || p.length % 3 || x.length !== 3 * source.length) return false;
  const n = p.length / 3, of = (a: number, b: number): number => { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca77); h = Math.imul(h ^ (h >>> 15), 0xc2b2ae3d); return h ^ (h >>> 13); };
  let sum = 0;
  for (let t = 0; t < x.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = x[t + k]!, b = x[t + ((k + 1) % 3)]!;
    if (a >= n) return false;
    sum = (sum + of(a, b) - of(b, a)) | 0;
  }
  return sum === 0;
}

export function keptResults(api: ModelWorkerApi, desk: Desk, code: string, library = new ResultLibrary(splitterDefaults.kept)): ModelWorkerApi {
  if (!code) return api;
  const names = new WeakMap<TriMesh, string>(), plainApi = api as unknown as Record<string, (...a: Args) => unknown>, out = { ...plainApi };
  const maker = [code, globalThis.navigator?.userAgent ?? ''];
  let figure = '', opened: string | null = null;
  const nameOf = (what: string, from: readonly (string | undefined)[], a: Args): string | null => {
    if (from.includes(undefined)) return null;
    // Whom to tell how far it is does not decide anything; nor does an empty place at the end.
    const said = a.map((v) => (typeof v === 'function' ? undefined : v));
    while (said.length && said.at(-1) === undefined) said.pop();
    // Replay older grid steps once to recover rail planes missing from their cached meshes.
    return sumOf([maker, what === 'gridCut' ? 'gridCutWithRails' : what, from, said.map((v) => v ?? null)]);
  };
  /** Kept a moment later: the answer goes first. */
  const keep = (key: string, kind: string, value: unknown, meshes: readonly (Mesh | null)[]): void => {
    const of = figure;
    setTimeout(() => void (async () => {
      if (meshes.every((m) => !m || closedMesh(m)) && (await desk.coloursRead())) await library.put(key, of, kind, value);
    })().catch(() => undefined));
  };

  out.open = async (...a) => {
    opened = null;
    figure = sumOf(a[1]);
    const r = (await plainApi.open!(...a)) as { pictureMissing: boolean };
    if (!r.pictureMissing) opened = sumOf([maker, String(a[0]).replace(/^.*\./, '').toLowerCase(), figure]);
    return r;
  };
  out.settle = (...a) => {
    const r = plainApi.settle!(...a), mesh = desk.parts.get('0');
    recent.clear();
    waiting = null;
    if (opened && mesh) names.set(mesh, sumOf([opened, a]));
    return r;
  };
  // Quickly made, so it is only named: what is made from it is kept under that.
  out.resize = (...a) => {
    const was = desk.parts.get(a[0] as string), from = was && names.get(was), r = plainApi.resize!(...a), mesh = desk.parts.get(a[0] as string), key = nameOf('resize', [from], a);
    if (key && mesh) names.set(mesh, key);
    return r;
  };
  out.check = async () => {
    const mesh = desk.parts.get('0'), key = mesh ? nameOf('check', [names.get(mesh)], []) : null, was = key && (await library.get(key)) as { answer: unknown; health: MeshHealth } | null;
    if (was && desk.parts.get('0') === mesh) {
      desk.setHealth(mesh!, was.health);
      return was.answer;
    }
    const answer = await plainApi.check!(), health = mesh && desk.checked.get(mesh);
    if (key && health) keep(key, 'look', { answer, health }, []);
    return answer;
  };

  const askedAs = (what: string, a: Args): Args => (what === 'makeReady' ? [a[0], readyAs(a[1], (a[1] as { done?: unknown }).done)] : what === 'touch' ? touchAs(a) : a);
  /** What this step gave before, and the way to put its parts back; null when that is not known. Looking changes nothing. */
  const find = async (what: string, a: Args): Promise<(() => Promise<object | null>) | null> => {
    const { from, first, said } = STEPS[what]!, keys = from(a), before = keys.map((k) => desk.parts.get(k)), key = nameOf(what, before.map((m) => m && names.get(m)), askedAs(what, a));
    const kept = key && !first?.(a) ? ((await library.get(key)) as KeptStep | null) : null;
    if (!kept || !kept.meshes.every(({ mesh }) => closedMesh(mesh))) return null;
    return async () => {
      if (!keys.every((k, i) => desk.parts.get(k) === before[i])) return null;
      const [origin] = before as Mesh[];
      kept.meshes.forEach(({ name, mesh, aside }, i) => {
        desk.parts.set(name, mesh);
        names.set(mesh, `${key}/${i}`);
        if (aside.was) desk.brushed.set(keys[0]!, mesh, aside.was);
        if (aside.health) desk.checked.set(mesh, aside.health);
        if (aside.fixed) desk.fixed.add(mesh);
        const under = aside.under === 'from' ? origin : aside.under === 'same' ? desk.planned.get(origin!) : aside.under?.own;
        if (under) desk.planned.set(mesh, under, aside.lent);
        if (typeof aside.under === 'object' && aside.under.fixed) desk.fixed.add(aside.under.own);
      });
      if (what === 'touch') for (const { mesh } of kept.meshes) await desk.touched(mesh, origin!, a[1] as HealMark[], a[2] as TouchSizes, a[4] as Spared | undefined);
      const pictures: Transferable[] = [];
      const answer = eachPart(kept.answer, (p) => { const d = desk.dataOf(p.key); pictures.push(...desk.buffersOf(d)); return { ...p, picture: d.picture }; }) as object;
      return Comlink.transfer(said ? said(a, answer) : answer, pictures);
    };
  };
  const known = async (what: string, a: Args): Promise<object | null> => (await (await find(what, a))?.()) ?? null;
  /** What a step gave is named and kept as it will be asked for when it is made again from the list of steps. `before`: the parts it was made from. */
  const remember = (what: string, a: Args, before: readonly (Mesh | undefined)[], r: Record<string, unknown> | null): void => {
    const { again, whole } = STEPS[what]!, later = r && (!whole || whole(r)) ? nameOf(what, before.map((m) => m && names.get(m)), again ? again(a, r) : askedAs(what, a)) : null;
    if (!later) return;
    const [origin] = before as Mesh[], meshes: KeptStep['meshes'] = [], answer = eachPart(r, (p) => {
      const mesh = desk.parts.get(p.key)!, health = desk.checked.get(mesh), under = what === 'touch' ? undefined : desk.planned.get(mesh);
      names.set(mesh, `${later}/${meshes.length}`);
      meshes.push({ name: p.key, mesh: plain(mesh), aside: {
        ...(desk.brushed.was(mesh) && { was: desk.brushed.was(mesh)! }), ...(health && { health }), ...(desk.fixed.has(mesh) && { fixed: true }),
        ...(under && { under: under === origin ? 'from' : under === desk.planned.get(origin!) ? 'same' : { own: plain(under), ...(desk.fixed.has(under) && { fixed: true }) } }),
        ...(under && desk.planned.lent(mesh) && { lent: desk.planned.lent(mesh)! }),
      } });
      return without(p, 'picture');
    });
    keep(later, 'step', { answer: structuredClone(answer), meshes } satisfies KeptStep, meshes.map((m) => m.mesh));
  };
  for (const [what, { from }] of Object.entries(STEPS)) out[what] = async (...a) => {
    const was = await known(what, a);
    if (was) return was;
    const before = from(a).map((k) => desk.parts.get(k)), r = (await plainApi[what]!(...a)) as Record<string, unknown> | null;
    remember(what, a, before, r);
    return r;
  };
  // A cut by hand is made in a worker of its own (`handCut.ts`): it is looked for before that one starts, and what it made is kept as if it was made here.
  // Looking and putting back are two calls: a look that was given up leaves the parts behind Redo as they are, which have the same names.
  let looked: (() => Promise<object | null>) | null = null;
  out.handKnown = async (...a) => { const [what, asked] = a as [string, Args]; looked = what in STEPS ? await find(what, asked) : null; return !!looked; };
  out.handBack = async () => { const back = looked; looked = null; return (await back?.()) ?? null; };
  out.keepHand = (...a) => {
    const [, what, asked, answer] = a as [unknown, string, Args, Record<string, unknown>], before = what in STEPS ? STEPS[what]!.from(asked).map((k) => desk.parts.get(k)) : [];
    const r = plainApi.keepHand!(...a);
    if (what in STEPS) remember(what, asked, before, answer);
    return r;
  };

  for (const [what, from] of Object.entries(LOOKS)) out[what] = async (...a) => {
    const keys = from(a), before = keys.map((k) => desk.parts.get(k)), key = nameOf(what, before.map((m) => m && names.get(m)), a), was = key && (recent.get(key) ?? (await library.get(key)) as { answer: unknown } | null);
    if (was) return (was as { answer: unknown }).answer;
    const answer = await plainApi[what]!(...a);
    if (key && answer) { const value = { answer: structuredClone(answer) }; recent.set(key, value, sizeOf(value)); keep(key, 'look', value, []); }
    return answer;
  };

  /* ---------------------------------------------------------------- pegs, and rooms inside */

  /** What was finished last, for Undo and Redo: from memory, up to a limit. */
  const recent = new Recent(splitterDefaults.kept.memoryBytes);
  let turn = 0;
  /**
   * Pegs that are not kept yet. They are kept once they stayed a while, or when the parts change (a cut, Undo, Redo): then they are the pegs
   * of a step, and Undo asks for them again. With the same parts and other sizes they go: each touch of a slider gives other pegs.
   */
  let waiting: { key: string; of: string; kept: KeptPegs; finished: Finished } | null = null;
  const settle = (): void => { if (waiting) keep(waiting.key, 'pegs', waiting.kept, [...waiting.kept.parts, ...waiting.kept.holed]); waiting = null; };
  out.noPegs = () => { turn++; return plainApi.noPegs!(); };
  const nameFinished = (key: string, keys: readonly string[], f: Finished, kept: KeptPegs): void => keys.forEach((k, i) => {
    // One that the pegs left alone is the same shape, so what is known of it holds here as well.
    const own = names.get(desk.parts.get(k)!);
    if (kept.parts[i] || own) names.set(f.parts.get(k)!, kept.parts[i] ? `${key}/${i}` : own!);
  });
  out.pegs = async (...a) => {
    api.noPegs();
    const mine = ++turn, keys = a[0] as string[], before = keys.map((k) => desk.parts.get(k)), ids = before.map((m) => m && names.get(m)), key = nameOf('pegs', ids, [...a.slice(0, 4), chosenFor(keys, a[4])]), of = ids.join(' ');
    if (waiting && waiting.of !== of) settle();
    waiting = null;
    let known = key ? (recent.get(key) as { finished: Finished; kept: KeptPegs } | undefined) : undefined;
    if (key && !known) {
      const kept = (await library.get(key)) as KeptPegs | null;
      if (mine !== turn) return null;
      if (kept && [...kept.parts, ...kept.holed].every((m) => !m || closedMesh(m)) && keys.every((k, i) => desk.parts.get(k) === before[i])) {
        const parts = keys.map((_, i): Mesh => kept.parts[i] ?? { ...before[i]! });
        known = { kept, finished: { parts: new Map(keys.map((k, i) => [k, parts[i]!])), holed: parts.map((p, i) => kept.holed[i] ?? p), joints: kept.answer.joints, magnets: kept.answer.magnets, eyes: kept.answer.eyes ?? [] } };
        nameFinished(key, keys, known.finished, kept);
        recent.set(key, known, sizeOf(kept));
      }
    }
    if (known) {
      desk.finish(known.finished);
      const parts = known.kept.changed.map((i) => desk.dataOf(keys[i]!, known.finished.holed[i]!));
      return Comlink.transfer({ parts, ...known.kept.answer }, parts.flatMap(desk.buffersOf));
    }
    const r = (await plainApi.pegs!(...a)) as PegData | null, finished = desk.finished();
    if (!key || !r || !finished || r.roomsMm3.includes(null)) return r;
    const { parts: shown, ...answer } = r, made = keys.map((k) => finished.parts.get(k)!), kept: KeptPegs = {
      answer: structuredClone(answer), changed: shown.map((p) => keys.indexOf(p.key)),
      parts: made.map((m, i) => (same(m, before[i]!) ? null : plain(m))), holed: made.map((m, i) => (finished.holed[i] === m ? null : plain(finished.holed[i]!))),
    };
    nameFinished(key, keys, finished, kept);
    recent.set(key, { finished, kept }, sizeOf(kept));
    waiting = { key, of, kept, finished };
    setTimeout(() => { if (waiting?.finished === finished && desk.finished() === finished) settle(); }, splitterDefaults.kept.settleMs);
    return r;
  };

  /* ---------------------------------------------------------------- how the parts lie, and what holds them */

  const shapeOf = (key: string, finished: boolean): Mesh | undefined => (finished && desk.finished()?.parts.get(key)) || desk.parts.get(key);
  /** Sides chosen by hand to lie down (`LayChoice.down`): what holds a part depends on them. */
  let downs: Readonly<Record<string, readonly number[]>> = {};
  /** So do they on the rule parts lie by. Named only for the newer one (`FlatFirst`), as what was kept before is from the first. */
  let rule: unknown = false;
  const byRule = (): string[] => (rule === 2 ? ['flat 2'] : []);
  out.ways = async (...a) => {
    const [keys, finished, flat, sides, backs] = a as [string[], boolean, unknown?, typeof downs?, (unknown[] | null)[]?], missing: [string, Mesh][] = [];
    downs = sides ?? downs;
    rule = flat ?? rule;
    for (const [i, k] of keys.entries()) {
      const mesh = shapeOf(k, finished), back = backs?.[i], has = mesh && desk.ways.get(mesh), key = mesh && (!has || (back && has.flat !== String(back))) ? nameOf('ways', [names.get(mesh)], back ? [back] : []) : null;
      if (!key) continue;
      const was = (await library.get(key)) as PartWay | null;
      if (was) desk.ways.set(mesh!, was);
      else missing.push([key, mesh!]);
    }
    const r = plainApi.ways!(...a);
    for (const [key, mesh] of missing) { const w = desk.ways.get(mesh); if (w) keep(key, 'ways', structuredClone(w), []); }
    return r;
  };
  let holding = 0;
  out.noHolding = () => { holding++; return plainApi.noHolding!(); };
  for (const what of ['tilt', 'brace', 'steady', 'lean'] as const) out[what] = async (...a) => {
    const [k, finished, how, ...more] = a as [string, boolean, unknown], mesh = shapeOf(k, finished), bare = desk.parts.get(k), held: Held = what === 'steady' ? (how ? 'stays' : 'turned') : what === 'lean' ? (how as Goal) : what, mine = holding;
    const key = mesh && bare ? nameOf(what, [names.get(mesh), names.get(bare)], [mesh === bare, how, ...more, ...(what === 'steady' && !how ? [...(downs[k] ? [downs[k]] : []), ...byRule()] : [])]) : null, was = key && ((recent.get(key) ?? (await library.get(key))) as KeptHold | null);
    if (mine !== holding) return null;
    if (was && (!was.mesh || closedMesh(was.mesh))) {
      if (was.mesh) desk.held.set(mesh!, { ...desk.held.get(mesh!), [held]: was.mesh });
      return was.answer;
    }
    const answer = await plainApi[what]!(...a);
    if (!key || !answer) return answer;
    // Where a support for leaning could not be made, what is held for that purpose is from before.
    const made = answer === 'none' ? undefined : desk.held.get(mesh!)?.[held], value: KeptHold = { answer: structuredClone(answer), mesh: made ? plain(made) : null };
    recent.set(key, value, sizeOf(value));
    keep(key, 'holds', value, [value.mesh]);
    return answer;
  };
  // How one part lies for each purpose, or two that are each other's mirror image: what is known of them already decides it too.
  out.goals = async (...a) => {
    const [list, finished, tableMm] = a as [{ key: string }[], boolean, number], meshes = list.map(({ key: k }) => shapeOf(k, finished)), bare = list.map(({ key: k }) => desk.parts.get(k)), mine = holding;
    const key = nameOf('goals', [...meshes, ...bare].map((m) => m && names.get(m)), [meshes.map((m, i) => m === bare[i]), list.map((p) => without(p, 'key')), tableMm, ...(list.some((p) => downs[p.key]) ? [list.map((p) => downs[p.key] ?? null)] : []), ...byRule()]), was = key && ((recent.get(key) ?? (await library.get(key))) as KeptGoals | null);
    if (mine !== holding) return null;
    if (was && was.meshes.every((made) => Object.values(made).every(closedMesh))) {
      was.meshes.forEach((made, i) => { desk.held.set(meshes[i]!, { ...desk.held.get(meshes[i]!), ...made }); });
      return was.answer;
    }
    const answer = (await plainApi.goals!(...a)) as Goals[] | null;
    if (!key || !answer) return answer;
    // Only what was made here has props. A support for leaning is another step (`lean`).
    const value: KeptGoals = { answer: structuredClone(answer), meshes: answer.map(({ laid }, i) => Object.fromEntries(GOALS.flatMap((g) => { const made = laid[g]?.props ? desk.held.get(meshes[i]!)?.[g] : undefined; return made ? [[g, plain(made)]] : []; }))) };
    recent.set(key, value, sizeOf(value));
    keep(key, 'goals', value, value.meshes.flatMap((made) => Object.values(made)));
    return answer;
  };
  return out as unknown as ModelWorkerApi;
}

/** The last few results in memory, the ones not asked for the longest go first. */
class Recent {
  private readonly all = new Map<string, { value: unknown; bytes: number }>();
  private held = 0;
  constructor(private readonly mostBytes: number) {}
  get(key: string): unknown {
    const e = this.all.get(key);
    if (!e) return undefined;
    this.all.delete(key);
    this.all.set(key, e);
    return e.value;
  }
  set(key: string, value: unknown, bytes: number): void {
    this.held += bytes - (this.all.get(key)?.bytes ?? 0);
    this.all.delete(key);
    this.all.set(key, { value, bytes });
    for (const [k, e] of this.all) {
      if (this.held <= this.mostBytes || k === key) break;
      this.all.delete(k);
      this.held -= e.bytes;
    }
  }
  clear(): void { this.all.clear(); this.held = 0; }
}

/**
 * How My shapes and the fit tests of the phone and the computer become the same (W-27; the filaments: inventory/table.ts, docs/design/PHONE_AND_COMPUTER.md). Used by the
 * app and by the folder on the computer (tools/designFolder.ts), so both read and join in one way. Pure.
 *
 * The rule, for each shape and each fit test on its own: the later change counts, and a removal is a change
 * like any other, kept with its time. At the same time: there wins over removed. So it does not matter in
 * which order the changes arrive, or how often. What was on a list before times were noted counts as the earliest of all.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import { freeName, later, SHAPE_NAME_MAX, TIME_MAX, type NewShape } from '@charm-studio/persistence';
import { OWNED_FILE_FORMAT, OWNED_MAX, ROLLS_MAX } from '../printing/ownedLimits';
import { readShape, SHAPES_FILE_FORMAT, SHAPES_FILE_VERSION } from './shapesFile';

/** So many removals are remembered, the latest ones. */
export const REMOVED_MAX = 5000;

const fields = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const isTime = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= TIME_MAX;
const isWord = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\p{Cc}\p{Cs}]/u.test(v);
/** The latest removals, when there are too many. */
function latest<T extends { at: number }>(all: T[], name: (g: T) => string): T[] {
  return all.length <= REMOVED_MAX ? all : all.sort((a, b) => b.at - a.at || (name(a) < name(b) ? -1 : 1)).slice(0, REMOVED_MAX);
}

// ---------------------------------------------------------------- filaments, as they were kept until 2026-12-24: only read, once

/** One product in one colour. `rolls` 0: removed. */
export interface Roll { productId: string; colour: string; rolls: number; at: number }
export type Rolls = ReadonlyMap<string, Roll>;

/** Neither name can hold a line break. */
const rollKey = (r: Pick<Roll, 'productId' | 'colour'>): string => `${r.productId}\n${r.colour}`;
const beats = (a: Roll, b: Roll | undefined): boolean => !b || a.at > b.at || (a.at === b.at && a.rolls > b.rolls);

/** Only the fields a roll has; null for anything else. */
function readRoll(v: unknown, removed = false): Roll | null {
  const r = fields(v), rolls = removed ? 0 : r?.rolls;
  if (!r || !isWord(r.productId, 200) || !isWord(r.colour, 200) || !isTime(r.at)) return null;
  if (!removed && !(Number.isInteger(rolls) && (rolls as number) >= 1 && (rolls as number) <= ROLLS_MAX)) return null;
  return { productId: r.productId, colour: r.colour, rolls: rolls as number, at: r.at };
}

function joinRolls(...lists: Iterable<Roll>[]): Rolls {
  const all = new Map<string, Roll>();
  for (const list of lists) for (const r of list) if (beats(r, all.get(rollKey(r)))) all.set(rollKey(r), r);
  const gone = [...all.values()].filter((r) => !r.rolls), kept = new Set(latest(gone, rollKey));
  for (const r of gone) if (!kept.has(r)) all.delete(rollKey(r));
  return all;
}

/** Null when anything in it is not as it should be: a list that is only half understood would lose the rest when it is written again. */
export function readRolls(v: unknown): Rolls | null {
  const f = fields(v);
  if (f?.format !== OWNED_FILE_FORMAT || f.version !== 1 || !Array.isArray(f.filaments) || !Array.isArray(f.removed) || f.filaments.length > OWNED_MAX || f.removed.length > REMOVED_MAX) return null;
  const all = [...f.filaments.map((r) => readRoll(r)), ...f.removed.map((r) => readRoll(r, true))];
  return all.includes(null) ? null : joinRolls(all as Roll[]);
}

// ---------------------------------------------------------------- fit tests

/** The three connectors of the fit test piece (packages/mesh/src/fitPiece.ts). */
export type FitKind = 'peg' | 'pin' | 'taper';
/** The room on each side that fitted, mm; a connector that was not tried is missing. */
type GapRow = Readonly<Partial<Record<FitKind, number>>>;
export type FitGaps = GapRow & { readonly lying?: GapRow };
// The lying pin probe is a semicircle. Round pins always use the standing row.
const usesSide = (g: FitGaps, kind: FitKind, lying: boolean) => lying && kind !== 'pin' && g.lying?.[kind] !== undefined;
export const testedGap = (g: FitGaps, kind: FitKind, lying: boolean): number | undefined =>
  usesSide(g, kind, lying) ? g.lying?.[kind] : g[kind];
export const testedAt = (f: Fit, kind: FitKind, lying: boolean): number =>
  (usesSide(f.gaps, kind, lying) ? f.times?.lying : f.times?.standing) ?? f.at;
/** What fitted on one printer with one nozzle and one filament (a product, in any colour). Without a gap: removed. */
export interface Fit {
  printerId: string; nozzleMm: number; productId: string; gaps: FitGaps; at: number;
  /** With a side row, each time includes removals. Missing standing means never tested. */
  times?: { standing?: number; lying: number };
}
export type Fits = ReadonlyMap<string, Fit>;
export const FITS_FILE_FORMAT = 'charm-studio-fit-tests', FITS_MAX = 500, FIT_KIND_LIST: readonly FitKind[] = ['peg', 'pin', 'taper'];
/** What can be typed for a connector, as its slider has it. */
export const fitRange = (kind: FitKind): readonly [number, number] => (kind === 'taper' ? splitterDefaults.pegs.hand.taper.gapMm : splitterDefaults.pegs.gapRangeMm);

/** None of the three can hold a line break. */
export const fitKey = (f: Pick<Fit, 'printerId' | 'nozzleMm' | 'productId'>): string => `${f.printerId}\n${f.nozzleMm}\n${f.productId}`;
const wordOf = (g: FitGaps): string => [g, g.lying].flatMap((row) => FIT_KIND_LIST.map((k) => row?.[k]?.toFixed(3) ?? '')).join();
export const isEmptyFit = (f: Pick<Fit, 'gaps'>): boolean => FIT_KIND_LIST.every((k) => f.gaps[k] === undefined && f.gaps.lying?.[k] === undefined);
const wins = (a: Fit, b: Fit | undefined): boolean => !b || a.at > b.at || (a.at === b.at && wordOf(a.gaps) > wordOf(b.gaps));

export function readFit(v: unknown, removed = false, version = 2): Fit | null {
  const f = fields(v), g = removed ? {} : fields(f?.gaps);
  if (!f || !g || !isWord(f.printerId, 60) || !isWord(f.productId, 200) || typeof f.nozzleMm !== 'number' || !(f.nozzleMm > 0 && f.nozzleMm < 2) || !isTime(f.at)) return null;
  // Version 1 stored only the standing row. Keep that row at its original keys.
  const row = (data: ReturnType<typeof fields>): GapRow | null => {
    if (!data) return null;
    const result: Partial<Record<FitKind, number>> = {};
    for (const k of FIT_KIND_LIST) {
      const value = data[k], [least, most] = fitRange(k);
      if (value === undefined) continue;
      if (typeof value !== 'number' || !(value >= least && value <= most)) return null;
      result[k] = value;
    }
    return result;
  };
  const standing = row(g), lying = version === 2 && g.lying !== undefined ? row(fields(g.lying)) : {};
  if (!standing || !lying || lying.taper !== undefined) return null;
  const gaps = Object.keys(lying).length ? { ...standing, lying } : standing;
  const fit: Fit = { printerId: f.printerId, nozzleMm: f.nozzleMm, productId: f.productId, gaps, at: f.at };
  if (version === 2 && f.times !== undefined) {
    const times = fields(f.times);
    if (!times || !isTime(times.lying) || (times.standing !== undefined && !isTime(times.standing))) return null;
    if (times.standing === undefined && Object.keys(standing).length) return null;
    if (Math.max(times.standing ?? 0, times.lying) !== f.at) return null;
    fit.times = { ...(times.standing !== undefined && { standing: times.standing }), lying: times.lying };
  } else if (version === 2) {
    // Early combined tests replaced both rows at once, including any row cleared by the edit.
    fit.times = { standing: f.at, lying: f.at };
  }
  return isEmptyFit(fit) === removed ? fit : null;
}

/** Project a combined test onto one version 1 list. Early version 2 tests had a single time. */
export function fitRow(f: Fit, side: boolean): Fit | undefined {
  const { printerId, nozzleMm, productId, gaps: { lying, ...standing }, times } = f;
  const present = side ? !!lying : !lying || Object.keys(standing).length > 0;
  const at = times ? (side ? times.lying : times.standing) : present ? f.at : undefined;
  return at === undefined ? undefined : { printerId, nozzleMm, productId, gaps: side ? lying ?? {} : standing, at };
}
export function combineRows(up: Fit | undefined, side: Fit | undefined): Fit {
  if (!side) return up!;
  return {
    ...side,
    at: Math.max(up?.at ?? 0, side.at),
    times: { ...(up && { standing: up.at }), lying: side.at },
    gaps: { ...up?.gaps, ...(!isEmptyFit(side) && { lying: side.gaps }) },
  };
}
function winner(a: Fit | undefined, b: Fit | undefined): Fit | undefined {
  return a && wins(a, b) ? a : b;
}
export function joinFits(...lists: Iterable<Fit>[]): Fits {
  const all = new Map<string, Fit>();
  for (const list of lists) for (const f of list) {
    const key = fitKey(f), old = all.get(key);
    const best = (side: boolean) => winner(fitRow(f, side), old && fitRow(old, side));
    all.set(key, combineRows(best(false), best(true)));
  }
  const gone = [...all.values()].filter(isEmptyFit), kept = new Set(latest(gone, fitKey));
  for (const f of gone) if (!kept.has(f)) all.delete(fitKey(f));
  return all;
}
/** A newer time on one row must never hide an outstanding change on the other. */
export const newerFits = (mine: Fits, there: Fits): Fit[] => [...mine.values()].filter((f) => {
  const other = there.get(fitKey(f));
  return [false, true].some((side) => {
    const row = fitRow(f, side);
    return row && wins(row, other && fitRow(other, side));
  });
});
export const fitsFile = (fits: Iterable<Fit>): object => {
  const all = [...fits];
  return { format: FITS_FILE_FORMAT, version: all.some((f) => f.times || f.gaps.lying) ? 2 : 1, tests: all.filter((f) => !isEmptyFit(f)), removed: all.filter(isEmptyFit).map(({ gaps: _, ...rest }) => rest) };
};
/** Null when anything in it is not as it should be, as for the filaments. */
export function readFits(v: unknown): Fits | null {
  const f = fields(v);
  if (f?.format !== FITS_FILE_FORMAT || (f.version !== 1 && f.version !== 2) || !Array.isArray(f.tests) || !Array.isArray(f.removed) || f.tests.length > FITS_MAX || f.removed.length > REMOVED_MAX) return null;
  // Current mixed files also contain plain version 1 rows for products never tested on their side.
  const mixed = [...f.tests, ...f.removed].some((t) => fields(t)?.times !== undefined);
  const version = (t: unknown) => mixed && fields(t)?.times === undefined && fields(fields(t)?.gaps)?.lying === undefined ? 1 : f.version as number;
  const all = [...f.tests.map((t) => readFit(t, false, version(t))), ...f.removed.map((t) => readFit(t, true, version(t)))];
  return all.includes(null) ? null : joinFits(all as Fit[]);
}

// ---------------------------------------------------------------- shapes

export type Shape = NewShape & { id: string; at: number };
export interface GoneShape { id: string; at: number; /** The shape itself, for a while: a slip on one device should not lose it. */ was?: Shape }
export interface Shapes { shapes: ReadonlyMap<string, Shape>; gone: ReadonlyMap<string, GoneShape> }
export const noShapes: Shapes = { shapes: new Map(), gone: new Map() };

/** As the app makes them; the second kind is a shape that was kept before 2026-12-22. Never part of a path. */
export const isShapeId = (v: unknown): v is string => typeof v === 'string' && /^(s_[0-9a-z]{14}|old-\d{1,16}-[^\p{Cc}\p{Cs}]{1,60})$/u.test(v);

export function readGone(v: unknown): GoneShape | null {
  const g = fields(v);
  return g && isShapeId(g.id) && isTime(g.at) ? { id: g.id, at: g.at } : null;
}

/** The drawing is read as that of a file of unknown origin, its picture is drawn here, and it is written again from what was read. Null when it is no shape. */
export function readWholeShape(v: unknown): Shape | null {
  const s = fields(v);
  if (!s || !isShapeId(s.id) || !isTime(s.at) || !isWord(s.name, SHAPE_NAME_MAX) || typeof s.savedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s.savedAt) || Number.isNaN(Date.parse(s.savedAt))) return null;
  try {
    return { ...readShape(s, new Date(s.savedAt)), id: s.id, at: s.at };
  } catch {
    return null;
  }
}

/** The drawing without the names that are new each time it is read. */
function sketchOf(s: Shape): string {
  if (s.kind === 'pieces') return s.text;
  const { project: p } = JSON.parse(s.text) as { project: { rootIds: string[]; nodes: Record<string, object> } };
  return JSON.stringify(p.rootIds.map((id) => ({ ...p.nodes[id], id: '', stampId: '', name: '' })));
}

/**
 * What is in the folder, with what one device sends. A drawing never changes under its id, only the name does. The same drawing with the
 * same name under another id is a double and goes; another drawing whose name is taken gets a number, as in the app.
 */
export function joinShapes(there: Shapes, given: { shapes: Iterable<Shape>; gone: Iterable<GoneShape> }): Shapes {
  const shapes = new Map(there.shapes), gone = new Map(there.gone);
  for (const { id, at } of given.gone) {
    const live = shapes.get(id), was = live ?? gone.get(id)?.was;
    if ((live && live.at >= at) || (gone.get(id)?.at ?? 0) >= at) continue;
    shapes.delete(id);
    gone.set(id, { id, at, ...(was && { was }) });
  }
  for (const s of given.shapes) {
    const live = shapes.get(s.id);
    if ((gone.get(s.id)?.at ?? 0) > s.at || (live && (live.at > s.at || (live.at === s.at && live.name >= s.name)))) continue;
    const others = [...shapes.values()].filter((o) => o.id !== s.id), same = others.filter((o) => o.name === s.name && o.kind === s.kind);
    if (!live && same.length) {
      const sketch = sketchOf(s);
      if (same.some((o) => sketchOf(o) === sketch)) {
        gone.set(s.id, { id: s.id, at: later(s.at, 0) });
        continue;
      }
    }
    const name = freeName(s.name, new Set(others.map((o) => o.name)));
    shapes.set(s.id, { ...(live ?? s), name, at: name === s.name ? s.at : later(s.at, 0) });
    gone.delete(s.id);
  }
  return { shapes, gone: new Map(latest([...gone.values()], (g) => g.id).map((g) => [g.id, g])) };
}

const whole = ({ id, at, name, kind, savedAt, text }: Shape): string => `{"id":${JSON.stringify(id)},"at":${at},"name":${JSON.stringify(name)},"kind":"${kind}","savedAt":"${savedAt}","drawing":${text}}`;
/** A normal file of shapes, which "Add from a file" reads too, with the times and what was removed. */
export const shapesFile = ({ shapes, gone }: Shapes): string => `{"format":"${SHAPES_FILE_FORMAT}","version":${SHAPES_FILE_VERSION},"shapes":[${[...shapes.values()].map((s) => `\n${whole(s)}`).join(',')}\n],"removed":[${[...gone.values()].map((g) => `\n{"id":${JSON.stringify(g.id)},"at":${g.at}${g.was ? `,"was":${whole(g.was)}` : ''}}`).join(',')}\n]}\n`;

/** What `shapesFile` wrote. `rest` lets others have a turn between two shapes. Null when anything in it is not as it should be. */
export async function readShapes(v: unknown, most: number, rest: () => Promise<void> = () => Promise.resolve()): Promise<Shapes | null> {
  const f = fields(v);
  if (f?.format !== SHAPES_FILE_FORMAT || f.version !== SHAPES_FILE_VERSION || !Array.isArray(f.shapes) || !Array.isArray(f.removed) || f.shapes.length > most || f.removed.length > REMOVED_MAX) return null;
  const shapes = new Map<string, Shape>(), gone = new Map<string, GoneShape>();
  for (const raw of f.shapes) {
    const s = readWholeShape(raw);
    if (!s || shapes.has(s.id)) return null;
    shapes.set(s.id, s);
    await rest();
  }
  for (const raw of f.removed) {
    const g = readGone(raw), had = fields(raw)?.was, was = had === undefined ? undefined : readWholeShape(had);
    if (!g || was === null || shapes.has(g.id) || gone.has(g.id)) return null;
    gone.set(g.id, { ...g, ...(was && { was }) });
    if (was) await rest();
  }
  return { shapes, gone };
}

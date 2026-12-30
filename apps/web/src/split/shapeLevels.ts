/**
 * The plan of a figure by shape and colour (`shapePlan.ts`) as the list of Split it for me: with more or fewer parts, and with one part split further.
 * What a person changed is kept as it is. In the worker, but plain functions with what they need given, so that they are tested without it.
 */
import { grooveDepths, neighboursOf, ownersOf, packChoice, shapeSplit, triangleArea, unpackChoice, type ManyColourSizes, type TriMesh } from '@charm-studio/mesh';
import { mixedOf, type EveryColourSizes, type MixedWhy } from './everyColour';
import { LEAST_PARTS, addPiece, partsOf, rootsAt, skinOf, type ShapeFigure, type ShapePart, type ShapePlanSizes } from './shapePlan';

type Mesh = TriMesh & { source: Int32Array };
type Rgb = [number, number, number];
export interface ShapePlan {
  figure: ShapeFigure;
  /** The model it was worked out on, and the one that is shown. */
  mesh: Mesh;
  shown: Mesh;
  /** The piece of each triangle of the model that is shown. */
  shownOf: () => Int32Array;
  colours: readonly Rgb[];
  pack: (on: Uint8Array) => string;
  connector: (on: Uint8Array) => 'plug' | 'bars' | 'peg' | 'seat';
  /** How much skin that nobody sees it takes along, mm2 (`undersideWith`). */
  under?: (on: Uint8Array) => number;
  sizes: ShapePlanSizes & { every: EveryColourSizes };
  groove: readonly [number, number];
  /** Of a plan by colour (`splitterDefaults.manyColours`). */
  many: Pick<ManyColourSizes, 'smallShare' | 'onShare'>;
  /** What was made of these pieces before, and of which pieces what was handed out is. */
  made: Map<string, { object: string; suggested: 'plug' | 'bars' | 'peg' | 'seat'; under?: number }>;
  pieces: Map<string, number[]>;
}
/** A part of the list as the app has it. `keep`: changed by hand, so it stays; `off`: not ticked; `lined`: it ends at a line drawn by hand. */
export interface HadPart { object: string; keep: boolean; off: boolean; lined?: true }
export interface ShapeItem {
  name: string; kind: 'colour'; chosen: true; why: 'natural'; object: string; rgb: Rgb; suggested: 'plug' | 'bars' | 'peg' | 'seat'; supportSavedMm3: 0; changesSaved: 0; gainMm3: 0;
  /** It takes the underside along, mm2: that shows only from below. */
  under?: number;
  /** A part only for its colour: left on where a part of its own could not be put on, or would leave a wall too thin (`colourCut.ts`). */
  area?: true;
  /** It is this one of the list that was handed in, unchanged. */
  had?: number;
}
/** How many parts there are, with the body, and how few and many there can be. */
export interface Levels { at: number; least: number; most: number }
/** An area of another colour that stays on a part of the list, or on the body (`on` -1), and why (`MixedWhy`). `pieces`: to take it off all the same. */
export interface MixedArea { on: number; why: MixedWhy; rgb: Rgb; mm2: number; sizeMm: number; pieces: number[] }

/** Which row of the list each triangle is seen on, -1 for the body: the first that has it takes it, as in the cutting. */
const rowsOf = (plan: ShapePlan, objects: readonly string[]): Int32Array => ownersOf(objects.map((o) => (o ? unpackChoice(plan.shown, o) : null)), plan.shown.indices.length / 3);
/** How many triangles of each piece are seen on each row, and how many it has in all. */
function shareOf(plan: ShapePlan, row: Int32Array, rows: number): { all: Map<number, number>; its: Map<number, number>[] } {
  const of = plan.shownOf(), all = new Map<number, number>(), its = Array.from({ length: rows }, () => new Map<number, number>());
  row.forEach((i, t) => { const p = of[t]!; if (p < 0) return; all.set(p, (all.get(p) ?? 0) + 1); if (i >= 0) its[i]!.set(p, (its[i]!.get(p) ?? 0) + 1); });
  return { all, its };
}
/** Which pieces each row has. One changed by hand: those with most of their skin seen on it, so not the eyes that lie on a face that was divided. */
function piecesIn(plan: ShapePlan, had: readonly Pick<HadPart, 'object'>[], row: () => Int32Array): number[][] {
  let share: ReturnType<typeof shareOf> | null = null;
  return had.map(({ object }, i) => {
    if (!object) return [];
    const known = plan.pieces.get(object);
    if (known) return known;
    share ??= shareOf(plan, row(), had.length);
    return [...share.its[i]!].filter(([p, n]) => p !== plan.figure.body && n > share!.all.get(p)! / 2).map(([p]) => p);
  });
}
function itemOf(plan: ShapePlan, part: ShapePart): ShapeItem {
  const key = `${part.pieces.join()} ${part.on.join()}`;
  let made = plan.made.get(key);
  if (!made) {
    const on = skinOf(plan.figure, [...part.pieces, ...part.on]);
    const under = part.small ? 0 : plan.under?.(on) ?? 0;
    plan.made.set(key, (made = { object: plan.pack(on), suggested: part.small ? 'seat' : plan.connector(on), ...(under && { under }) }));
    plan.pieces.set(made.object, part.pieces);
  }
  return { name: part.name, kind: 'colour', chosen: true, why: 'natural', ...made, rgb: [...(plan.colours[part.colour] ?? [200, 200, 200])] as Rgb, supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, ...(part.pieces.every((i) => plan.figure.pieces[i]!.area) && { area: true as const }) };
}

/**
 * The list with `count` parts, the body among them, or as near to that as it goes. What was changed by hand stays, and counts. Of each part all
 * the skin that was seen on it stays seen on it, and what lay on it, as the eyes on a face, stays before it.
 */
export function planAt(plan: ShapePlan, count: number, had: readonly HadPart[] = []): { items: ShapeItem[]; levels: Levels } {
  let rows: Int32Array | undefined;
  const row = (): Int32Array => (rows ??= rowsOf(plan, had.map((h) => h.object)));
  const { figure: f } = plan, held = new Map<number, number>(), kept = had.flatMap((h, i) => (h.object && (h.keep || !plan.pieces.has(h.object)) ? [i] : [])), off = kept.filter((i) => had[i]!.off).length, its = kept.length ? piecesIn(plan, had, row) : [];
  for (const i of kept) for (const p of its[i]!) if (!held.has(p)) held.set(p, i);
  // Pieces held by hand are out of the way: the number of a part of the list, after those of the pieces.
  // With fewer parts, what joins one that was drawn goes into it where its skin has room for it: the eyes into a face, but not the hair.
  const M = f.pieces.length, under = new Map(kept.filter((i) => !plan.pieces.has(had[i]!.object)).map((i) => [i, new Set(piecesIn(plan, [had[i]!], () => rowsOf(plan, [had[i]!.object]))[0])]));
  const at = (n: number): number[] => rootsAt(f, n).map((r, i) => { const h = held.get(i) ?? held.get(r); return h !== undefined && (held.has(i) || under.get(h)?.has(i)) ? M + h : r; });
  const own = kept.filter((i) => ![...held.values()].includes(i)), size = (roots: readonly number[]): number => new Set(roots.filter((_, i) => f.pieces[i]!.mm2 > 0)).size + own.length - off;
  const sizes = Array.from({ length: f.most - LEAST_PARTS + 1 }, (_, i) => size(at(LEAST_PARTS + i))), least = sizes[0]!, most = sizes.at(-1)!, want = Math.max(least, Math.min(most, Math.round(count))), level = Math.max(0, sizes.findIndex((n) => n >= want)), roots = at(LEAST_PARTS + level);
  const list = partsOf(plan.mesh, f, roots, plan.colours, plan.many).slice(1), items = list.map((part): ShapeItem => {
    const root = roots[part.pieces[0]!]!, h = root >= M ? root - M : undefined, item = itemOf(plan, h === undefined || plan.pieces.has(had[h]!.object) ? part : { ...part, small: true });
    return h === undefined ? item : { ...item, object: had[h]!.object, had: h };
  });
  // Something drawn by hand that is most of no piece stands before what came after it.
  for (const i of own) {
    const next = items.findIndex((q) => q.had !== undefined && q.had > i);
    items.splice(next < 0 ? 0 : next, 0, { name: '', kind: 'colour', chosen: true, why: 'natural', object: had[i]!.object, rgb: [200, 200, 200], suggested: 'seat', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, had: i });
  }
  return { items: kept.length ? inTurn(plan, items, row()) : items, levels: { at: sizes[level]!, least, most } };
}
/**
 * The parts in the order in which each keeps its skin: the first of the list that has a triangle takes it, and what is drawn by hand has skin
 * under others, or lies on them. `row`: whose each triangle was before. Where two parts have skin of each other, the one with less of it waits.
 */
function inTurn(plan: ShapePlan, items: readonly ShapeItem[], row: Int32Array): ShapeItem[] {
  const n = items.length, masks = items.map((i) => unpackChoice(plan.shown, i.object)), stays = new Map(items.flatMap((i, k) => (i.had === undefined ? [] : [[i.had, k] as const]))), takes = new Float64Array(n * n);
  row.forEach((r, t) => {
    // Its row as it was, or the first of the new ones that has it.
    let whose = stays.get(r) ?? -1;
    if (whose < 0) whose = items.findIndex((i, k) => i.had === undefined && masks[k]![t]);
    if (whose >= 0) for (let k = 0; k < n; k++) if (k !== whose && masks[k]![t]) takes[k * n + whose]!++;
  });
  const left = items.map((_, k) => k), out: ShapeItem[] = [];
  while (left.length) {
    const costs = left.map((k) => left.reduce((s, o) => s + takes[k * n + o]!, 0)), first = costs.indexOf(Math.min(...costs));
    out.push(items[left.splice(first, 1)[0]!]!);
  }
  return out;
}

/** With every colour its own part: what more than one colour is left on, by the list as it is now, ticked and changed by hand as it may be. */
export function mixedIn(plan: ShapePlan, had: readonly Pick<HadPart, 'object' | 'off'>[]): MixedArea[] {
  const { figure: f, shown } = plan, of = plan.shownOf(), n = of.length;
  if (!f.every) return [];
  // The first of the list that has a triangle takes it, as in the cutting; what is left is the body.
  const whose = rowsOf(plan, had.map((h) => (h.off ? '' : h.object))), has = new Map<number, Map<number, number>>();
  for (let t = 0; t < n; t++) {
    if (of[t]! < 0) continue;
    const m = has.get(whose[t]!) ?? new Map<number, number>();
    has.set(whose[t]!, m.set(of[t]!, (m.get(of[t]!) ?? 0) + triangleArea(shown.positions, shown.indices, t)));
  }
  return [...has].sort((a, b) => a[0] - b[0]).flatMap(([on, m]) => mixedOf(f, m, plan.sizes.every.speckMm2).map(({ colour, ...a }): MixedArea => ({ on, ...a, rgb: [...(plan.colours[colour] ?? [200, 200, 200])] as Rgb })));
}

/**
 * Some pieces as a part of the list by themselves, whatever they are too small for (`MixedArea`), as far as they are seen on part `on` (-1: the
 * body): what a line or a brush gave to another part stays there. Null when nothing of them is.
 */
export function planTake(plan: ShapePlan, pieces: readonly number[], had: readonly Pick<HadPart, 'object' | 'off'>[], on: number): ShapeItem | null {
  const of = plan.shownOf(), row = rowsOf(plan, had.map((h) => (h.off ? '' : h.object))), mine = Uint8Array.from(of, (p, t) => Number(row[t] === on && pieces.includes(p)));
  if (!mine.includes(1)) return null;
  const M = plan.figure.pieces.length, roots = plan.figure.pieces.map((_, i) => (pieces.includes(i) ? M + 1 : M)), part = partsOf(plan.mesh, plan.figure, roots, plan.colours, plan.many).find((q) => roots[q.pieces[0]!] === M + 1)!, item = itemOf(plan, { ...part, on: [] });
  return of.every((p, t) => mine[t] === 1 || !pieces.includes(p)) ? item : { ...item, object: packChoice(plan.shown, mine) };
}

/**
 * Parts that are made of whole pieces are known by those: one made of others by hand, or all of a plan that was kept with its model and is opened
 * again. So they are divided further between their pieces, and keep their place with more or fewer parts. What was drawn by hand is left as it is.
 */
export function knowRows(plan: ShapePlan, objects: readonly string[]): void {
  if (objects.every((o) => !o || plan.pieces.has(o))) return;
  const { all, its } = shareOf(plan, rowsOf(plan, objects), objects.length);
  objects.forEach((o, i) => {
    const mine = [...its[i]!];
    if (o && !plan.pieces.has(o) && mine.length && mine.every(([p, n]) => p !== plan.figure.body && n === all.get(p))) plan.pieces.set(o, mine.map(([p]) => p));
  });
}

/** The two sides of a part made of several pieces, by the last of the steps that joined it. */
function parted(f: ShapeFigure, pieces: readonly number[]): [number[], number[]] | null {
  const inside = f.joins.filter((j) => pieces.includes(j.from) && pieces.includes(j.to));
  if (pieces.length < 2) return null;
  // Put together by hand or left by others, they may be several bunches already.
  const steps = inside.length < pieces.length - 1 ? inside : inside.slice(0, -1), side = new Set([steps === inside ? pieces[0]! : inside.at(-1)!.from]);
  for (let more = true; more; ) { more = false; for (const j of steps) if (side.has(j.from) !== side.has(j.to)) { side.add(j.from).add(j.to); more = true; } }
  return [pieces.filter((i) => side.has(i)), pieces.filter((i) => !side.has(i))];
}

/**
 * One part of the list split in two where that is most natural; `index` -1: the body, from which one more part then comes off. What comes in its
 * place, or null when no fold goes through it. No other part changes.
 */
export function planFurther(plan: ShapePlan, had: readonly HadPart[], index: number): ShapeItem[] | null {
  const { figure: f, sizes } = plan, whole = index >= 0 ? had[index]! : null, known = whole ? plan.pieces.get(whole.object) : null;
  const loose = { ...sizes.shape, least: sizes.further, most: 1, leastMm2: sizes.furtherMm2, fullMm2: 4 * sizes.furtherMm2 };
  if (whole && !known) {
    // Changed by hand: as it is on the model that is shown.
    const { shown } = plan, on = unpackChoice(shown, whole.object), near = Int32Array.from(neighboursOf(shown.indices, shown.positions.length / 3)), r = shapeSplit(shown, near, grooveDepths(shown, near, plan.groove, f.mm), Int32Array.from(on, (v) => v - 1), [1], loose);
    if (!r.cuts.length) return null;
    return [1, 0].map((k): ShapeItem => { const side = Uint8Array.from(r.of, (v) => (v === k ? 1 : 0)); return { name: '', kind: 'colour', chosen: true, why: 'natural', object: packChoice(shown, side), rgb: [200, 200, 200], suggested: 'seat', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0 }; });
  }
  const taken = new Map<number, number>();
  piecesIn(plan, had, () => rowsOf(plan, had.map((h) => h.object))).forEach((its, i) => { for (const p of its) if (!taken.has(p)) taken.set(p, i); });
  const pieces = known ?? f.pieces.flatMap((q, i) => (q.mm2 > 0 && !taken.has(i) ? [i] : []));
  let sides = parted(f, pieces);
  if (!sides) {
    // The largest of its pieces, or the only one.
    const main = pieces.reduce((a, b) => (f.pieces[b]!.mm2 > f.pieces[a]!.mm2 ? b : a)), near = Int32Array.from(neighboursOf(plan.mesh.indices, plan.mesh.positions.length / 3));
    const r = shapeSplit(plan.mesh, near, grooveDepths(plan.mesh, near, plan.groove, f.mm), Int32Array.from(f.of, (v) => (v === main ? 0 : -1)), [1], loose);
    if (!r.cuts.length) return null;
    const fresh = addPiece(plan.mesh, near, f, main, Uint8Array.from(r.of, (v) => (v === 1 ? 1 : 0)));
    // What was handed out before has the new piece as well.
    plan.made.clear();
    for (const [k, l] of plan.pieces) if (l.includes(main)) plan.pieces.set(k, [...l, fresh]);
    sides = [[fresh], pieces];
  }
  // Named beside all the others as they are. What is in no part is the body.
  const M = f.pieces.length, [a, b] = sides, split = (i: number): number => (a.includes(i) ? 1 : b.includes(i) ? 2 : 0), rest = known ? 0 : split(f.body), roots = f.pieces.map((_, i) => { const k = split(i); return k ? (k === rest ? M : M + k) : taken.has(i) ? M + 3 + taken.get(i)! : M; });
  return partsOf(plan.mesh, f, roots, plan.colours, plan.many).filter((q) => [M + 1, M + 2].includes(roots[q.pieces[0]!]!))
    // What comes off after it stays out of it.
    .map((q) => itemOf(plan, { ...q, on: q.on.filter((i) => index < 0 || !taken.has(i) || taken.get(i)! < index) }));
}

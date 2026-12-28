/**
 * The plan of a figure by shape and colour (`shapePlan.ts`) as the list of Split it for me: with more or fewer parts, and with one part split further.
 * What a person changed is kept as it is. In the worker, but plain functions with what they need given, so that they are tested without it.
 */
import { grooveDepths, neighboursOf, packChoice, shapeSplit, triangleArea, unpackChoice, type ManyColourSizes, type TriMesh } from '@charm-studio/mesh';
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
/** A part of the list as the app has it. `keep`: changed by hand, so it stays; `off`: not ticked. */
export interface HadPart { object: string; keep: boolean; off: boolean }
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

/** Which pieces something changed by hand has: most of their skin. */
function piecesIn(plan: ShapePlan, object: string): number[] {
  const known = plan.pieces.get(object);
  if (known) return known;
  const on = unpackChoice(plan.shown, object), of = plan.shownOf(), all = new Map<number, number>(), its = new Map<number, number>();
  for (let t = 0; t < on.length; t++) if (of[t]! >= 0) { all.set(of[t]!, (all.get(of[t]!) ?? 0) + 1); if (on[t]) its.set(of[t]!, (its.get(of[t]!) ?? 0) + 1); }
  return [...its].filter(([i, n]) => i !== plan.figure.body && n > all.get(i)! / 2).map(([i]) => i);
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

/** The list with `count` parts, the body among them, or as near to that as it goes. What was changed by hand stays, and counts. */
export function planAt(plan: ShapePlan, count: number, had: readonly HadPart[] = []): { items: ShapeItem[]; levels: Levels } {
  const { figure: f } = plan, held = new Map<number, number>(), kept = had.flatMap((h, i) => (h.object && (h.keep || !plan.pieces.has(h.object)) ? [i] : [])), off = kept.filter((i) => had[i]!.off).length;
  for (const i of kept) for (const p of piecesIn(plan, had[i]!.object)) if (!held.has(p)) held.set(p, i);
  // Pieces held by hand are out of the way: the number of a part of the list, after those of the pieces.
  const M = f.pieces.length, at = (n: number): number[] => rootsAt(f, n).map((r, i) => (held.has(i) ? M + held.get(i)! : r));
  const own = kept.filter((i) => ![...held.values()].includes(i)).length, size = (roots: readonly number[]): number => new Set(roots.filter((_, i) => f.pieces[i]!.mm2 > 0)).size + own - off;
  const sizes = Array.from({ length: f.most - LEAST_PARTS + 1 }, (_, i) => size(at(LEAST_PARTS + i))), least = sizes[0]!, most = sizes.at(-1)!, want = Math.max(least, Math.min(most, Math.round(count))), level = Math.max(0, sizes.findIndex((n) => n >= want)), roots = at(LEAST_PARTS + level);
  const list = partsOf(plan.mesh, f, roots, plan.colours, plan.many).slice(1), items = list.map((part): ShapeItem => {
    const h = held.get(part.pieces[0]!), item = itemOf(plan, h === undefined || plan.pieces.has(had[h]!.object) ? part : { ...part, small: true });
    return h === undefined ? item : { ...item, object: had[h]!.object, had: h };
  });
  // Something drawn by hand that is most of no piece comes off first, so that it stays as it was drawn; so does what was changed.
  const drawn = kept.filter((i) => !plan.pieces.has(had[i]!.object)), first = drawn.map((i): ShapeItem => items.find((q) => q.had === i) ?? { name: '', kind: 'colour', chosen: true, why: 'natural', object: had[i]!.object, rgb: [200, 200, 200], suggested: 'seat', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, had: i });
  return { items: [...first, ...items.filter((q) => !first.includes(q))], levels: { at: sizes[level]!, least, most } };
}

/** With every colour its own part: what more than one colour is left on, by the list as it is now, ticked and changed by hand as it may be. */
export function mixedIn(plan: ShapePlan, had: readonly Pick<HadPart, 'object' | 'off'>[]): MixedArea[] {
  const { figure: f, shown } = plan, of = plan.shownOf(), n = of.length;
  if (!f.every) return [];
  // The first of the list that has a triangle takes it, as in the cutting; what is left is the body.
  const whose = new Int32Array(n).fill(-1), has = new Map<number, Map<number, number>>();
  had.forEach((h, i) => { if (h.object && !h.off) unpackChoice(shown, h.object).forEach((v, t) => { if (v && whose[t]! < 0) whose[t] = i; }); });
  for (let t = 0; t < n; t++) {
    if (of[t]! < 0) continue;
    const m = has.get(whose[t]!) ?? new Map<number, number>();
    has.set(whose[t]!, m.set(of[t]!, (m.get(of[t]!) ?? 0) + triangleArea(shown.positions, shown.indices, t)));
  }
  return [...has].sort((a, b) => a[0] - b[0]).flatMap(([on, m]) => mixedOf(f, m, plan.sizes.every.speckMm2).map(({ colour, ...a }): MixedArea => ({ on, ...a, rgb: [...(plan.colours[colour] ?? [200, 200, 200])] as Rgb })));
}

/** Some pieces as a part of the list by themselves, whatever they are too small for (`MixedArea`). */
export function planTake(plan: ShapePlan, pieces: readonly number[]): ShapeItem {
  const M = plan.figure.pieces.length, roots = plan.figure.pieces.map((_, i) => (pieces.includes(i) ? M + 1 : M)), part = partsOf(plan.mesh, plan.figure, roots, plan.colours, plan.many).find((q) => roots[q.pieces[0]!] === M + 1)!;
  return itemOf(plan, { ...part, on: [] });
}

/** Parts made one by hand: it is known by the pieces it is made of, so that it keeps its place among the others with more or fewer parts. */
export function knowGroup(plan: ShapePlan, object: string, members: readonly string[]): void {
  const pieces = [...new Set(members.flatMap((m) => piecesIn(plan, m)))];
  if (pieces.length) plan.pieces.set(object, pieces);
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
  had.forEach((h, i) => { if (h.object) for (const p of piecesIn(plan, h.object)) if (!taken.has(p)) taken.set(p, i); });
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

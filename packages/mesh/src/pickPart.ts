/**
 * Click a part (CX-56a): turns points that a person clicked on the skin of a model into the part they mean, with its edge ready to become
 * a cut. What could be meant is worked out once (`pickModel`); a point then gives the smallest thing it lies on, a claw before its foot.
 *
 * A point to leave out that lies on something of its own takes that off as a whole, a flame off its tail. Else both sides grow from their
 * points over the skin, and the border goes between them where the model has a crease, a change of colour or a narrow place, not just
 * round a point: that is how a limb that was not found is still told from the body with two points, and no slivers, holes or islands are
 * left. Points to add join things that touch into one area; things that do not touch stay areas of their own, each with its own edge.
 *
 * An answer takes much less than a tenth of a second on 400,000 triangles: soon enough to light up what is under the pointer.
 */
import { SmallestCut } from './minCut';
import { beyond, clearness, evened, factsOf, holds, listed, marked, nearestTo, pickedOf, type PatchNet, type PickedArea, type PickInner, type PickModel } from './pickModel';
import type { Vec3 } from './types';

/** A triangle of the mesh, or a place on its skin or close to it, mm. */
export type PickPoint = number | Vec3;

/** Why a point gives nothing, or what is chosen cannot be cut out. */
export type PickReason =
  | 'bad-mesh' // nothing that can be read as a model
  | 'no-point' // no point to add was given
  | 'off-model' // the point lies nowhere on the model
  | 'cut-face' // ...on a face that a cut left
  | 'body' // ...on the body itself: nothing there sticks out or has a colour of its own
  | 'clash' // ...so near to a point to leave out that no border fits between them
  | 'loose' // what is chosen hangs on nothing: there is nothing to cut
  | 'no-line'; // ...has too short an edge for a line to cut along

export interface Picked {
  /** 1 for each chosen triangle: what lights up. */
  on: Uint8Array;
  /** What was chosen, the largest first: things that touch are one area. */
  areas: PickedArea[];
  /** Why there is nothing, or why the first of `missed` gave nothing; null when all is well. */
  reason: PickReason | null;
  /** The points to add that gave nothing, by their place in the list. */
  missed: { point: number; reason: PickReason }[];
}

/** The smallest thing at a point, by its place in `model.things`, or -1: what a first click there takes. */
export function thingAt({ inner: m }: PickModel, point: PickPoint): number {
  const t = m ? placeOf(m, point) : -1;
  return t < 0 ? -1 : m!.at[t]!;
}

/** Part of the skin, and which thing it is, or -1. `sized`: another size of it was asked for, so what lies in it does not come along. */
interface Piece { list: Uint32Array; thing: number; sized?: boolean }

/**
 * What the points mean. `add`: points on what is to be chosen, each of which brings the whole thing it lies on; `out`: points that must
 * not be chosen. `light`: only to light it up under the pointer, sooner; areas that had to be made then come without edges and way. The same
 * points on the same model always give the same. The areas can be those of `model.things`: not to be written to. `sized`: for a point to add,
 * the area it brings in place of the thing it lies on (`areaAt`).
 */
export function pickPart({ inner: m }: PickModel, { add, out = [], light = false, sized = [] }: { add: readonly PickPoint[]; out?: readonly PickPoint[]; light?: boolean; sized?: readonly (Uint32Array | null)[] }): Picked {
  if (!m || !add.length) return { on: new Uint8Array(m?.at.length ?? 0), areas: [], reason: m ? 'no-point' : 'bad-mesh', missed: [] };
  const adds = add.map((q) => placeOf(m, q)), good = adds.filter((t) => t >= 0), outs = [...new Set(out.map((q) => placeOf(m, q)))].filter((t) => t >= 0 && !m.made?.[t]).sort((a, b) => a - b);
  const pieces = adds.map((t, i): Piece | PickReason => (t < 0 ? 'off-model' : m.made?.[t] ? 'cut-face' : pieceAt(m, t, outs, good, sized[i] ?? null)));
  // A point on the body beside what is chosen makes it reach out to there.
  const known = pieces.filter((q) => typeof q !== 'string');
  if (known.length) pieces.forEach((q, i) => { if (q === 'body') pieces[i] = stretched(m, known, adds[i]!, outs) ?? q; });
  const areas = areasOf(m, pieces, adds, outs, light), on = new Uint8Array(m.at.length), missed = pieces.flatMap((reason, point) => (typeof reason === 'string' ? [{ point, reason }] : []));
  for (const a of areas) for (const t of a.triangles) on[t] = 1;
  const loose = light ? undefined : areas.find((a) => !a.edges.length), closed = loose && !factsOf(m, loose.triangles, marked(on.length, loose.triangles)).long;
  return { on, areas, reason: missed[0]?.reason ?? (loose ? (closed ? 'loose' : 'no-line') : null), missed };
}

/** Of an area whose size was chosen, only spots up to this share of it come along: a face that looks out of the hair does not. */
const SPOT_SHARE = 0.02;
const placeOf = (m: PickInner, q: PickPoint): number => (typeof q !== 'number' ? nearestTo(m, q) : Number.isInteger(q) && q >= 0 && q < m.at.length ? q : -1);

/** What one point to add brings, less the points to leave out. */
function pieceAt(m: PickInner, t: number, outs: readonly number[], adds: readonly number[], sized: Uint32Array | null): Piece | PickReason {
  const { things, sizes } = m, n = m.at.length, is = sized ? things.findIndex((q) => q.triangles === sized) : -1, own = is < 0 ? m.at[t]! : is, area = sized ?? (own < 0 ? null : things[own]!.triangles), rest = { thing: own, ...(sized && is < 0 && { sized: true }) }, within = area ? outs.filter((o) => holds(area, o)) : outs;
  if (outs.includes(t)) return 'clash';
  if (!within.length && area) return { list: area, ...rest };
  // On the body: something that was not found, when it is clear enough where it ends.
  const part = !area ? undiscovered(m, t, within) : null;
  if (part) return { list: part, thing: -1 };
  if (!within.length) return 'body';
  // What a point to leave out means itself comes off as a whole, when no point to add lies on it.
  const off = new Set<number>(), open: number[] = [], base = area ? marked(n, area) : new Uint8Array(n).fill(1), on = base.slice();
  for (const o of within) { const i = things.findIndex((q) => holds(q.triangles, o) && !adds.some((a) => holds(q.triangles, a))); if (i < 0) open.push(o); else off.add(i); }
  for (const i of off) for (const q of things[i]!.triangles) on[q] = 0;
  if (off.size) {
    // ...with the strips it would leave between itself and the edge.
    const rest = listed(on), thin = sizes.thinMm, gone = beyond(m, (q) => !!on[q], rest, (q) => !!base[q] && !on[q], thin), edge = beyond(m, (q) => !!on[q], rest, (q) => !base[q], thin);
    for (const [q, d] of gone) if (d + (edge.get(q) ?? Infinity) <= thin) on[q] = 0;
  }
  if (!on[t]) return 'clash';
  // What lay in it without being a part of it, the eyes in a face, does not come along now either.
  if (!open.length) return { list: listed(on), ...rest, ...(area && { sized: true }) };
  // The area was right but for that: as little as is clear goes.
  const side = grown(m, t, open, on, !!area);
  return side ? { list: listed(side.on), ...rest, ...(area && { sized: true }) } : 'clash';
}

/** How far each patch lies from the nearest of some, from middle to middle over the skin, through `inside` only. */
function ways(net: PatchNet, from: readonly number[], inside: Uint8Array | null = null): Float64Array {
  const far = new Float64Array(net.count).fill(Infinity), heap: number[] = [], put = (i: number, r: number): void => { heap[i] = r; place[r] = i; }, place = new Int32Array(net.count).fill(-1);
  const rise = (r: number): void => {
    let i = place[r]! < 0 ? heap.push(r) - 1 : place[r]!;
    for (; i; ) { const up = (i - 1) >> 1; if (far[heap[up]!]! <= far[r]!) break; put(i, heap[up]!); i = up; }
    put(i, r);
  };
  for (const r of from) { far[r] = 0; rise(r); }
  while (heap.length) {
    const r = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let down = 2 * i + 1;
        if (down + 1 < heap.length && far[heap[down + 1]!]! < far[heap[down]!]!) down++;
        if (down >= heap.length || far[last]! <= far[heap[down]!]!) break;
        put(i, heap[down]!);
        i = down;
      }
      put(i, last);
    }
    place[r] = -1;
    for (let e = net.start[r]!; e < net.start[r + 1]!; e++) {
      const o = net.to[e]!, d = far[r]! + net.far[e]!;
      if (d < far[o]! && (!inside || inside[o])) { far[o] = d; rise(o); }
    }
  }
  return far;
}

/** One side of a border between points: its triangles, how clear the border is, and how much of the skin it has. */
interface Side { on: Uint8Array; clear: number; areaMm2: number }

/**
 * The side of a point when it and others to leave out grow over `base` until they meet; null when they are so near to each other that
 * nothing lies between them. Every border on the way from the one to the others is tried. The first that closes off a clear piece
 * is taken, looking out from the point, then in from the others (`fromOuts`: the other way round); where none does, the one halfway. It then
 * settles where it costs least.
 */
function grown(m: PickInner, t: number, outs: readonly number[], base: Uint8Array, fromOuts = false): Side | null {
  const { net, tree: { patch }, sizes, unit } = m, from = patch[t]!, to = [...new Set(outs.map((o) => patch[o]!))], inside = new Uint8Array(net.count);
  if (to.includes(from)) return null;
  for (let i = 0; i < base.length; i++) if (base[i]) inside[patch[i]!] = 1;
  const mine = ways(net, [from], inside), theirs = ways(net, to, inside), away = theirs[from]!, side = new Uint8Array(net.count);
  const order = Uint32Array.from(mine.keys()).filter((r) => mine[r]! < Infinity), all = order.reduce((s, r) => s + net.areaMm2[r]!, 0);
  if (away < Infinity) {
    // From one border to the next patches change sides one by one, those behind the point from the nearest on; neither side ever falls apart.
    const lead = mine.map((d, r) => Math.round((1e9 * (d - theirs[r]!)) / away) / 1e9), last = Math.min(...to.map((r) => lead[r]!)), steps = order.sort((a, b) => lead[a]! - lead[b]! || mine[a]! - mine[b]! || a - b).filter((r) => lead[r]! < last);
    const area = new Float64Array(steps.length), score = new Float64Array(steps.length);
    let size = 0, cost = 0;
    steps.forEach((r, i) => {
      side[r] = 1;
      size += net.areaMm2[r]!;
      for (let e = net.start[r]!; e < net.start[r + 1]!; e++) if (inside[net.to[e]!]) cost += side[net.to[e]!] ? -net.cost[e]! : net.cost[e]!;
      area[i] = size;
      // Between two alike the one farther from both points.
      score[i] = clearness(Math.min(size, all - size), Math.max(0, cost), unit) * (1 - lead[r]! ** 2 / 2);
    });
    const best = clearest(area, score, all, sizes.clear / 2, fromOuts), end = best < 0 ? steps.filter((r) => lead[r]! <= 0).length : best + 1;
    side.fill(0);
    for (const r of steps.subarray(0, end)) side[r] = 1;
    settle(net, side, inside, [from], to);
  } else for (const r of order) side[r] = 1;
  const rough = new Uint8Array(base.length);
  for (let i = 0; i < rough.length; i++) if (base[i] && side[patch[i]!]) rough[i] = 1;
  const smooth = evened(m, rough, sizes.evenMm, base), on = smooth[t] ? smooth : rough, list = listed(on), { areaMm2, cost } = factsOf(m, list, on);
  return { on, areaMm2, clear: clearness(areaMm2, cost, unit) };
}

/** Of borders one after the other the first with a clear piece behind it: on the near side, else the last with one on the far side; -1 when there is none. */
function clearest(area: Float64Array, score: Float64Array, all: number, clear: number, fromOuts: boolean): number {
  const most = score.reduce((a, b) => Math.max(a, b), 0), least = Math.min(clear, 0.75 * most);
  // Nothing is clearer than a round patch in smooth skin.
  if (most < 1.2) return -1;
  const peak = (i: number, size: (j: number) => number): boolean => {
    if (score[i]! < least || size(i) > all / 2) return false;
    for (const step of [-1, 1]) for (let j = i + step; j >= 0 && j < score.length && size(j) < 2.5 * size(i) && size(i) < 2.5 * size(j); j += step) if (score[j]! > score[i]!) return false;
    return true;
  };
  const near = (): number => { for (let i = 0; i < score.length; i++) if (peak(i, (j) => area[j]!)) return i; return -1; }, far = (): number => { for (let i = score.length - 1; i >= 0; i--) if (peak(i, (j) => all - area[j]!)) return i; return -1; };
  const [one, two] = fromOuts ? [far, near] : [near, far], first = one(), found = first >= 0 ? first : two();
  if (found >= 0) return found;
  return score.indexOf(most);
}

/** Moves a border between patches to where it costs least, no farther than two patches, or as far as `free` says. `mine` and `theirs` keep their sides. */
function settle(net: PatchNet, side: Uint8Array, inside: Uint8Array, mine: readonly number[], theirs: readonly number[], free?: ReadonlySet<number>): void {
  const near = new Set(free), each = (r: number, f: (o: number, e: number) => void): void => { for (let e = net.start[r]!; e < net.start[r + 1]!; e++) if (inside[net.to[e]!]) f(net.to[e]!, e); };
  if (!free) {
    for (let r = 0; r < net.count; r++) if (side[r]) each(r, (o) => { if (!side[o]) near.add(r).add(o); });
    for (const r of [...near]) each(r, (o) => near.add(o));
  }
  for (const r of [...mine, ...theirs]) near.delete(r);
  // Something hardly larger than that stays as it is, or it would shrink to its point.
  let all = 0, sure = 0;
  for (let r = 0; r < net.count; r++) if (side[r]) { all += net.areaMm2[r]!; if (!near.has(r)) sure += net.areaMm2[r]!; }
  if (sure < all / 2) return;
  const list = [...near].sort((a, b) => a - b), place = new Map(list.map((r, i) => [r, i])), cut = new SmallestCut(list.length, list.reduce((s, r) => s + net.start[r + 1]! - net.start[r]!, 0));
  list.forEach((r, i) => each(r, (o, e) => {
    const j = place.get(o), cost = net.cost[e]!;
    if (j === undefined) cut.tie(i, side[o] ? cost : 0, side[o] ? 0 : cost);
    else if (j > i) cut.join(i, j, cost, cost);
  }));
  const ours = cut.run();
  list.forEach((r, i) => { side[r] = ours[i]!; });
}

/** Something at a point on the body that was not found before: told from the points to leave out, or from the far end of the model, by a border clear enough. */
function undiscovered(m: PickInner, t: number, outs: readonly number[]): Uint32Array | null {
  const { net, sizes, tree: { patch, triangleMm2 } } = m, far = outs.length ? null : ways(net, [patch[t]!]);
  const end = far ? far.reduce((a, d, r) => (d < Infinity && d > far[a]! ? r : a), patch[t]!) : -1, side = grown(m, t, far ? [net.tris[net.first[end]!]!] : outs, new Uint8Array(m.at.length).fill(1));
  if (!side?.on[t] || side.areaMm2 > sizes.mostShare * m.skinMm2 || side.clear < (far ? sizes.clear : sizes.clear / 2)) return null;
  // What has parts of its own on it is the body.
  const list = listed(side.on), parts = list.reduce((s, q) => s + (m.at[q]! >= 0 ? triangleMm2[q]! : 0), 0);
  return parts > sizes.holeShare * side.areaMm2 || (far && side.areaMm2 < sizes.stands * Math.hypot(...factsOf(m, list, side.on).arrow)) ? null : list;
}

/** The nearest of what is chosen, reaching out to a point on the body: the shortest edge around both. Null when the point is too far away. */
function stretched(m: PickInner, chosen: readonly Piece[], t: number, outs: readonly number[]): Piece | null {
  const { net, sizes, tree: { patch } } = m, far = ways(net, [patch[t]!]), start = (l: Uint32Array): number => l.reduce((a, q) => (far[patch[q]!]! < far[a]! ? patch[q]! : a), patch[l[0]!]!);
  const piece = chosen.reduce((a, b) => (far[start(b.list)]! < far[start(a.list)]! ? b : a)), on = marked(m.at.length, piece.list), reach = far[start(piece.list)]!, mine = new Set<number>();
  if (reach > sizes.reachMm) return null;
  for (let r = 0; r < net.count; r++) { let part = 0; for (let i = net.first[r]!; i < net.first[r + 1]!; i++) part += on[net.tris[i]!]!; if (2 * part > net.first[r + 1]! - net.first[r]!) mine.add(r); }
  const from = ways(net, [...mine].sort((a, b) => a - b)), side = new Uint8Array(net.count), free = new Set<number>(), taken = (r: number): boolean => m.at[net.tris[net.first[r]!]!]! >= 0;
  for (const r of mine) side[r] = 1;
  // The way there is a part of it.
  const way = [start(piece.list)];
  while (far[way.at(-1)!]) { const r = way.at(-1)!; let next = r; for (let e = net.start[r]!; e < net.start[r + 1]!; e++) if (far[net.to[e]!]! < far[next]!) next = net.to[e]!; way.push(next); }
  for (const r of way) side[r] = 1;
  if (outs.some((o) => side[patch[o]!])) return null;
  for (let r = 0; r < net.count; r++) if (!mine.has(r) && from[r]! <= 1.5 * reach && !taken(r)) free.add(r);
  settle(net, side, new Uint8Array(net.count).fill(1), [...mine, ...way], outs.map((o) => patch[o]!), free);
  const rough = on.slice();
  for (let i = 0; i < rough.length; i++) if (side[patch[i]!]) rough[i] = 1;
  const wide = evened(m, rough, sizes.evenMm, on);
  return { list: listed(wide), thing: piece.thing };
}

/** The pieces as areas. Those that touch are one, without a gap between them; what no point to add lies on goes, and what lies in it comes along. */
function areasOf(m: PickInner, pieces: readonly (Piece | PickReason)[], adds: readonly number[], outs: readonly number[], light: boolean): PickedArea[] {
  const { things, raw, tree: { neighbours: near }, sizes } = m, n = m.at.length, owner = new Int32Array(n).fill(-1), all: { piece: Piece; points: number[] }[] = [];
  // Each piece once, however many points brought it.
  pieces.forEach((piece, i) => {
    if (typeof piece === 'string') return;
    const same = all.find((a) => a.piece.list.length === piece.list.length && a.piece.list.every((t, j) => t === piece.list[j]));
    if (same) same.points.push(adds[i]!); else all.push({ piece, points: [adds[i]!] });
  });
  const whole = (piece: Piece): PickedArea | null => (things[piece.thing]?.triangles === piece.list ? things[piece.thing]! : null), only = all.length === 1 ? whole(all[0]!.piece) : null;
  if (only) return [only];
  const group = all.map((_, i) => i), root = (i: number): number => { while (group[i] !== i) i = group[i]!; return i; }, join = (a: number, b: number): void => { const [p, q] = [root(a), root(b)]; group[Math.max(p, q)] = Math.min(p, q); };
  // Whole things touch where their grounds had them touch, even when their edges have moved apart since.
  const lists = all.map(({ piece: { list, thing } }) => (things[thing]?.triangles === list ? [list, raw[thing]!] : [list]));
  lists.forEach((l, i) => { for (const part of l) for (const t of part) { if (owner[t]! >= 0) join(owner[t]!, i); else owner[t] = i; } });
  lists.forEach((l, i) => { for (const part of l) for (const t of part) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && owner[o]! >= 0) join(owner[o]!, i); } });
  return [...new Set(group.map((_, i) => root(i)))].flatMap((g) => {
    const mine = all.filter((_, i) => root(i) === g), on = marked(n, mine[0]!.piece.list), largest = mine.reduce((a, b) => (b.piece.list.length > a.piece.list.length ? b : a)).piece;
    for (const { piece } of mine.slice(1)) for (const t of piece.list) on[t] = 1;
    // Everything lies on one whole thing.
    const all1 = whole(largest);
    if (all1 && (mine.length < 2 || listed(on).length === largest.list.length)) return [all1];
    if (mine.length > 1) {
      // The gap between two of them, where they come close.
      const least = new Map<number, number>(), gap: number[] = [], wide = 2 * sizes.snapMm;
      for (const { piece: { list } } of mine) for (const [t, d] of beyond(m, (q) => !on[q], besideOf(m, list, on), (q) => holds(list, q), wide)) { const other = least.get(t); if (other !== undefined && other + d <= wide) gap.push(t); least.set(t, Math.min(d, other ?? Infinity)); }
      for (const t of gap) on[t] = 1;
    }
    const seen = new Uint8Array(n);
    return mine.flatMap(({ points }) => points).flatMap((t) => {
      if (seen[t] || !on[t]) return [];
      const one = pieceOf(m, on, t, outs, mine.some((a) => a.piece.sized) ? SPOT_SHARE : sizes.holeShare), list = listed(one), area = pickedOf(m, list, !light);
      for (const q of list) seen[q] = 1;
      // It is still the thing that nearly all of it is.
      const as = mine.map(({ piece }) => things[piece.thing]).find((q) => q && Math.abs(q.areaMm2 - area.areaMm2) < 0.1 * area.areaMm2);
      return [as ? { ...area, kind: as.kind, side: as.side, name: as.name } : area];
    });
  }).sort((a, b) => b.areaMm2 - a.areaMm2 || a.triangles[0]! - b.triangles[0]!);
}

/** The triangles outside `on` that lie beside a list. */
function besideOf({ tree: { neighbours: near } }: PickInner, list: Uint32Array, on: Uint8Array): Set<number> {
  const out = new Set<number>();
  for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o]) out.add(o); }
  return out;
}

/** The one piece of `on` that a triangle lies on, with the holes in it that no point to leave out lies in. */
function pieceOf({ tree: { neighbours: near, triangleMm2 } }: PickInner, on: Uint8Array, t: number, outs: readonly number[], share: number): Uint8Array {
  const one = new Uint8Array(on.length), list = [t];
  let size = 0;
  one[t] = 1;
  for (const q of list) { size += triangleMm2[q]!; for (let k = 0; k < 3; k++) { const o = near[3 * q + k]!; if (o >= 0 && on[o] && !one[o]) { one[o] = 1; list.push(o); } } }
  // What lies beyond its edge, followed no farther than a hole can be large. 2: seen, and no hole.
  const most = share * size, beyondIt = new Uint8Array(on.length);
  for (const o of outs) beyondIt[o] = 2;
  for (const q of list.slice()) for (let k = 0; k < 3; k++) {
    const o = near[3 * q + k]!;
    if (o < 0 || one[o] || beyondIt[o]) continue;
    const hole = [o];
    let sum = 0, open = false;
    beyondIt[o] = 1;
    for (const h of hole) {
      sum += triangleMm2[h]!;
      for (let j = 0; j < 3; j++) { const u = near[3 * h + j]!; if (u < 0 || one[u]) continue; if (beyondIt[u] === 2) open = true; else if (!beyondIt[u]) { beyondIt[u] = 1; hole.push(u); } }
      if (open || sum > most) { open = true; break; }
    }
    for (const h of hole) if (open) beyondIt[h] = 2; else one[h] = 1;
  }
  return one;
}

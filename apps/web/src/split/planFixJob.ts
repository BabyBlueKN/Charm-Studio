/** Corrections to the plan of Split it for me, as the model's worker makes them. Plain functions, so that they can be tested and timed without it. */
import { type CutAway, brushed, clearWay, edgesOfArea, fromEdge, giveTo, insideLine, inRegion, lookAt, ownersOf, packChoice, patchAt, planBits, rayHit, regionsAt, seen, takeFrom, TriTree, type PlanBitSizes, type RegionTree, type SettleSizes, type TriMesh, type Vec3, likeOf, settleStroke, triangleArea } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { maskOf, near } from './planShape';
import { goesAlong, type SeamMoved } from './seamMove';

type Mesh = TriMesh & { source: Int32Array };
/** `part`: the place in the plan of the part that is corrected; a part left out of the plan has a blank object. */
/** `on`: the piece of the quick preview it was made on; pulled apart, the others are not in its way. */
export type PlanFix =
  /** `size`: which of the areas round the triangle, from small to large; missing: the one that stands out. */
  | { kind: 'click'; part: number; add: boolean; at: { from: Vec3; way: Vec3 } | { triangle: number }; size?: number; on?: string }
  | { kind: 'brush'; part: number; add: boolean; eye: Vec3; ways: Vec3[]; cut?: CutAway | undefined; radiusMm: number; on?: string; /** The edge goes to the groove or colour line beside the stroke. */ settle?: SettleSizes }
  /** The edge all round, out by so many mm, or in. */
  | { kind: 'edge'; part: number; mm: number }
  /** -1: with the body. */
  | { kind: 'join'; part: number; to: number }
  /** Its edge goes along this line now. */
  | { kind: 'line'; part: number; line: Vec3[]; /** Only beside the stretches that moved; the rest of the edge stays to the last triangle. */ moved?: SeamMoved | undefined }
  /** What lies inside the line, or this area, becomes a part, put into the list at `at`. */
  | { kind: 'own'; line: Vec3[] } | { kind: 'own'; object: string }
  | { kind: 'bit'; from: number; to: number; triangle: number; loose: boolean };
export interface PlanFixed {
  objects: string[];
  /** Of a part of its own: its place in the list. */
  at?: number;
  /** Of a click: the triangle, which of the areas it took, and how many there are. */
  click?: { triangle: number; size: number; of: number };
}
const same = (a: Uint8Array, b: Uint8Array): boolean => { if (a !== b) for (let t = 0; t < a.length; t++) if (!a[t] !== !b[t]) return false; return true; };
const middleOf = ({ positions: p, indices: x }: Mesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const trees = new WeakMap<Mesh, TriTree>();
export function treeFor(mesh: Mesh): TriTree {
  let t = trees.get(mesh);
  if (!t) trees.set(mesh, (t = new TriTree(mesh.positions, mesh.indices)));
  return t;
}
const masksFor = (mesh: Mesh, objects: readonly string[]): (Uint8Array | null)[] => objects.map((o) => (o ? maskOf(mesh, o) : null));
/** The closing faces of the preview are not of the model either. */
const INSIDE = 'That is the inside of the part. Use the tool on its surface.';
/** Skin that was painted anew has one number for many triangles all over the model: a few of them do not go anywhere without the rest. */
const STUCK = 'This bit cannot be moved by itself, so nothing was changed. Cutting leaves such bits off.';
const CUT = 'That is a face made by a cut. Click on the surface of the model itself.';

/** The areas round a click that can go to the part, or off it, from small to large, and the one that stands out: the patch of one colour, unless that is most of what it lies on. */
function areasAt(mesh: Mesh, owner: Int32Array, paint: Uint8Array | null, tree: RegionTree, t: number, part: number, add: boolean): { areas: Uint8Array[]; best: number } {
  const n = owner.length, may = (on: Uint8Array): Uint8Array => Uint8Array.from(on, (v, k) => (v && (owner[k] === part) !== add ? 1 : 0)), count = (on: Uint8Array): number => on.reduce((a, v) => a + v, 0);
  const patch = patchAt(near(mesh), owner, paint, t), whole = owner.reduce((a, o) => a + (o === owner[t] ? 1 : 0), 0), { regions, best } = regionsAt(tree, t);
  const list = [...regions.map((r, i) => ({ on: may(inRegion(tree, r)), best: i === best })), { on: may(patch), best: false }].map((a) => ({ ...a, n: count(a.on) })).filter((a) => a.n && a.n < 0.9 * n);
  const patched = list.at(-1), liked = patched && patched.n <= whole / 2 ? patched.n : (list.find((a) => a.best)?.n ?? list[0]?.n);
  const kept = [...new Map(list.map((a) => [a.n, a])).values()].sort((a, b) => a.n - b.n);
  return { areas: kept.map((a) => a.on), best: Math.max(0, kept.findIndex((a) => a.n === liked)) };
}

export function planFix(mesh: Mesh, objects: readonly string[], fix: PlanFix, paint: Uint8Array | null, regions: () => RegionTree, locked: readonly number[] = [], only?: Uint8Array): PlanFixed {
  const n = mesh.source.length, beside = near(mesh), masks = masksFor(mesh, objects), owner = ownersOf(masks, n), list = objects.slice();
  /** Only what changed gets a new text, so that the rest is known to be as it was. */
  const kept = (now: readonly (Uint8Array | null)[]): string[] => list.map((o, i) => { const on = now[i], was = masks[i]; return on && !(was && same(on, was)) ? packChoice(mesh, on) : on ? o : ''; });
  const left = (now: readonly (Uint8Array | null)[], part: number): void => { if (!ownersOf(now, n).includes(part)) throw new Error('Nothing would be left of this part. Join it with another one instead.'); };
  const free = (area: Uint8Array): Uint8Array => (locked.length ? Uint8Array.from(area, (v, t) => (v && !locked.includes(owner[t]!) ? 1 : 0)) : area);
  /** What a locked part would get goes nowhere: it stays as it is. */
  const unlocked = <T extends readonly (Uint8Array | null)[]>(now: T): T => {
    if (locked.length) {
      // What it has of the skin, not only what is said of it: something before it in the list that gives way leaves skin to it.
      const is = ownersOf(now, n), lost = locked.some((i) => { const a = masks[i], b = now[i]; return !!a && (!b || !same(a, b)); });
      if (lost || owner.some((o, t) => o !== is[t] && (locked.includes(o) || locked.includes(is[t]!)))) throw new Error('This would change a part that is locked. Unlock it first.');
    }
    return now;
  };
  const moved = (area: Uint8Array, part: number, add: boolean): string[] => {
    const now = unlocked(add ? giveTo(beside, masks, free(area), part) : takeFrom(mesh, beside, masks, area, part));
    left(now, part);
    return kept(now);
  };
  const some = (now: string[]): string[] => { if (now.every((o, i) => o === list[i])) throw new Error(STUCK); return now; };
  switch (fix.kind) {
    case 'click': {
      const t = 'triangle' in fix.at ? fix.at.triangle : only ? seen(treeFor(mesh), fix.at.from, fix.at.way, only) : rayHit(mesh, fix.at.from, fix.at.way);
      if (t < 0 && only) throw new Error(INSIDE);
      if (t < 0) return { objects: list };
      if (mesh.source[t] === -1) throw new Error(CUT);
      if ((owner[t] === fix.part) === fix.add) throw new Error(fix.add ? 'That belongs to this part already.' : 'That is not on this part. Click on the lit part to take from it.');
      const { areas, best } = areasAt(mesh, owner, paint, regions(), t, fix.part, fix.add), size = Math.max(0, Math.min(areas.length - 1, fix.size ?? best));
      return areas.length ? { objects: some(moved(areas[size]!, fix.part, fix.add)), click: { triangle: t, size, of: areas.length } } : { objects: list };
    }
    case 'brush': {
      const area = brushed(mesh, beside, treeFor(mesh), fix.eye, fix.ways, fix.radiusMm, only, fix.cut);
      if (!area.includes(1) && only) throw new Error(INSIDE);
      if (!area.includes(1)) return { objects: list };
      const painted = unlocked(fix.add ? giveTo(beside, masks, free(area), fix.part) : takeFrom(mesh, beside, masks, area, fix.part)), now = fix.settle ? settleStroke(mesh, regions(), masks, painted, area, fix.part, fix.settle, fix.radiusMm, locked) : painted;
      left(unlocked(now), fix.part);
      return { objects: kept(now) };
    }
    case 'edge': {
      const on = masks[fix.part];
      if (!on || !fix.mm) return { objects: list };
      const mm = Math.abs(fix.mm), far = fromEdge(mesh, beside, on, mm, fix.mm < 0);
      return { objects: moved(Uint8Array.from(far, (d) => (d <= mm ? 1 : 0)), fix.part, fix.mm > 0) };
    }
    case 'join': {
      const on = masks[fix.part], onto = masks[fix.to], now = masks.slice();
      if (!on) return { objects: list };
      now[fix.part] = null;
      // Skin that lies under a part cut before both, an eye in the face, goes along.
      if (onto) now[fix.to] = Uint8Array.from(onto, (v, t) => (v || (on[t] && (owner[t] === fix.part || owner[t]! < fix.to)) ? 1 : 0));
      return { objects: kept(unlocked(now)) };
    }
    case 'line': {
      const was = masks[fix.part], on = was && insideLine(mesh, beside, treeFor(mesh), fix.line, was, splitterDefaults.planFix.line);
      if (!on) throw new Error('This line does not go round the part. Move the dots so that it does.');
      if (fix.moved) for (let t = 0; t < n; t++) if (!on[t] !== !was[t] && !goesAlong(middleOf(mesh, t), fix.moved)) on[t] = was[t]!;
      const more = giveTo(beside, masks, free(Uint8Array.from(on, (v, t) => (v && !was[t] ? 1 : 0))), fix.part), less = takeFrom(mesh, beside, more, Uint8Array.from(was, (v, t) => (v && !on[t] ? 1 : 0)), fix.part);
      left(unlocked(less), fix.part);
      return { objects: kept(less) };
    }
    case 'own': {
      const on = 'object' in fix ? maskOf(mesh, fix.object) : insideLine(mesh, beside, treeFor(mesh), fix.line, null, splitterDefaults.planFix.line);
      if (!on) throw new Error('This line goes round nothing that can be a part. Move the dots further apart.');
      // Before the first part it takes from, so that what it lies on keeps the skin under it.
      const first = owner.reduce((a, o, t) => (on[t] && o >= 0 && o < a ? o : a), objects.length), now = [...masks.slice(0, first), new Uint8Array(n), ...masks.slice(first)];
      list.splice(first, 0, '');
      masks.splice(first, 0, null);
      return { objects: kept(giveTo(beside, now, free(on), first)), at: first };
    }
    case 'bit': return { objects: some(kept(unlocked(giveTo(beside, masks, patchAt(beside, owner, fix.loose ? null : paint, fix.triangle), fix.to)))) };
  }
}

/** Without the bits that would stay where they are when they are given to the other part: a part is kept by the numbers of its triangles, and of a number the larger share decides (`packChoice`). */
function movable<B extends { from: number; to: number; triangles: number[] }>(mesh: Mesh, owner: Int32Array, bits: B[]): B[] {
  const { positions, indices, source } = mesh, most = source.reduce((m, s) => Math.max(m, s), -1) + 1, idOf = (t: number): number => { const s = source[t]!; return s >= -1 ? s : most + likeOf(s); }, size = (t: number): number => Math.max(1e-12, triangleArea(positions, indices, t));
  const of = new Map<number, Map<number, number>>();
  for (const b of bits) for (const t of b.triangles) of.set(idOf(t), new Map());
  for (let t = 0; t < source.length; t++) { const by = of.get(idOf(t)); by?.set(owner[t]!, (by.get(owner[t]!) ?? 0) + size(t)); }
  return bits.filter(({ from, to, triangles }) => {
    const its = new Map<number, number>();
    for (const t of triangles) its.set(idOf(t), (its.get(idOf(t)) ?? 0) + size(t));
    let goes = 0, stays = 0;
    for (const [id, mm2] of its) {
      const by = of.get(id)!, half = [...by.values()].reduce((a, v) => a + v, 0) / 2;
      // It comes on the one, and off the other where that is cut first.
      if ((to < 0 || (by.get(to) ?? 0) + mm2 > half) && (from < 0 || (to >= 0 && to < from) || by.get(from)! - mm2 <= half)) goes += mm2; else stays += mm2;
    }
    return goes > stays;
  });
}
export interface PlanPartLook { at: Vec3; way: Vec3; radiusMm: number; mm2: number; /** Nowhere wider than a wall that prints well. */ thin: boolean }
/** Something that seems to belong to the part beside it. `to`, `from`: -1 for the body. */
export interface PlanStray { from: number; to: number; loose: boolean; mm2: number; triangle: number; at: Vec3; way: Vec3; radiusMm: number }
export interface PlanLook { parts: (PlanPartLook | null)[]; strays: PlanStray[] }
/** Where each part of the plan is looked at from, and what may be wrong with it. Each as it comes off: without what is cut before it. */
export function planLook(mesh: Mesh, objects: readonly string[], paint: Uint8Array | null, sizes: PlanBitSizes & { thinMm: number }): PlanLook {
  const n = mesh.source.length, beside = near(mesh), masks = masksFor(mesh, objects), owner = ownersOf(masks, n);
  const parts = objects.map((_, i): PlanPartLook | null => {
    const on = new Uint8Array(n);
    for (let t = 0; t < n; t++) if (owner[t] === i) on[t] = 1;
    const look = lookAt(mesh, on);
    if (!look) return null;
    // Further than half a wall from its edge somewhere: wide enough there.
    const half = sizes.thinMm / 2, far = fromEdge(mesh, beside, on, half, true);
    return { ...look, way: clearWay(mesh, treeFor(mesh), on, look.way), thin: far.some((d) => d < Infinity) && !on.some((v, t) => v === 1 && far[t] === Infinity) };
  });
  const strays = movable(mesh, owner, planBits(mesh, beside, masks, paint, sizes)).map(({ from, to, why, mm2, triangles }): PlanStray => {
    const on = new Uint8Array(n);
    for (const t of triangles) on[t] = 1;
    const { at, way, radiusMm } = lookAt(mesh, on)!;
    return { from, to, loose: why === 'loose', mm2, triangle: triangles[0]!, at, way: clearWay(mesh, treeFor(mesh), on, way), radiusMm };
  });
  return { parts, strays };
}
/** The edges of a part of the plan as it comes off, the longest first. */
export function planEdges(mesh: Mesh, object: string): Vec3[][] {
  return edgesOfArea(mesh, near(mesh), maskOf(mesh, object));
}
/** Which parts are cut otherwise than in another plan of the same model: what they have of the skin changed, or where they meet the body. Both lists part by part. */
export function planChanged(mesh: Mesh, was: readonly string[], now: readonly string[]): number[] {
  const n = mesh.source.length, a = ownersOf(masksFor(mesh, was), n), b = ownersOf(masksFor(mesh, now), n), changed = new Set<number>();
  for (let t = 0; t < n; t++) if (a[t] !== b[t]) { changed.add(a[t]!); changed.add(b[t]!); }
  changed.delete(-1);
  return [...changed].sort((p, q) => p - q);
}
/** Of a new part this much inside a locked one is the same part, found again. */
const SAME_SHARE = 0.5;
/**
 * Parts that were locked, put into a plan made anew: each comes in the place of the new part that is mostly inside it, or before the first one it
 * lies on. `order`: the locked ones as their number, the new ones as -1 - their number; `objects`: what each takes then, blank for one that is
 * all inside a locked part.
 */
export function planMerge(mesh: Mesh, locked: readonly string[], fresh: readonly string[]): { order: number[]; objects: string[] } {
  const n = mesh.source.length, beside = near(mesh), order = fresh.map((_, i) => -1 - i);
  let masks = masksFor(mesh, fresh);
  locked.forEach((object, k) => {
    const mine = maskOf(mesh, object), owner = ownersOf(masks, n), all = new Map<number, number>(), inside = new Map<number, number>();
    owner.forEach((o, t) => { if (o >= 0) { all.set(o, (all.get(o) ?? 0) + 1); if (mine[t]) inside.set(o, (inside.get(o) ?? 0) + 1); } });
    const same = [...inside].filter(([o, v]) => order[o]! < 0 && v >= SAME_SHARE * all.get(o)!).sort((a, b) => b[1] - a[1]).map(([o]) => o);
    for (const o of same) masks[o] = null;
    let at = same[0];
    if (at === undefined) {
      at = Math.min(masks.length, ...[...inside.keys()]);
      masks = [...masks.slice(0, at), null, ...masks.slice(at)];
      order.splice(at, 0, k);
    } else order[at] = k;
    masks = giveTo(beside, [...masks.slice(0, at), new Uint8Array(n), ...masks.slice(at + 1)], mine, at);
    masks[at] = mine;
  });
  return { order, objects: order.map((o, i) => (o >= 0 ? locked[o]! : masks[i]?.includes(1) ? packKept(mesh, masks[i]!, fresh[-1 - o]!) : '')) };
}
/** The text of a mask; the one it had, when it is still the same. */
const packKept = (mesh: Mesh, on: Uint8Array, was: string): string => (was && same(on, maskOf(mesh, was)) ? was : packChoice(mesh, on));

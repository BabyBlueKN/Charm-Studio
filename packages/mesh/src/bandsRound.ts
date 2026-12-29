/**
 * What goes round a chosen part and holds it: the band in a figure's hair. The hair lies on both sides of it, so it can never come off while
 * the band stays on the head. Such a patch of one other colour goes along with the part; it can be split from it afterwards.
 * An ear that shows through the hair is no such patch: its colour is that of the face, a larger place beside the hair that stays.
 */
import { triangleArea } from './topology';
import type { TriMesh } from './types';

export interface BandSizes {
  /** At least this share of the edge of the patch borders on what was chosen. */
  edgeShare: number;
  /** At most this share of the size of what was chosen, by skin. */
  areaShare: number;
  /** The same for a patch that borders on the chosen part and a band together. */
  besideShare: number;
  /** A patch smaller than this, mm2, or narrower than this, mm, is only shading beside another: it counts to the one it borders on most. */
  leastMm2: number; leastMm: number;
}

/** What was chosen with the bands that go round it, or null when there is none. `paint`: the colour of each triangle. */
export function withBands({ positions: p, indices: x }: TriMesh, on: Uint8Array, paint: ArrayLike<number>, sizes: BandSizes): Uint8Array | null {
  const n = on.length, places = new Map<string, number>(), name = new Int32Array(p.length / 3);
  for (let i = 0; i < name.length; i++) {
    const key = `${p[3 * i]},${p[3 * i + 1]},${p[3 * i + 2]}`;
    let k = places.get(key);
    if (k === undefined) places.set(key, k = places.size);
    name[i] = k;
  }
  // The triangles beside each other over an edge in the same place, whether the mesh is joined there or not.
  const edges = new Map<number, number[]>(), points = places.size, edgeOf = (t: number, k: number): number => { const a = name[x[3 * t + k]!]!, b = name[x[3 * t + ((k + 1) % 3)]!]!; return Math.min(a, b) * points + Math.max(a, b); };
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const e = edgeOf(t, k); (edges.get(e) ?? edges.set(e, []).get(e)!).push(t); }
  // Patch 0 is what was chosen; every other one is a connected place of one colour.
  const patch = new Int32Array(n).fill(-1), area = [0], tint = [-1], beside: Map<number, number>[] = [new Map()];
  for (let t = 0; t < n; t++) if (on[t]) { patch[t] = 0; area[0]! += triangleArea(p, x, t); }
  for (let from = 0; from < n; from++) {
    if (patch[from]! >= 0) continue;
    const id = area.push(0) - 1, stack = [from];
    beside.push(new Map());
    tint.push(paint[from]!);
    patch[from] = id;
    while (stack.length) {
      const t = stack.pop()!;
      area[id]! += triangleArea(p, x, t);
      for (let k = 0; k < 3; k++) for (const o of edges.get(edgeOf(t, k))!) if (patch[o]! < 0 && paint[o] === paint[from]) { patch[o] = id; stack.push(o); }
    }
  }
  for (const [, [first, ...more]] of edges) for (const o of more) {
    const a = patch[first!]!, b = patch[o]!;
    if (a === b) continue;
    const k = [0, 1, 2].find((q) => edges.get(edgeOf(o, q))!.includes(first!))!, i = 3 * x[3 * o + k]!, j = 3 * x[3 * o + ((k + 1) % 3)]!, long = Math.hypot(p[i]! - p[j]!, p[i + 1]! - p[j + 1]!, p[i + 2]! - p[j + 2]!);
    beside[a]!.set(b, (beside[a]!.get(b) ?? 0) + long);
    beside[b]!.set(a, (beside[b]!.get(a) ?? 0) + long);
  }
  const touching = beside.map((m, id) => [id, [...m.keys()]] as const);
  const round = (id: number): number => [...beside[id]!.values()].reduce((a, b) => a + b, 0), into = area.map((_, i) => i), whole = area[0]!;
  for (const id of area.map((_, i) => i).slice(1).sort((a, b) => area[a]! - area[b]!)) {
    if (area[id]! >= sizes.leastMm2 && 2 * area[id]! >= sizes.leastMm * round(id)) continue;
    const most = [...beside[id]!].reduce<[number, number] | null>((a, b) => (!a || b[1] > a[1] ? b : a), null);
    if (!most) continue;
    const [to] = most;
    into[id] = to;
    area[to]! += area[id]!;
    beside[to]!.delete(id);
    for (const [o, long] of beside[id]!) if (o !== to) {
      beside[o]!.delete(id);
      beside[o]!.set(to, (beside[o]!.get(to) ?? 0) + long);
      beside[to]!.set(o, (beside[to]!.get(o) ?? 0) + long);
    }
    beside[id]!.clear();
  }
  const last = (id: number): number => { while (into[id] !== id) id = into[id]!; return id; };
  const held = area.map((_, i) => i).filter((id) => id && into[id] === id && area[id]! <= sizes.areaShare * whole && (beside[id]!.get(0) ?? 0) >= sizes.edgeShare * round(id) && beside[id]!.size > 0);
  // The largest place of each colour that lies beside the chosen part and is not held by it: the face, for an ear.
  const stays = new Map<number, number>();
  area.forEach((mm2, id) => { if (id && into[id] === id && beside[id]!.has(0) && !held.includes(id)) stays.set(tint[id]!, Math.max(stays.get(tint[id]!) ?? 0, mm2)); });
  const bands = new Set(held.filter((id) => area[id]! >= (stays.get(tint[id]!) ?? 0)));
  // The dark underside of a lock, a colour of its own between the hair, the band and an ear: it has nothing but these to hang on.
  for (let more = bands.size > 0; more;) {
    more = false;
    area.forEach((mm2, id) => {
      if (!id || into[id] !== id || bands.has(id) || mm2 > sizes.besideShare * whole) return;
      const edge = [...beside[id]!].reduce((sum, [o, long]) => sum + (!o || bands.has(o) ? long : 0), 0);
      if (!edge || edge < sizes.edgeShare * round(id) || mm2 < (stays.get(tint[id]!) ?? 0)) return;
      bands.add(id);
      more = true;
    });
  }
  // The shading beside a band goes with it, also where it counts to the chosen part: it lies between the two. Other shading stays where it was.
  const goes = new Set(area.map((_, i) => i).filter((id) => bands.has(last(id)))), between = new Set<number>();
  for (const [first, more] of touching) if (goes.has(first)) for (const o of more) if (o && last(o) === 0) between.add(o);
  const all = Uint8Array.from(on, (yes, t) => (yes || goes.has(patch[t]!) || between.has(patch[t]!) ? 1 : 0));
  // What is then shut in all round, such as a bun with its ribbon on top of the hair, has nothing else to hold on to.
  const asked = Uint8Array.from(all);
  let found = bands.size > 0;
  for (let from = 0; from < n; from++) {
    if (asked[from]) continue;
    const within = [from];
    let skin = 0, bare = 0, touches = false;
    asked[from] = 1;
    for (let i = 0; i < within.length; i++) {
      const t = within[i]!;
      const mm2 = triangleArea(p, x, t);
      skin += mm2;
      if (stays.has(paint[t]!)) bare += mm2;
      for (let k = 0; k < 3; k++) for (const o of edges.get(edgeOf(t, k))!) if (all[o]) touches = true; else if (!asked[o]) { asked[o] = 1; within.push(o); }
    }
    if (!touches || skin > sizes.areaShare * whole) continue;
    // An ear: more than half of it has the colour of a larger place beside the part that stays.
    if (skin >= sizes.leastMm2 && bare > skin / 2 && within.every((t) => !stays.has(paint[t]!) || stays.get(paint[t]!)! > skin)) continue;
    // Small spots are no reason to try, but they go along when something else is.
    if (skin >= sizes.leastMm2) found = true;
    for (const t of within) all[t] = 2;
  }
  return found && all.includes(0) ? all.map((yes) => (yes ? 1 : 0)) : null;
}

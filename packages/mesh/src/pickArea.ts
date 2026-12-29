/**
 * The area of a part to be, put right before anything is cut: the sizes it can have round a click, from groove to groove and from colour to
 * colour, and what a brush added to it or took away. What was painted by hand is kept apart from the area that was found, so that it stays
 * whatever size is chosen afterwards and whatever is clicked to stay behind.
 */
import { listed, marked, pickedOf, type PickedArea, type PickInner, type PickModel } from './pickModel';
import type { Picked } from './pickPart';
import { inRegion, regionsAt, tidyChoice } from './regions';

/** Two sizes with less than this between them, as a share, are one step. */
const STEP = 1.08;
/** An area with more than this share of what it lies on is all of it: nothing would be told apart. */
const ALL_SHARE = 0.9;
/** `of`: the areas from small to large, each a thing of the model by its place (below 0: -1 - it) or a region of its tree. `start`: the one that a click takes first. */
export interface AreaSizes { of: number[]; start: number }

/** Which areas a click can mean. `within`: 1 where the area may lie at all, the skin of one part of a plan; missing: everywhere. */
export function sizesAt({ inner: m }: PickModel, triangle: number, within: Uint8Array | null = null): AreaSizes {
  if (!m || triangle < 0 || triangle >= m.at.length || m.made?.[triangle] || (within && !within[triangle])) return { of: [], start: -1 };
  const { tree } = m, mm2 = new Float64Array(tree.parent.length), own = m.at[triangle]!;
  let all = 0;
  for (let t = 0; t < tree.patch.length; t++) if (!within || within[t]) { mm2[tree.patch[t]!]! += tree.triangleMm2[t]!; all += tree.triangleMm2[t]!; }
  // A region always has a higher number than what it is made of.
  for (let r = 0; r < mm2.length; r++) if (tree.parent[r]! >= 0) mm2[tree.parent[r]!]! += mm2[r]!;
  const { regions, best } = regionsAt(tree, triangle);
  const list = regions.map((r, i) => ({ of: r, mm2: mm2[r]!, first: i === best ? 1 : 0 }));
  m.things.forEach((q, i) => {
    let size = 0, has = false;
    for (const t of q.triangles) { if (t === triangle) has = true; if (!within || within[t]) size += tree.triangleMm2[t]!; }
    if (has || i === own) list.push({ of: -1 - i, mm2: size, first: i === own ? 3 : 2 });
  });
  // Of two that are nearly alike the thing stays: its edge is made to be cut along.
  const kept: typeof list = [];
  for (const a of list.filter((q) => (q.first === 3 || q.mm2 >= m.sizes.leastMm2) && q.mm2 <= ALL_SHARE * all).sort((p, q) => p.mm2 - q.mm2 || p.of - q.of)) {
    const last = kept.at(-1);
    if (!last || a.mm2 >= STEP * last.mm2) kept.push(a);
    else if (a.first > last.first) kept[kept.length - 1] = a;
  }
  const first = kept.findIndex((a) => a.first === 3), stands = kept.findIndex((a) => a.first === 1), thing = kept.findIndex((a) => a.first === 2);
  return { of: kept.map((a) => a.of), start: first >= 0 ? first : stands >= 0 ? stands : thing >= 0 ? thing : kept.length - 1 };
}
/** One of `sizesAt(model, triangle)`, by its number there: its triangles. One whose edge cannot be put right without losing the place that was clicked keeps the edge it has. */
export function areaAt({ inner }: PickModel, of: number, triangle: number, within: Uint8Array | null = null): Uint32Array {
  const m = inner!, raw = of < 0 ? null : inRegion(m.tree, of), tidy = raw && tidyChoice(m.tree, raw), list = raw ? listed(tidy![triangle] ? tidy! : raw) : m.things[-1 - of]!.triangles;
  return within && list.some((t) => !within[t]) ? list.filter((t) => within[t]) : list;
}

/** What one stroke of a brush added and took away. */
export interface Hand { more: Uint32Array; less: Uint32Array }
/**
 * What a stroke changed by hand. `before` and `after`: the area without and with it; `under`: all the skin it went over; `had`: 1 where an
 * earlier stroke painted, which only a stroke over that very place changes.
 */
export function handOf(before: Uint8Array, after: Uint8Array, under: Uint8Array, add: boolean, had: Uint8Array | null = null): Hand {
  const more: number[] = [], less: number[] = [];
  for (let t = 0; t < after.length; t++) {
    // Under the brush all that stayed as it was painted counts, also what was so before; beside it only what the edge took along.
    if (under[t] ? !!after[t] !== add : before[t] === after[t] || had?.[t]) continue;
    (after[t] ? more : less).push(t);
  }
  return { more: Uint32Array.from(more), less: Uint32Array.from(less) };
}

/**
 * What was chosen, with what was painted by hand after it, one stroke after the other, and only `within` the part of a plan it lies on, unless
 * it was painted. `outs`: what was clicked to stay behind. Small holes are closed and crumbs left out, but never against what was painted.
 */
export function withHand({ inner: m }: PickModel, picked: Picked, strokes: readonly Hand[], within: Uint8Array | null = null, outs: readonly number[] = [], light = false): Picked {
  if (!m || (!strokes.length && !within)) return picked;
  const n = m.at.length, on = picked.on.slice(), hand = new Int8Array(n), { neighbours: near, triangleMm2 } = m.tree;
  if (within) for (let t = 0; t < n; t++) if (!within[t]) on[t] = 0;
  for (const { more, less } of strokes) { for (const t of more) hand[t] = 1; for (const t of less) hand[t] = -1; }
  for (let t = 0; t < n; t++) { if (hand[t]) on[t] = hand[t]! > 0 ? 1 : 0; if (m.made?.[t]) on[t] = 0; }
  const held = new Uint8Array(n);
  for (const t of outs) held[t] = 1;
  const seen = new Uint8Array(n), bits: Uint32Array[] = [];
  // First the holes, so that a crumb is not told by a hole beside it.
  for (const kind of [0, 1]) {
    seen.fill(0);
    for (let s = 0; s < n; s++) {
      if (seen[s] || on[s] !== kind) continue;
      const bit = [s];
      let size = 0, stays = false;
      seen[s] = 1;
      for (let i = 0; i < bit.length; i++) {
        const t = bit[i]!;
        size += triangleMm2[t]!;
        if (kind ? hand[t]! > 0 : hand[t]! < 0 || held[t] || m.made?.[t] || (within && !within[t])) stays = true;
        for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0) { if (!kind) stays = true; } else if (!seen[o] && on[o] === kind) { seen[o] = 1; bit.push(o); } }
      }
      if (!stays && size < m.sizes.leastMm2) { for (const t of bit) { on[t] = 1 - kind; seen[t] = 0; } if (kind) for (const t of bit) seen[t] = 1; } else if (kind) bits.push(Uint32Array.from(bit).sort());
    }
  }
  const areas = bits.map((list): PickedArea => named(m, picked, list, pickedOf(m, list, !light))).sort((a, b) => b.areaMm2 - a.areaMm2 || a.triangles[0]! - b.triangles[0]!);
  return { on, areas, missed: picked.missed, reason: areas.length ? (light || areas.every((a) => a.edges.length) ? null : areas.length === 1 && isAll(on) ? 'loose' : 'no-line') : picked.reason ?? 'no-point' };
}
const isAll = (on: Uint8Array): boolean => !on.includes(0);
/** It is still the thing that most of it is, and keeps that name. */
function named(m: PickInner, { areas }: Picked, list: Uint32Array, area: PickedArea): PickedArea {
  const mine = marked(m.at.length, list);
  for (const { triangles, areaMm2, kind, side, name } of areas) {
    if (!name && kind === 'other') continue;
    let both = 0;
    for (const t of triangles) if (mine[t]) both += m.tree.triangleMm2[t]!;
    if (both >= m.sizes.same * Math.max(areaMm2, area.areaMm2)) return { ...area, kind, side, name };
  }
  return area;
}

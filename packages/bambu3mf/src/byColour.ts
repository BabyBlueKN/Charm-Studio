/**
 * Parts of one filament each, on plates that are printed one colour after another: on a plate all parts of a filament are one object, the lowest is printed first and the
 * tallest last, and there are as few plates as the room for the print head and the filaments that can be loaded allow (owner, 2026-12-28).
 *
 * How: the parts of a colour are packed close together, turned about the vertical where that saves room, which gives a list of outlines (wide and shallow to narrow and deep).
 * Colours are put side by side or behind each other with the room the head needs, again as such a list, for every set of colours that can share a plate. The fewest sets
 * that hold all colours are the plates. A colour too large for one plate is cut into several; and a plate that the others have room for is emptied into them, part by part.
 */
import { isPrinted } from './finalJob';
import { boundsOf } from './hold';
import type { HeadRoom } from './purge';
import type { Mesh, PartInput } from './writer';
import type { PartMesh } from './project';

export interface ColourRules {
  /** Between two parts of one colour, mm. Their brims may run into each other there. */
  gapMm: number;
  /** So far a brim stays away from a part of its color that gets none, mm: else it would lie against that one too. */
  clearMm: number;
  /** Parts are turned in steps of so many degrees. */
  stepDeg: number;
  /** How many widths of a colour are tried, and how many outlines of it are kept. */
  widths: number;
  keep: number;
  /** With more colours than this, plates are filled one after another instead of trying every set. */
  exact: number;
}
export interface ColourPart {
  /** What makes one object: its filament, and what was changed by hand for all of an object. */
  object: string;
  filament: number;
  /** From above, with all that is printed with it but its brim: x and y by turns. */
  outline: readonly number[];
  heightMm: number;
  brimMm: number;
}
/** One part: turned by `spin` degrees, the lowest corner of its box, without the brim, at x and y of the area. */
export interface ColourPlace { part: number; spin: number; x: number; y: number }
/** The objects of a plate as they are printed, each with its parts. */
export type ColourPlate = ColourPlace[][];
export interface ColourArea { wideMm: number; deepMm: number; highMm: number }

type Put = (x: number, y: number, out: Map<number, ColourPlace[]>) => void;
/** Something as wide and deep as this, and where its parts are when its corner is at x and y. */
interface Outline { w: number; d: number; put: Put }
interface Colour { object: string; parts: number[]; high: number }

/** The corners of the outer edge of these points. */
export function hullOf(points: readonly number[]): [number, number][] {
  const p: [number, number][] = [];
  for (let i = 0; i < points.length; i += 2) p.push([points[i]!, points[i + 1]!]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly [number, number][]): [number, number][] => {
    const h: [number, number][] = [];
    for (const q of list) {
      while (h.length > 1 && (h.at(-1)![0] - h.at(-2)![0]) * (q[1] - h.at(-2)![1]) - (h.at(-1)![1] - h.at(-2)![1]) * (q[0] - h.at(-2)![0]) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return p.length < 3 ? p : [...half(p), ...half([...p].reverse())];
}
/** How far a brim reaches past the part, seen from above: round a small foot much of it lies below the part itself. `firstMm`: the first layer, which alone has a brim. */
export function brimPast(all: readonly Pick<Mesh, 'positions' | 'indices'>[], brimMm: number, firstMm: number): number {
  if (!(brimMm > 0) || !all.length) return 0;
  const top = boundsOf(all).lo[2]! + firstMm, foot: number[] = [], body: number[] = [];
  for (const { positions: p, indices: t } of all) {
    const xy: number[] = [], low: number[] = [];
    for (let i = 0; i < p.length; i += 3) { xy.push(p[i]!, p[i + 1]!); if (p[i + 2]! <= top) low.push(p[i]!, p[i + 1]!); }
    for (let i = 0; i < t.length; i++) {
      const a = 3 * t[i]!, b = 3 * t[i % 3 === 2 ? i - 2 : i + 1]!, za = p[a + 2]!, zb = p[b + 2]!;
      if (za > top === zb > top) continue;
      const f = (top - za) / (zb - za);
      low.push(p[a]! + f * (p[b]! - p[a]!), p[a + 1]! + f * (p[b + 1]! - p[a + 1]!));
    }
    body.push(...hullOf(xy).flat()); foot.push(...hullOf(low).flat());
  }
  const far = (points: readonly number[], c: number, s: number): number => { let most = -Infinity; for (let i = 0; i < points.length; i += 2) most = Math.max(most, points[i]! * c + points[i + 1]! * s); return most; };
  let past = 0;
  for (let deg = 0; deg < 360; deg += 2) { const [c, s] = turnOf(deg); past = Math.max(past, far(foot, c, s) + brimMm - far(body, c, s)); }
  // Up to the next tenth, for the directions in between.
  return Math.min(brimMm, Math.ceil(past * 10 + 0.1) / 10);
}
const turnOf = (deg: number): [number, number] => (deg === 90 ? [0, 1] : deg === 0 ? [1, 0] : [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)]);
/** Turned about the vertical through 0, 0. */
export function spunPoints(positions: ArrayLike<number>, deg: number): Float64Array {
  const [c, s] = turnOf(deg), out = Float64Array.from(positions);
  if (deg) for (let i = 0; i < out.length; i += 3) { const x = positions[i]!, y = positions[i + 1]!; out[i] = x * c - y * s; out[i + 1] = x * s + y * c; }
  return out;
}

/** Of these outlines those that no other beats in both directions, narrowest first, and at most `keep`. */
function best(list: Outline[], keep: number): Outline[] {
  const out: Outline[] = [];
  for (const o of list.sort((a, b) => a.w - b.w || a.d - b.d)) if (!out.length || o.d < out.at(-1)!.d - 1e-6) out.push(o);
  return out.length <= keep ? out : Array.from({ length: keep }, (_, k) => out[Math.round((k * (out.length - 1)) / (keep - 1))]!);
}

/** How tall these parts are as one object, at the top of its last layer: what the print head has to pass over. */
export type HighOf = (list: readonly number[]) => number;
/** `loads`: whether the filaments of these parts can all be loaded at once. Null with `large`: these parts fit on no plate. */
export function colourPlates(parts: readonly ColourPart[], area: ColourArea, room: HeadRoom, loads: (list: readonly number[]) => boolean, r: ColourRules, highOf: HighOf = (list) => Math.max(...list.map((i) => parts[i]!.heightMm))): { plates: ColourPlate[] } | { plates: null; large: number[] } {
  const { wideMm: W, deepMm: D } = area, E = 1e-6;
  /** Each part turned in steps: how wide and deep it then is. */
  const sizes = parts.map(({ outline }) => {
    const hull = hullOf(outline);
    return Array.from({ length: Math.round(180 / r.stepDeg) }, (_, k) => {
      const spin = k * r.stepDeg, [c, s] = turnOf(spin);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y] of hull) { const u = x * c - y * s, v = x * s + y * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
      return { spin, w: x1 - x0, d: y1 - y0 };
    });
  });
  type Size = (typeof sizes)[number][number];
  const least = (i: number, of: (s: Size) => number): Size => sizes[i]!.reduce((a, b) => (of(b) < of(a) - 1e-3 ? b : a));
  const known = new Map<string, Outline[]>();
  /** The outlines a colour can have, with its brim. Empty: it does not fit on a plate. */
  const outlinesOf = ({ parts: list }: Colour): Outline[] => {
    const key = [...list].sort((a, b) => a - b).join(), had = known.get(key);
    if (had) return had;
    const brim = Math.max(...list.map((i) => parts[i]!.brimMm)), apart = Math.max(r.gapMm, brim && list.some((i) => !parts[i]!.brimMm) ? brim + r.clearMm : brim), wide = W - 2 * brim, deep = D - 2 * brim, found: Outline[] = [];
    const add = (w: number, d: number, at: ColourPlace[]): void => { if (w <= wide + E && d <= deep + E) found.push({ w: w + 2 * brim, d: d + 2 * brim, put: (x, y, out) => void out.set(list[0]!, at.map((a) => ({ ...a, x: a.x + x + brim, y: a.y + y + brim }))) }); };
    if (list.some((i) => parts[i]!.heightMm > area.highMm + E)) { known.set(key, []); return []; }
    if (list.length === 1) for (const s of sizes[list[0]!]!) add(s.w, s.d, [{ part: list[0]!, spin: s.spin, x: 0, y: 0 }]);
    else {
      const ways: ((i: number) => Size)[] = [(i) => least(i, (s) => s.d), (i) => least(i, (s) => s.w), (i) => { const s = least(i, (q) => q.w * q.d); return s.w >= s.d ? s : least(i, (q) => q.w * q.d + (q.w < q.d ? 1e9 : 0)); }];
      for (const way of ways) {
        const items = list.map((i) => ({ i, ...way(i) })), from = Math.max(...items.map((s) => s.w));
        for (const sorted of [[...items].sort((a, b) => b.d - a.d || b.w - a.w || a.i - b.i), [...items].sort((a, b) => b.w - a.w || b.d - a.d || a.i - b.i)]) for (let k = 0; k <= r.widths; k++) {
          const most = from + ((wide - from) * k) / r.widths;
          if (most < from - E) break;
          // Each where it lies furthest to the front, then furthest to the left.
          const put: (ColourPlace & { x1: number; y1: number })[] = [];
          for (const s of sorted) {
            let to: { x: number; y: number } | null = null;
            for (const x of [0, ...put.map((q) => q.x1 + apart)]) {
              if (x + s.w > most + E) continue;
              const y = Math.max(0, ...put.filter((q) => q.x < x + s.w + apart - E && q.x1 + apart > x + E).map((q) => q.y1 + apart));
              if (!to || y < to.y - E || (y < to.y + E && x < to.x)) to = { x, y };
            }
            put.push({ part: s.i, spin: s.spin, x: to!.x, y: to!.y, x1: to!.x + s.w, y1: to!.y + s.d });
          }
          add(Math.max(...put.map((q) => q.x1)), Math.max(...put.map((q) => q.y1)), put.map(({ part, spin, x, y }) => ({ part, spin, x, y })));
        }
      }
    }
    const kept = best(found, r.keep);
    known.set(key, kept);
    return kept;
  };
  const colourOf = (object: string, list: number[]): Colour => ({ object, parts: list, high: highOf(list) });
  const gap = room.aroundMm;
  // The same few colours come again in many of the sets that are tried. What they take beside each other depends on them alone, in their order.
  const numbers = new Map<string, number>(), beside = new Map<string, Outline[]>(), numberOf = (c: Colour): number => { const key = `${c.object}\n${c.parts.join()}`; let n = numbers.get(key); if (n === undefined) numbers.set(key, (n = numbers.size)); return n; };
  /** The least room a colour takes with half of the gap all round it. Together they cannot take less than the sum, however they are put. */
  const roomOf = (c: Colour): number => Math.min(...outlinesOf(c).map((o) => (o.w + gap) * (o.d + gap)));
  /** The outlines of several colours on one plate. Empty: they cannot share one. */
  const together = (list: readonly Colour[]): Outline[] => {
    if (new Set(list.map((c) => c.object)).size < list.length || !loads(list.flatMap((c) => c.parts))) return [];
    // The lowest is printed first, so only what is printed last may reach the lid.
    if (list.filter((c) => c.high > room.underLidMm + E).length > 1) return [];
    if (list.length > 1 && list.reduce((n, c) => n + roomOf(c), 0) > (W + gap) * (D + gap) + 1) return [];
    const n = list.length, ids = list.map(numberOf), of = new Map<number, Outline[]>(), tall = (m: number): number => list.filter((c, k) => m & (1 << k) && c.high > room.underRodMm + E).length;
    for (let m = 1; m < 1 << n; m++) {
      const k = Math.log2(m);
      if (Number.isInteger(k)) { of.set(m, outlinesOf(list[k]!)); continue; }
      const key = ids.filter((_, i) => m & (1 << i)).join(), had = beside.get(key);
      if (had) { of.set(m, had); continue; }
      const found: Outline[] = [], oneTall = tall(m) < 2;
      for (let a = (m - 1) & m; a > 0; a = (a - 1) & m) {
        const b = m ^ a;
        if (a < b) continue;
        // The rod passes over all that stands beside the head: of what lies beside each other only one, the last, may be higher.
        for (const p of of.get(a)!) for (const q of of.get(b)!) {
          if (oneTall && p.w + gap + q.w <= W + E) found.push({ w: p.w + gap + q.w, d: Math.max(p.d, q.d), put: (x, y, out) => { p.put(x, y, out); q.put(x + p.w + gap, y, out); } });
          if (p.d + gap + q.d <= D + E) found.push({ w: Math.max(p.w, q.w), d: p.d + gap + q.d, put: (x, y, out) => { p.put(x, y, out); q.put(x, y + p.d + gap, out); } });
        }
      }
      const kept = best(found, r.keep);
      beside.set(key, kept);
      of.set(m, kept);
    }
    return of.get((1 << n) - 1)!;
  };

  const objects = new Map<string, number[]>();
  parts.forEach((p, i) => objects.set(p.object, [...(objects.get(p.object) ?? []), i]));
  const size = (i: number): number => { const s = least(i, (q) => q.w * q.d); return s.w * s.d; }, large = parts.flatMap((_, i) => (outlinesOf(colourOf('', [i])).length ? [] : [i]));
  if (large.length) return { plates: null, large };
  // A colour that no plate can hold is cut into as few as can be.
  const colours = [...objects].flatMap(([object, list]): Colour[] => {
    if (outlinesOf(colourOf(object, list)).length) return [colourOf(object, list)];
    const cut: number[][] = [];
    for (const i of [...list].sort((a, b) => size(b) - size(a) || a - b)) { const to = cut.find((c) => outlinesOf(colourOf(object, [...c, i])).length); if (to) to.push(i); else cut.push([i]); }
    return cut.map((c) => colourOf(object, c));
  });

  const full = (list: readonly Colour[]): number => list.reduce((n, c) => n + c.parts.reduce((m, i) => m + size(i), 0), 0);
  let sets: Colour[][] = [];
  if (colours.length <= r.exact) {
    const n = colours.length, all = (1 << n) - 1, fits = new Map<number, boolean>(), of = (m: number): Colour[] => colours.filter((_, k) => m & (1 << k)), ok = (m: number): boolean => { let v = fits.get(m); if (v === undefined) fits.set(m, (v = together(of(m)).length > 0)); return v; };
    // The fewest plates for what is left, and of those the ones that fill some plates most, so that what is nearly empty can be emptied.
    const done = new Map<number, { plates: number; full: number; first: number }>([[0, { plates: 0, full: 0, first: 0 }]]);
    for (let m = 1; m <= all; m++) {
      const low = m & -m, rest = m ^ low;
      let to: { plates: number; full: number; first: number } | null = null;
      for (let s = rest; ; s = (s - 1) & rest) {
        const set = s | low, after = done.get(m ^ set)!;
        if ((!to || after.plates + 1 <= to.plates) && ok(set)) { const f = after.full + full(of(set)) ** 2; if (!to || after.plates + 1 < to.plates || f > to.full) to = { plates: after.plates + 1, full: f, first: set }; }
        if (!s) break;
      }
      done.set(m, to!);
    }
    for (let m = all; m; m ^= done.get(m)!.first) sets.push(of(done.get(m)!.first));
  } else for (const c of [...colours].sort((a, b) => full([b]) - full([a]))) { const to = sets.find((s) => together([...s, c]).length); if (to) to.push(c); else sets.push([c]); }

  // Emptied into the others, part by part.
  for (let more = true; more && sets.length > 1;) {
    more = false;
    for (const from of [...sets].sort((a, b) => full(a) - full(b))) {
      let others = sets.filter((s) => s !== from), stays = false;
      for (const { object, i } of from.flatMap((c) => c.parts.map((i) => ({ object: c.object, i }))).sort((a, b) => size(b.i) - size(a.i))) {
        const at = others.map((s) => (s.some((c) => c.object === object) ? s.map((c) => (c.object === object ? colourOf(object, [...c.parts, i]) : c)) : [...s, colourOf(object, [i])])), k = at.findIndex((s) => together(s).length);
        if (k < 0) { stays = true; break; }
        others = others.map((s, j) => (j === k ? at[k]! : s));
      }
      if (!stays) { sets = others; more = true; break; }
    }
  }
  // As they were given: the plate with the first part first.
  const first = (s: readonly Colour[]): number => Math.min(...s.flatMap((c) => c.parts));
  return { plates: sets.sort((a, b) => first(a) - first(b)).map((set) => {
    const out = new Map<number, ColourPlace[]>(), o = together(set).reduce((a, b) => (Math.max(b.w / W, b.d / D) < Math.max(a.w / W, a.d / D) ? b : a));
    o.put((W - o.w) / 2, (D - o.d) / 2, out);
    return [...set].sort((a, b) => a.high - b.high || a.parts[0]! - b.parts[0]!).map((c) => [...out.get(c.parts[0]!)!].sort((a, b) => a.part - b.part));
  }) };
}

/** What differs between the parts of an object and is settled for all of it: the brim (the widest, or by points where not all get one), no gap to it, support where one of them needs it, and no first layer drawn in where one stands on little. */
export const SETTLED: ReadonlySet<string> = new Set(['enable_support', 'brim_type', 'brim_width', 'brim_object_gap', 'elefant_foot_compensation']);
/** A brim that was given to a part, round it or in its holes. */
export const RING = /^(outer|inner)_only$/;
export type Values = Record<string, string | string[]>;
/** What does not keep parts of a colour apart where that would cost a further plate: the finest layers count at each height (`finestOf`), and where the layers start and how support is built is that of the largest part. */
export const JOINED: ReadonlySet<string> = new Set(['layer_height', 'seam_position', 'support_type', 'support_style', 'support_threshold_angle', 'support_top_z_distance', 'support_interface_top_layers']);
/** One part as it goes into an object. */
export interface Joining { name: string; filament: number; mesh: PartMesh; settings: Values; extra: readonly PartInput[] }

/** Marks each triangle so that the slicer puts no support there. */
const noSupport = (mesh: PartMesh): PartMesh => ({ ...mesh, marks: new Map([...(mesh.marks ?? []), ['paint_supports', new Map(Array.from({ length: mesh.indices.length / 3 }, (_, t) => [t, '8']))]]) });

/** The parts of one colour as one object: the first is its mesh, the others are volumes of it. `ofPart`: whether a setting can be given to a single volume. `flat`: a wide part of this material holds without a brim; of others one that nobody gave "none" keeps the ring that goes round the whole object. */
export function joinedColour(list: readonly Joining[], ofPart: (key: string) => boolean, inheritedWidth = 0, inheritedBrim = '', flat = true): { mesh: PartMesh; extra: PartInput[]; settings: Values; partSettings: Values; /** Only these get a brim, this wide: by points, as a ring would go round the others too. */ brims?: Map<Joining, { mm: number; side: 'outside' | 'inside' }> } {
  const keys = [...new Set(list.flatMap((p) => Object.keys(p.settings)))], same = (k: string): boolean => list.every((p) => JSON.stringify(p.settings[k]) === JSON.stringify(list[0]!.settings[k]));
  const big = (p: Joining): number => { const { lo, hi } = boundsOf([p.mesh]); return [0, 1, 2].reduce((n, k) => n * (hi[k]! - lo[k]!), 1); };
  const settings: Values = {}, own = keys.filter((k) => !same(k) && !SETTLED.has(k) && ofPart(k)), of = (p: Joining): Values => Object.fromEntries(own.flatMap((k) => (p.settings[k] === undefined ? [] : [[k, p.settings[k]!]])));
  for (const k of keys) if (same(k)) settings[k] = list[0]!.settings[k]!;
  // What only a whole object can have, and differs, is that of the largest part (`JOINED`).
  const other = keys.filter((k) => !same(k) && !SETTLED.has(k) && !ofPart(k));
  if (other.length) { const most = list.reduce((a, b) => (big(b) > big(a) + 1e-6 ? b : a)); for (const k of other) if (most.settings[k] !== undefined) settings[k] = most.settings[k]!; }
  const ringed = list.filter((p) => RING.test(String(p.settings.brim_type))), wideOf = (p: Joining): number => Number(p.settings.brim_width ?? inheritedWidth);
  // With a ring for some of them only, chosen for a part or for all, or round one and in the holes of another, it goes by points to where each is to have it.
  const kindOf = (p: Joining): string => String(p.settings.brim_type ?? inheritedBrim), rings = list.filter((p) => RING.test(kindOf(p)));
  const whole = !flat && list.some((p) => !RING.test(kindOf(p)) && kindOf(p) !== 'no_brim');
  const brims = !whole && rings.length && (rings.length < list.length || rings.some((p) => kindOf(p) !== kindOf(rings[0]!) || wideOf(p) !== wideOf(rings[0]!))) ? new Map(rings.map((p): [Joining, { mm: number; side: 'outside' | 'inside' }] => [p, { mm: wideOf(p), side: kindOf(p) === 'inner_only' ? 'inside' : 'outside' }])) : undefined;
  if (brims) { Object.assign(settings, { brim_type: 'brim_ears', brim_object_gap: '0' }); delete settings.brim_width; }
  else if (ringed.length) Object.assign(settings, { brim_type: ringed.every((p) => p.settings.brim_type === 'inner_only') ? 'inner_only' : 'outer_only', brim_width: String(Math.max(...ringed.map(wideOf))), brim_object_gap: '0' });
  // Of the others none needs one: then "none", chosen for one of them, is what all of them get.
  else if (list.some((p) => p.settings.brim_type === 'no_brim')) settings.brim_type = 'no_brim';
  else if (!same('brim_width')) settings.brim_width = String(Math.max(...list.map(wideOf)));
  if (list.some((p) => p.settings.elefant_foot_compensation === '0')) settings.elefant_foot_compensation = '0';
  const off = (p: Joining): boolean => p.settings.enable_support === '0', some = list.some(off) && !list.every(off), meshOf = (p: Joining): PartMesh => (some && off(p) ? noSupport(p.mesh) : p.mesh);
  return {
    mesh: meshOf(list[0]!), settings, partSettings: of(list[0]!), ...(brims && { brims }),
    extra: list.flatMap((p, k) => [...(k ? [{ name: p.name, filament: p.filament, settings: of(p), mesh: meshOf(p), own: true as const }] : []), ...(some && off(p) ? p.extra.map((e) => (!isPrinted(e) ? e : { ...e, mesh: noSupport(e.mesh as PartMesh) })) : p.extra)]),
  };
}

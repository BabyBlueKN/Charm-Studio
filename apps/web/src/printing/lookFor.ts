/**
 * "Look at these" (W-65, slice 4): what in a sliced plate may go wrong when it is printed. Runs in the worker that reads the plate, on the lines
 * themselves (packages/bambu3mf/src/layers.ts), with the parts as they lie on the page for their names, their hidden faces and whether they stand.
 * An estimate: nothing here has been compared with prints. Sizes and their reasons: `lookDefaults`. Words: print/looks.ts.
 *
 * What holds a line is asked of a map from above, in squares of half a line: how high the material below reaches there, once for parts and once for
 * support. A stretch with nothing below it is held when a line beside it in the same layer is, or when it is a bridge: nearly straight, and held at
 * both ends. What is left hangs in the air.
 */
import { LINE_KINDS, type LineKind, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import type { Labels } from '@charm-studio/bambu3mf/labels';
import { brimRound } from '@charm-studio/bambu3mf/hold';
import { filledAt, narrowAt } from '@charm-studio/bambu3mf/across';
import { readTines, type DrawnTines, type TineSpot } from '@charm-studio/bambu3mf/fin-read';
import { finDefaults, holdDefaults, lookDefaults, lookDrawnDefaults, propDefaults, standDefaults } from '@charm-studio/defaults';
import { islandsOf } from './islands';
import { Stems } from './stems';
import { firstLayerOf, ownSupportOf } from './lookDrawn';
import { otherLayers } from './lookLayers';
import { growthOf, judge } from '@charm-studio/mesh/stand';

/** `air`: starts in the air. `perch`: begins as a small piece on support alone. `stem`: grows tall on something thin. `rough`: its skin hangs out over the layer below. `sags`: a bridge that is too long. `falls`, `wobbles`: may be knocked over. `bare`: hardly touches the plate. `skin`: support on what shows. `hot`: no time to cool. `ring`: the brim that was asked for is not there. Against how it was drawn (`lookDrawn.ts`): `joined`, `stuck-foot`: parts, or a part and our support, are one in the first layer. `loose`: a brim that does not touch a small foot. `tine`: bridges to the fins of ours that hold it end in the gap. `low-support`, `fused`: our support ends too low, or is one with its part. */
export type FaultKind = 'air' | 'perch' | 'stem' | 'rough' | 'sags' | 'falls' | 'wobbles' | 'bare' | 'skin' | 'hot' | 'ring' | 'joined' | 'stuck-foot' | 'loose' | 'tine' | 'low-support' | 'fused' | 'layers';
export interface Place {
  /** The layer to look at, counted from 0. */
  layer: number;
  /** Its middle, on the plate, and how far it reaches, mm. */
  at: [number, number, number];
  mm: number;
}
export interface Fault {
  kind: FaultKind;
  /** The part it is on, as the page calls it; without an id as the file calls it, where the page has none like it. Null when neither is known. */
  part: { id: string; name: string } | null;
  /** The worst first. */
  places: Place[];
  /** How much of it: mm in the air (`air`, `sags`: the longest), mm2 (`skin`, `rough`, `bare`, `perch`: the smallest; `stem`: what holds the worst), s for a layer (`hot`), how many (`tine`). */
  much: number;
  /** `joined` and those after it: the names of the other parts it is so with. And whether a brim joins them. */
  others?: string[];
  ring?: true;
  /** `falls`, `wobbles`: thin and tall, rather than on a small foot; and a brim would hold it, by our estimate. */
  thin?: boolean;
  /** `tine`: of so many, and too few are left to hold it. */
  of?: number;
  bad?: true;
  /** `stem`: so far the worst of them grows by itself. `air`: the tallest piece, until it joins the rest. Both mm. */
  tall?: number;
  /** `air`, `perch`: whole pieces of it begin like that, and on a small part. */
  piece?: boolean;
  small?: boolean;
  brim?: boolean;
}
/** A part as the page shows it. Its corners are where it lies on the plate, but for `by`. */
export interface LookPart {
  id: string;
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
  /** From there to the plate, whose front left corner is 0, 0. */
  by: [number, number, number];
  /** 1 for each triangle that is a hidden face of a cut. Absent: not known. */
  hidden?: Uint8Array;
  /** It was given a brim this wide, and nothing else holds it. */
  ringMm?: number;
  /** Its layers, as the list of heights of its object; without: even ones. */
  layers?: string;
  /** The tines of the fins it stands on, from the same place as its corners: across it from its middle, `topMm` from the plate. */
  tines?: DrawnTines;
  /** Support of our own that is in the file with it, and its joined foot. */
  own?: { positions: Float32Array; indices: Uint32Array; by: [number, number, number]; /** So many of the last `indices` hold the part, as its joined foot does; the rest only stands by it. */ holds?: number };
}
export interface Looked {
  faults: Fault[];
  /** Something lies on a part that ends a layer below it, as on our own support: Bambu Studio calls that floating. Parts without such support can have it too. */
  sinks: boolean;
}
export type LookSizes = { readonly [K in keyof typeof lookDefaults]: number };

const at = (k: LineKind): number => LINE_KINDS.indexOf(k);
const OUTER = at('outer-wall'), OVERHANG = at('overhang'), FILLING = at('filling'), SUPPORT = at('support'), SUPPORT_TOP = at('support-top'), BRIM = at('brim');
/** Neither a part nor something that holds one. */
const BESIDE: ReadonlySet<number> = new Set([at('tower'), at('piece'), at('other')]);
/** The map has at most so many squares: a large plate printed with a fine nozzle gets larger ones. */
const MOST_CELLS = 6e6;

interface Box { x0: number; y0: number; x1: number; y1: number }
const none = (): Box => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
function grow(b: Box, x: number, y: number): void {
  if (x < b.x0) b.x0 = x;
  if (x > b.x1) b.x1 = x;
  if (y < b.y0) b.y0 = y;
  if (y > b.y1) b.y1 = y;
}
/** How much of two boxes is in both, 0 to 1. */
function same(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), area = (q: Box): number => Math.max(1e-6, q.x1 - q.x0) * Math.max(1e-6, q.y1 - q.y0);
  return w <= 0 || h <= 0 ? 0 : (w * h) / (area(a) + area(b) - w * h);
}

/** Bits of trouble, put together where they are near each other. */
interface Spot { part: number; layer: number; last: number; box: Box; z: number; much: number; /** A whole piece of a layer. */ piece?: true; /** So far it grows by itself, mm. */ tall?: number; /** Joined to the rest, but its edge stands out further than a ledge may. */ out?: true }
function gather(spots: Spot[], next: Spot, nearMm: number, nearLayers: number, sum = (a: number, b: number): number => a + b): void {
  const near = (s: Spot): boolean => s.part === next.part && Math.abs(next.layer - s.last) <= nearLayers && s.box.x0 - nearMm <= next.box.x1 && next.box.x0 - nearMm <= s.box.x1 && s.box.y0 - nearMm <= next.box.y1 && next.box.y0 - nearMm <= s.box.y1;
  let into: Spot | null = null;
  // The newest are last; those far below cannot be near any more.
  for (let i = spots.length - 1; i >= 0; i--) {
    const s = spots[i]!;
    if (!near(s)) continue;
    if (!into) {
      into = s;
      s.much = sum(s.much, next.much);
      s.last = Math.max(s.last, next.layer);
      if (next.out) s.out = true;
      grow(s.box, next.box.x0, next.box.y0);
      grow(s.box, next.box.x1, next.box.y1);
    } else {
      // It joins two.
      into.much = sum(into.much, s.much);
      if (s.out) into.out = true;
      if (s.layer < into.layer) [into.layer, into.z] = [s.layer, s.z];
      grow(into.box, s.box.x0, s.box.y0);
      grow(into.box, s.box.x1, s.box.y1);
      spots.splice(i, 1);
    }
  }
  if (!into) spots.push(next);
}
const placeOf = (s: Spot): Place => ({ layer: s.layer, at: [(s.box.x0 + s.box.x1) / 2, (s.box.y0 + s.box.y1) / 2, s.z], mm: Math.max(1, Math.hypot(s.box.x1 - s.box.x0, s.box.y1 - s.box.y0) / 2) });

/** A stretch of samples of this layer with nothing below. */
interface Hanging { part: number; layer: number; z: number; wide: number; /** The height of the layer that tells. */ until: number; at: { x: number; y: number; arch: ReturnType<typeof narrowAt>; /** Further out than a ledge may. */ far: boolean }[] }
interface Run { from: number; to: number; /** What it is part of: its first and last sample, and whether that is a ring. */ first: number; last: number; ring: boolean; line: number }

/** `labels`: the names of the objects in the file. With them a part is known by its lines, never by its place: that only tells two of the same name apart. */
export function lookFor(p: SlicedPlate, parts: readonly LookPart[] = [], labels?: Labels, S: LookSizes = lookDefaults): Looked {
  const { kind, part, xy, width, height, layers, set } = p, isPart = (k: number): boolean => !BESIDE.has(k) && k !== SUPPORT && k !== SUPPORT_TOP && k !== BRIM;
  const all = none(), boxes = p.parts.map(none);
  for (let i = 0; i < p.count; i++) {
    const k = kind[i]!;
    if (BESIDE.has(k)) continue;
    for (const o of [4 * i, 4 * i + 2]) {
      grow(all, xy[o]!, xy[o + 1]!);
      if (isPart(k)) grow(boxes[part[i]!]!, xy[o]!, xy[o + 1]!);
    }
  }
  if (!(all.x1 > all.x0)) return { faults: [], sinks: false };

  /* ---------------------------------------------------------- which part is which */
  const theirs = parts.map((q) => {
    const b = none();
    for (let i = 0; i < q.positions.length; i += 3) grow(b, q.positions[i]! + q.by[0], q.positions[i + 1]! + q.by[1]);
    return b;
  });
  const named = (k: number): readonly string[] => labels?.get(p.parts[k]!) ?? [], is = (k: number, i: number): boolean => !labels || named(k).includes(parts[i]!.name);
  const who = boxes.map((b, k): number => {
    if (!(b.x1 >= b.x0)) return -1;
    const mine = labels ? parts.flatMap((_, i) => (is(k, i) ? [i] : [])) : [];
    if (mine.length === 1) return mine[0]!;
    let best = -1, most = 0.3;
    theirs.forEach((t, i) => { const s = is(k, i) ? same(b, t) : 0; if (s > most) [best, most] = [i, s]; });
    return best;
  });
  // A small part that is one with wide support of ours fills little of what the file has there: the part that lies in it, and is no other's.
  const taken = new Set(who);
  boxes.forEach((b, k) => {
    if (who[k]! >= 0 || !(b.x1 >= b.x0)) return;
    let most = 0;
    theirs.forEach((t, i) => { const e = set.lineMm, s = same(b, t); if (!taken.has(i) && is(k, i) && s > most && t.x0 >= b.x0 - e && t.x1 <= b.x1 + e && t.y0 >= b.y0 - e && t.y1 <= b.y1 + e) [who[k], most] = [i, s]; });
    taken.add(who[k]!);
  });
  const called = (k: number): Fault['part'] => { const q = parts[who[k]!]; return q ? { id: q.id, name: q.name } : named(k)[0] !== undefined ? { id: '', name: named(k)[0]! } : null; };

  /* ---------------------------------------------------------- the map */
  // Lower than this no support fits under it, and it comes to rest on the plate.
  const nearPlate = set.supportGapMm + (1 + S.slackLayers) * set.layerMm;
  const line = set.lineMm, reach = S.reachLines * line, cell = Math.max(line / 2, Math.sqrt(((all.x1 - all.x0 + 4) * (all.y1 - all.y0 + 4)) / MOST_CELLS)), pad = Math.ceil(Math.max(reach, S.roughOut * line - reach) / cell) + 1;
  const ox = all.x0 - pad * cell, oy = all.y0 - pad * cell, wide = Math.ceil((all.x1 - all.x0) / cell) + 2 * pad + 1, deep = Math.ceil((all.y1 - all.y0) / cell) + 2 * pad + 1;
  const top = new Float32Array(wide * deep).fill(-1e6), soft = new Float32Array(wide * deep).fill(-1e6), under = new Float32Array(wide * deep).fill(-1e6), beside = new Int32Array(wide * deep).fill(-1);
  /** The squares within reach of one. */
  const ring: number[] = [];
  for (let b = -pad; b <= pad; b++) for (let a = -pad; a <= pad; a++) if (Math.hypot(a, b) * cell <= reach) ring.push(b * wide + a);
  /** Those within which a ledge still holds on to what is below, whose own lines are stamped `reach` wide already. */
  const wider: number[] = [];
  for (let b = -pad; b <= pad; b++) for (let a = -pad; a <= pad; a++) if (Math.hypot(a, b) * cell <= S.roughOut * line - reach) wider.push(b * wide + a);
  /** Those right under it: there a part leaves no room for support. */
  const directly = ring.filter((_, i) => { const a = ((ring[i]! + pad * wide + pad) % wide) - pad, b = (ring[i]! - a) / wide; return Math.hypot(a, b) * cell <= 0.6 * line; });
  /** An opening so many squares wide on the map, whose lines are stamped `reach` wide and not half a line, is closed by a layer or two. */
  const narrow = Math.floor((S.roughArchLines * line - 2 * (reach - line / 2)) / cell + 1e-6);
  const cellAt = (x: number, y: number): number => Math.round((y - oy) / cell) * wide + Math.round((x - ox) / cell);
  /** How high support of ours reaches: beside a part it is no other side of an opening, though it is one with the part in the file. Taken for one, 21 mm2 under a chin became 0.2. */
  const oursTop = parts.some((q, i) => q.own && who.includes(i)) ? new Float32Array(wide * deep).fill(-1e6) : null;
  if (oursTop) parts.forEach((q, i) => { if (q.own && who.includes(i)) topsOf(q.own, cell, (x, y, z) => { const c = cellAt(x, y); for (const s of ring) if (oursTop[c + s]! < z) oursTop[c + s] = z; }); });
  /** The part itself is there, from so high on. */
  const partAt = (floor: number) => (i: number, j: number): boolean => { if (i < 0 || j < 0 || i >= wide || j >= deep) return false; const c = j * wide + i; return top[c]! >= floor && !(oursTop && oursTop[c]! >= floor); };

  /* ---------------------------------------------------------- layer by layer */
  const air: Spot[] = [], rough: Spot[] = [], sags: Spot[] = [], cutBelow = hiddenBelow(parts, who, S), marks: Spot[] = [], short = S.fillingGaps * Math.min(S.bridgeMaxMm / S.fillingGaps, (2 * line) / Math.max(0.01, set.filled));
  let sx = new Float32Array(1 << 12), sy = new Float32Array(1 << 12), held = new Uint8Array(1 << 12), lain = new Uint8Array(1 << 12), sunk = 0, sample = new Int32Array(1 << 12), n = 0;
  const add = (x: number, y: number, h: number, s: number, i: number): void => {
    if (n === sx.length) {
      const more = <T extends Float32Array | Uint8Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(2 * a.length); b.set(a); return b; };
      [sx, sy, held, lain, sample] = [more(sx), more(sy), more(held), more(lain), more(sample)];
    }
    sx[n] = x;
    sy[n] = y;
    held[n] = h;
    lain[n] = s;
    sample[n++] = i;
  };
  const stamp = (map: Float32Array | Int32Array, x: number, y: number, v: number, squares = ring): void => { const c = cellAt(x, y); for (let q = 0; q < squares.length; q++) map[c + squares[q]!] = v; };
  /** Goes along a line in steps of a square. The end belongs to the next one. */
  const along = (i: number, each: (x: number, y: number) => void, end = false): void => {
    const x0 = xy[4 * i]!, y0 = xy[4 * i + 1]!, dx = xy[4 * i + 2]! - x0, dy = xy[4 * i + 3]! - y0, m = Math.max(1, Math.ceil(Math.hypot(dx, dy) / cell));
    for (let j = 0; j < m + (end ? 1 : 0); j++) each(x0 + (dx * j) / m, y0 + (dy * j) / m);
  };

  /** Skin that hangs, until it is known whether its opening closes: as the top of a round hole does, where a layer or two reach out from both sides and the next is laid across. */
  const waiting: Hanging[] = [], settle = (z: number): void => {
    while (waiting.length && waiting[0]!.until <= z) {
      const { at, part: of, layer, z: from, wide: w } = waiting.shift()!, free = at.filter(({ x, y, arch }) => { const c = cellAt(x, y); return !arch || !filledAt(partAt(from - S.slackLayers * set.layerMm), c % wide, Math.floor(c / wide), arch); });
      if (free.length * cell < S.roughLines * line) continue;
      const box = none();
      for (const { x, y } of free) grow(box, x, y);
      // A ring that lies over nothing all the way round begins there by itself: that is a piece, and told as one.
      gather(rough, { part: of, layer, last: layer, box, z: from, much: free.length * cell * w, ...(free.filter((q) => q.far).length * cell >= S.roughLines * line && { out: true as const }) }, S.roughNearMm, Math.ceil(S.roughNearMm / set.layerMm / 2));
    }
  };

  layers.forEach((l, k) => {
    let runs: Run[] = [];
    n = 0;
    const close = (first: number): void => {
      const last = n - 1;
      if (last < first) return;
      const closed = last - first > 3 && Math.hypot(sx[last]! - sx[first]!, sy[last]! - sy[first]!) <= 1.5 * line;
      for (let i = first; i <= last; i++) {
        if (held[i]) continue;
        const from = i;
        while (i < last && !held[i + 1]) i++;
        runs.push({ from, to: i, first, last, ring: closed, line: sample[from]! });
      }
    };
    let first = 0;
    for (let i = l.from; i < l.to; i++) {
      const what = kind[i]!, z0 = l.z - height[i]! / 1000;
      if (BESIDE.has(what) || what === BRIM || what === SUPPORT || what === SUPPORT_TOP || what === FILLING) continue;
      const before = i - 1, joined = i > l.from && n > first && sample[n - 1] === before && part[before] === part[i] && Math.abs(xy[4 * before + 2]! - xy[4 * i]!) + Math.abs(xy[4 * before + 3]! - xy[4 * i + 1]!) < 0.02;
      if (!joined) { close(first); first = n; }
      const slack = S.slackLayers * set.layerMm, goes = i + 1 < l.to && kind[i + 1] !== FILLING && part[i + 1] === part[i] && Math.abs(xy[4 * i + 2]! - xy[4 * i + 4]!) + Math.abs(xy[4 * i + 3]! - xy[4 * i + 5]!) < 0.02;
      along(i, (x, y) => {
        const c = cellAt(x, y), solid = z0 <= nearPlate || top[c]! >= z0 - slack, near = z0 > nearPlate && soft[c]! >= z0 - set.supportGapMm - slack - set.layerMm * 0.5, onSupport = !solid && near;
        // Support that Charm Studio makes itself is a part to the slicer. It ends as far below: what lies there sinks onto it and no further.
        const onOurs = !solid && !onSupport && top[c]! >= z0 - set.supportGapMm - slack;
        if (onOurs) sunk += cell;
        add(x, y, solid || onOurs ? 1 : onSupport ? 2 : 0, near && under[c]! < z0 - slack ? 1 : 0, i);
      }, !goes);
    }
    close(first);

    // The skin that hangs out over the layer below: it sags to loops, also where a line beside it or its two ends hold it. Not a straight bridge, nor what is hidden.
    if (l.z >= S.roughFromMm) for (const r of runs) {
      if (kind[r.line] !== OUTER && kind[r.line] !== OVERHANG) continue;
      const long = (r.to - r.from + 1) * cell, ends = r.from > r.first && r.to < r.last, a = ends ? r.from - 1 : r.from, b = ends ? r.to + 1 : r.to, m = (r.from + r.to) >> 1;
      if (long < S.roughLines * line || (ends && long >= S.roughBridge * line && long <= S.roughStraight * Math.hypot(sx[a]! - sx[b]!, sy[a]! - sy[b]!)) || cutBelow(part[r.line]!, sx[m]!, sy[m]!, l.z - l.heightMm)) continue;
      const floor = l.z - l.heightMm - S.slackLayers * set.layerMm, on = partAt(floor);
      const all: Hanging['at'] = [], some = r.from > r.first || r.to < r.last;
      for (let i = r.from; i <= r.to; i++) { const c = cellAt(sx[i]!, sy[i]!), arch = narrowAt(on, c % wide, Math.floor(c / wide), narrow); all.push({ x: sx[i]!, y: sy[i]!, arch, far: some && !wider.some((q) => top[c + q]! >= floor) }); }
      waiting.push({ part: part[r.line]!, layer: k, z: l.z, wide: width[r.line]! / 1000, until: l.z + (S.roughArchLayers - S.slackLayers) * set.layerMm, at: all });
    }

    // Support under it: what it lies on.
    for (let i = 0; i < n; i++) if (lain[i]) {
      const from = i;
      while (i + 1 < n && lain[i + 1] && part[sample[i + 1]!] === part[sample[from]!] && sample[i + 1]! - sample[i]! <= 1) i++;
      const b = none();
      for (let j = from; j <= i; j++) grow(b, sx[j]!, sy[j]!);
      marks.push({ part: part[sample[from]!]!, layer: k, last: k, box: b, z: l.z, much: (i - from + 1) * cell * (width[sample[from]!]! / 1000 || line) });
    }

    if (runs.length) {
      for (let i = 0; i < n; i++) if (held[i]) stamp(beside, sx[i]!, sy[i]!, k);
      // Held by a line beside it, or as a bridge; which may hold the next one.
      // Each turn goes one line further out, and only so many: a wide shelf does not hold itself.
      for (let turn = 0, less = true; less && turn < S.ledgeLines; turn++) {
        less = false;
        const left: Run[] = [];
        for (const r of runs) {
          for (let i = r.from; i <= r.to; i++) {
            if (beside[cellAt(sx[i]!, sy[i]!)] === k) { held[i] = 3; continue; }
            const from = i;
            while (i < r.to && beside[cellAt(sx[i + 1]!, sy[i + 1]!)] !== k) i++;
            left.push({ ...r, from, to: i, line: sample[from]! });
          }
        }
        const now: Run[] = [], good: [number, number][] = [];
        for (const r of left) {
          // In a ring what goes over its end goes on at its start.
          const wrap = (i: number): number => (i < r.first ? r.last - 1 : i > r.last ? r.first + 1 : i), a = r.ring ? wrap(r.from - 1) : r.from - 1, b = r.ring ? wrap(r.to + 1) : r.to + 1;
          const ends = a >= r.first && b <= r.last && held[a]! > 0 && held[b]! > 0;
          const long = (r.to - r.from + 2) * cell, straight = ends ? Math.hypot(sx[a]! - sx[b]!, sy[a]! - sy[b]!) : 0;
          if (ends && (long <= short || long <= S.straight * straight + 2 * line)) {
            good.push([r.from, r.to]);
            if (straight > S.bridgeMaxMm) { const box = none(); for (let i = r.from; i <= r.to; i++) grow(box, sx[i]!, sy[i]!); gather(sags, { part: part[r.line]!, layer: k, last: k, box, z: l.z, much: straight }, S.nearMm, S.nearLayers, Math.max); }
          } else now.push(r);
        }
        for (const [from, to] of good) for (let i = from; i <= to; i++) held[i] = 3;
        // What has just been held holds what lies beside it.
        for (const r of runs) for (let i = r.from; i <= r.to; i++) if (held[i] === 3) { stamp(beside, sx[i]!, sy[i]!, k); held[i] = 4; less = true; }
        runs = now;
      }
      for (const r of runs) {
        const box = none();
        for (let i = r.from; i <= r.to; i++) grow(box, sx[i]!, sy[i]!);
        gather(air, { part: part[r.line]!, layer: k, last: k, box, z: l.z, much: (r.to - r.from + 1) * cell }, S.nearMm, S.nearLayers);
      }
    }
    for (let i = l.from; i < l.to; i++) {
      const what = kind[i]!;
      if (BESIDE.has(what)) continue;
      if (what === SUPPORT || what === SUPPORT_TOP) along(i, (x, y) => stamp(soft, x, y, l.z), true);
      else along(i, (x, y) => { stamp(top, x, y, l.z); stamp(under, x, y, l.z, directly); }, true);
    }
    settle(l.z);
  });
  settle(Infinity);

  /* ---------------------------------------------------------- what it comes to */
  // Its own size where the page has it: in the file it may be one with support of ours, which is wider.
  const sizes = new Map<number, number>(), little = (k: number): boolean => {
    let size = sizes.get(k);
    if (size === undefined) {
      const own = parts[who[k]!]?.positions, b = own ? none() : boxes[k]!;
      if (own) for (let i = 0; i < own.length; i += 3) { b.x0 = Math.min(b.x0, own[i]!); b.x1 = Math.max(b.x1, own[i]!); b.y0 = Math.min(b.y0, own[i + 1]!); b.y1 = Math.max(b.y1, own[i + 1]!); }
      sizes.set(k, size = Math.max(b.x1 - b.x0, b.y1 - b.y0));
    }
    return size <= S.smallMm;
  };
  const out: Fault[] = [], put = (kindOf: FaultKind, spots: readonly Spot[], much: (s: readonly Spot[]) => number, piece = false): void => {
    const by = new Map<string, Spot[]>();
    // Two pieces of one part of the page are one to the reader.
    for (const s of spots) { const name = who[s.part]! >= 0 ? `page ${who[s.part]}` : `file ${s.part}`; by.set(name, [...(by.get(name) ?? []), s]); }
    for (const list of by.values()) {
      list.sort((a, b) => b.much - a.much);
      out.push({ kind: kindOf, part: called(list[0]!.part), places: list.slice(0, 50).map(placeOf), much: much(list), ...(piece && { piece }), ...(piece && list.some((s) => little(s.part)) && { small: true }), ...(list.some((s) => s.tall) && { tall: Math.max(...list.map((s) => s.tall ?? 0)) }) });
    }
  };
  let stems: Stems | null = null;
  const islands = islandsOf(p, isPart, (k) => k === SUPPORT || k === SUPPORT_TOP, (k) => k === BRIM, all, S, S.slackLayers * set.layerMm, MOST_CELLS, (size, mm2) => (stems = new Stems(size, mm2, S))), perch: Spot[] = [];
  const weak = (stems as Stems | null)?.done() ?? [];
  const hangs = air.filter((s) => s.much >= S.airLines * line);
  for (const { part: k, layer, to, z, box, mm2, carried } of islands) {
    // On a larger part a speck that is part of it again after a few layers is a blemish at most.
    if (!little(k) && to - z + set.layerMm <= (z - set.layerMm <= nearPlate ? S.lowMm : S.aloneMm) + 1e-3) continue;
    if (carried >= 0.5) { if (mm2 < S.perchMm2) perch.push({ part: k, layer, last: layer, z, box, much: mm2 }); continue; }
    // A place that its lines have shown already is that piece, and not another one.
    const shown = hangs.filter((s) => s.part === k && Math.abs(s.layer - layer) <= S.nearLayers && s.box.x0 <= box.x1 && box.x0 <= s.box.x1 && s.box.y0 <= box.y1 && box.y0 <= s.box.y1);
    const tall = to - z + set.layerMm;
    for (const s of shown) { s.piece = true; s.tall = Math.max(s.tall ?? 0, tall); }
    if (!shown.length) hangs.push({ part: k, layer, last: layer, z, box, much: mm2 / line, piece: true, tall });
  }
  // Whole pieces and lines that hang from a part are two things to the reader, also on one part.
  for (const piece of [true, false]) put('air', hangs.filter((s) => !!s.piece === piece), (l) => l.reduce((sum, s) => sum + s.much, 0), piece);
  put('stem', weak.map((w): Spot => ({ part: w.part, layer: w.layer, last: w.layer, z: w.z, box: w.box, much: w.slim, tall: w.tall })), (l) => l[0]!.much, true);
  // What is told already as in the air is not told again, where that is most of it.
  const told = (r: Spot): number => hangs.reduce((n, s) => (s.part === r.part && s.last >= r.layer - 1 && s.layer <= r.last + 1 && s.box.x0 <= r.box.x1 && r.box.x0 <= s.box.x1 && s.box.y0 <= r.box.y1 && r.box.y0 <= s.box.y1 ? n + s.much * line : n), 0);
  const hung = rough.filter((s) => (s.out || s.much >= S.roughMm2) && told(s) < s.much / 2), inAll = new Map<number, number>(), ofPage = (k: number): number => (who[k]! >= 0 ? who[k]! : -1 - k);
  for (const s of hung) inAll.set(ofPage(s.part), (inAll.get(ofPage(s.part)) ?? 0) + s.much);
  put('rough', hung.filter((s) => inAll.get(ofPage(s.part))! >= S.roughLeastMm2), (l) => l.reduce((sum, s) => sum + s.much, 0));
  put('perch', perch, (l) => l.at(-1)!.much, true);
  put('sags', sags, (l) => l[0]!.much);
  put('skin', onSkin(marks, p, parts, who, cutBelow, S), (l) => l.reduce((sum, s) => sum + s.much, 0));
  out.push(...tipsOf(p, called, isPart, S));
  // On fins it stands by them, as long as their tines were really printed: what it would do by itself is not asked then.
  const fins = new Set<number>();
  parts.forEach((q, i) => {
    if (!q.tines?.list.length || !who.includes(i)) return;
    const { list, layerMm, wideMm, holds } = q.tines, spots: TineSpot[] = [];
    let loose = 0;
    for (const t of list) {
      const to = ([x, y]: readonly [number, number]): [number, number] => [x + q.by[0], y + q.by[1]], read = readTines(p, [{ ...t, from: to(t.from), at: to(t.at), wideMm }], layerMm, finDefaults.read);
      if (read.weak.length || read.missing) loose++;
      if (read.weak[0]) spots.push(read.weak[0]);
    }
    const enough = loose < S.tineBad * list.length;
    if (holds && enough) fins.add(i);
    if (loose) out.push({ kind: 'tine', part: { id: q.id, name: q.name }, much: loose, of: list.length, ...(!enough && { bad: true as const }), places: spots.sort((a, b) => a.mm2 - b.mm2).slice(0, 50).map(({ x, y, z }) => ({ layer: Math.max(0, layers.findIndex((l) => Math.abs(l.z - z) < 1e-3)), at: [x, y, z], mm: 2 })) });
  });
  out.push(...standsOf(p, parts, who, boxes, isPart, called, marks, S, fins));
  if (parts.some((q) => q.layers)) out.push(...layersOf(p, parts, who, boxes, isPart, called));
  out.push(...firstLayerOf(p, parts, who, called, lookDrawnDefaults), ...ownSupportOf(p, parts, lookDrawnDefaults));
  return { faults: out.filter((f) => f.kind !== 'skin' || f.much >= S.skinMm2), sinks: sunk >= S.airLines * line };
}

/** Its surface from above, in steps of at most a square: each point with its height over the plate. */
function topsOf({ positions: p, indices: t, by }: NonNullable<LookPart['own']>, cell: number, each: (x: number, y: number, z: number) => void): void {
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!], ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!;
    // What looks down has its own top above it.
    if (ux * vy - uy * vx <= 0) continue;
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy)) / cell));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) each(p[a]! + (ux * i + vx * j) / n + by[0], p[a + 1]! + (uy * i + vy * j) / n + by[1], p[a + 2]! + ((p[b + 2]! - p[a + 2]!) * i + (p[c + 2]! - p[a + 2]!) * j) / n + by[2]);
  }
}

/** Whether a hidden face that looks down lies here, at the underside of a layer. */
function hiddenBelow(parts: readonly LookPart[], who: readonly number[], S: LookSizes): (part: number, x: number, y: number, z: number) => boolean {
  const CELL = 0.5, cuts = new Map<number, Map<number, number[]>>();
  const key = (x: number, y: number): number => Math.round(y / CELL) * 65536 + Math.round(x / CELL);
  return (part, px, py, pz) => {
    const i = who[part]!, q = parts[i];
    if (!q?.hidden) return false;
    let cut = cuts.get(i);
    if (!cut) {
      cuts.set(i, (cut = new Map()));
      // The hidden faces that look down, as heights in squares.
      const { positions: v, indices: x, by } = q;
      let low = Infinity;
      for (let j = 2; j < v.length; j += 3) low = Math.min(low, v[j]!);
      for (let t = 0; t < q.hidden.length; t++) {
        if (!q.hidden[t]) continue;
        const [a, b, c] = [0, 1, 2].map((j) => { const o = 3 * x[3 * t + j]!; return [v[o]! + by[0], v[o + 1]! + by[1], v[o + 2]! - low] as const; }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) >= 0) continue;
        const e = Math.max(1, Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])) / (0.7 * CELL)));
        for (let g = 0; g <= e; g++) for (let h = 0; h <= e - g; h++) {
          const u = g / e, w = h / e, at = key(a[0] + u * (b[0] - a[0]) + w * (c[0] - a[0]), a[1] + u * (b[1] - a[1]) + w * (c[1] - a[1])), z = a[2] + u * (b[2] - a[2]) + w * (c[2] - a[2]), had = cut.get(at);
          if (!had) cut.set(at, [z]);
          else if (!had.some((o) => Math.abs(o - z) < S.skinNearMm / 2)) had.push(z);
        }
      }
    }
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (cut.get(key(px + a * CELL, py + b * CELL))?.some((o) => Math.abs(o - pz) <= S.skinNearMm)) return true;
    return false;
  };
}

/** Of what lies on support, what shows: only for parts whose hidden faces are known. */
function onSkin(marks: readonly Spot[], p: SlicedPlate, parts: readonly LookPart[], who: readonly number[], hidden: ReturnType<typeof hiddenBelow>, S: LookSizes): Spot[] {
  const spots: Spot[] = [];
  for (const m of marks) {
    if (!parts[who[m.part]!]?.hidden) continue;
    const layer = p.layers[m.layer]!;
    // The layer before shows the support itself.
    if (!hidden(m.part, (m.box.x0 + m.box.x1) / 2, (m.box.y0 + m.box.y1) / 2, layer.z - layer.heightMm)) gather(spots, { ...m, layer: Math.max(0, m.layer - 1), box: { ...m.box } }, S.nearMm, 2 * S.nearLayers);
  }
  return spots.filter((s) => s.much >= S.skinPlaceMm2);
}

/** Layers so small that they are still soft when the next one comes, although the printer goes as slowly as it may. */
function tipsOf(p: SlicedPlate, called: (k: number) => Fault['part'], isPart: (k: number) => boolean, S: LookSizes): Fault[] {
  const out: Fault[] = [];
  let run: { from: number; to: number; high: number; seconds: number } | null = null;
  const end = (): void => {
    if (run && run.high >= S.hotMm) {
      const l = p.layers[run.to]!, spots: Spot[] = [], by = new Map<number, Spot[]>();
      for (let i = l.from; i < l.to; i++) {
        if (!isPart(p.kind[i]!)) continue;
        const box = none();
        for (const o of [4 * i, 4 * i + 2]) grow(box, p.xy[o]!, p.xy[o + 1]!);
        gather(spots, { part: p.part[i]!, layer: run.to, last: run.to, box, z: l.z, much: 1 }, S.nearMm / 2, 0);
      }
      for (const s of spots) by.set(s.part, [...(by.get(s.part) ?? []), s]);
      for (const [k, list] of by) out.push({ kind: 'hot', part: called(k), much: run.seconds, places: list.map(placeOf) });
    }
    run = null;
  };
  p.layers.forEach((l, k) => {
    let some = false;
    for (let i = l.from; i < l.to && !some; i++) some = isPart(p.kind[i]!);
    if (!some) return;
    const need = Math.max(0, ...l.order.map((f) => p.set.coolSeconds[f] ?? 0)), low = run && l.z < p.layers[run.to]!.z;
    if (low) end();
    // Not the first layers: the plate is warm, and holds them.
    if (l.z > 2 && l.seconds < S.hotShare * need) run = run ? { ...run, to: k, high: run.high + l.heightMm, seconds: Math.min(run.seconds, l.seconds) } : { from: k, to: k, high: l.heightMm, seconds: l.seconds };
    else end();
  });
  end();
  return out;
}

/** Parts that were printed in other layers than they were given. */
function layersOf(p: SlicedPlate, parts: readonly LookPart[], who: readonly number[], boxes: readonly Box[], isPart: (k: number) => boolean, called: (k: number) => Fault['part']): Fault[] {
  const tops = p.parts.map((): number[] => []);
  p.layers.forEach((l, n) => { for (let i = l.from; i < l.to; i++) if (isPart(p.kind[i]!)) { const t = tops[p.part[i]!]!; if (t.at(-1) !== n) t.push(n); } });
  return tops.flatMap((t, k) => { const q = parts[who[k]!], b = boxes[k]!, f = q && otherLayers(p, t, q, called(k), [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]); return f ? [f] : []; });
}

/** A part with what of ours holds it, as one shape: what lies in both counts once (`growthOf`). */
function withFoot({ positions, indices, by, own }: LookPart): Pick<LookPart, 'positions' | 'indices'> {
  if (!own?.holds) return { positions, indices };
  const n = positions.length, off = own.by.map((v, k) => v - by[k]!), all = new Float32Array(n + own.positions.length);
  all.set(positions);
  for (let i = 0; i < own.positions.length; i++) all[n + i] = own.positions[i]! + off[i % 3]!;
  return { positions: all, indices: Uint32Array.from([...indices, ...Array.from(own.indices.subarray(own.indices.length - own.holds), (i) => n / 3 + i)]) };
}
/** Parts that may come off the plate or be pushed aside: by their shape, with the brim and the support that the slicer has added. */
function standsOf(p: SlicedPlate, parts: readonly LookPart[], who: readonly number[], boxes: readonly Box[], isPart: (k: number) => boolean, called: (k: number) => Fault['part'], marks: readonly Spot[], S: LookSizes, fins: ReadonlySet<number>): Fault[] {
  const out: Fault[] = [], n = p.parts.length, foot = new Float64Array(n), brim = new Float64Array(n), widest = new Float64Array(n), high = new Float64Array(n), last = new Int32Array(n), propped = new Float64Array(n).fill(Infinity), low = boxes.map(none), feet = new Int32Array(n).fill(-1);
  const inside = (b: Box, x: number, y: number): boolean => x >= b.x0 - 3 && x <= b.x1 + 3 && y >= b.y0 - 3 && y <= b.y1 + 3, mine = Array.from({ length: n }, (_, k) => k).filter((k) => boxes[k]!.x1 >= boxes[k]!.x0);
  // How low the support begins to carry it.
  const lies = new Float64Array(n);
  for (const m of marks) if ((lies[m.part]! += m.much) >= S.carriedMm2) propped[m.part] = Math.min(propped[m.part]!, m.z);
  const area = new Float64Array(n), ring: [number, number, number, number, number][] = [];
  p.layers.forEach((l, k) => {
    area.fill(0);
    const plate = l.z - l.heightMm < 0.02;
    for (let i = l.from; i < l.to; i++) {
      const what = p.kind[i]!, x = p.xy[4 * i]!, y = p.xy[4 * i + 1]!, mm2 = (Math.hypot(p.xy[4 * i + 2]! - x, p.xy[4 * i + 3]! - y) * p.width[i]!) / 1000;
      if (isPart(what)) {
        const q = p.part[i]!;
        area[q]! += mm2;
        high[q] = Math.max(high[q]!, l.z);
        last[q] = k;
        if (plate) { foot[q]! += mm2; feet[q] = k; grow(low[q]!, x, y); }
      } else if (what === BRIM && plate) ring.push([x, y, p.xy[4 * i + 2]!, p.xy[4 * i + 3]!, p.width[i]! / 1000]);
      if (what === BRIM) for (const q of mine) if (inside(boxes[q]!, x, y)) brim[q]! += mm2;
    }
    for (const q of mine) widest[q] = Math.max(widest[q]!, area[q]!);
  });
  // All of it, finished.
  const whole = (k: number): Place => { const b = boxes[k]!; return { layer: last[k]!, at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, high[k]! / 2], mm: Math.hypot(b.x1 - b.x0, b.y1 - b.y0, high[k]!) / 2 }; };
  const done = new Set<number>();
  for (const k of mine) {
    const i = who[k]!, q = parts[i];
    if (q && done.has(i)) continue;
    done.add(i);
    const middle = (b: Box): [number, number] => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], onPlate = low[k]!.x1 >= low[k]!.x0;
    const touches: Place = { layer: Math.max(0, feet[k]!), at: [...middle(onPlate ? low[k]! : boxes[k]!), 0], mm: Math.max(1, Math.hypot(low[k]!.x1 - low[k]!.x0, low[k]!.y1 - low[k]!.y0) / 2 || 1) };
    if (q?.ringMm && onPlate) {
      const share = brimRound(q, q.by, q.ringMm, ring, holdDefaults);
      if (share < holdDefaults.ringShare) out.push({ kind: 'ring', part: called(k), much: share, places: [touches] });
    }
    if (q && onPlate && high[k]! > 1 && !fins.has(i)) {
      const f = p.filament[p.layers[last[k]!]!.from]!, type = p.filaments[f]?.type ?? '', stiff = /PETG|PCTG/i.test(type) ? standDefaults.filaments.PETG : standDefaults.filaments.PLA, sizes = { ...standDefaults.sizes, ...stiff, crumbMm: S.crumbMm };
      const growth = growthOf(withFoot(q), sizes), has = brim[k]! > 0 ? propDefaults.sizes.brimCountsMm : 0, now = judge(growth, sizes, [], has);
      // Support that carries it from below holds it as well, from there on: how much is not known, so it is left alone.
      if (now.verdict !== 'stands' && propped[k]! > Math.max(S.carriedMm, (now.atMm ?? 0) + 0.5)) {
        const from = Math.max(now.atMm ?? 0, 0), thin = now.why === 'bend', z = thin ? from : 0;
        let layer = last[k]!;
        if (thin) { layer = p.layers.findIndex((l) => l.z >= from); if (layer < 0) layer = last[k]!; }
        out.push({ kind: now.verdict === 'falls' ? 'falls' : 'wobbles', part: called(k), much: has ? judge(growth, sizes).foot.areaMm2 : now.foot.areaMm2, thin, brim: !has && judge(growth, sizes, [], propDefaults.sizes.brimCountsMm).verdict === 'stands', places: [thin ? { layer, at: [...middle(boxes[k]!), z], mm: 5 } : whole(k)] });
        continue;
      }
    }
    if (onPlate && high[k]! >= S.bareHighMm && foot[k]! + brim[k]! < Math.min(S.bareMm2, S.bareShare * widest[k]!) && propped[k]! > S.carriedMm) out.push({ kind: 'bare', part: called(k), much: foot[k]!, places: [touches], brim: !brim[k] });
  }
  return out;
}

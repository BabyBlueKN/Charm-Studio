/**
 * The colours of the parts of a split made clean (owner, 2026-12-27: "they tend to leave some color streaks around the part that remains", and
 * "if they're one solid color parts then the whole parts will be the same colors"). It comes after all cuts and changes only what each triangle
 * is shown as: the parts themselves, and what is cut from them later, stay as they are, so it can be switched on and off for a finished split.
 *
 * 1. Beside a cut, what shows the colour of the part that lay there, or a mix of that with the part's own, takes the part's own colour
 *    nearby. It has to lie along the cut or be a small speck near it: a button in that colour, or an eyebrow that a cut only meets, stays.
 * 2. Where two colours of a part meet, a thin rim that is a mix of the two goes to the one or the other.
 * 3. A part on which nothing else is left but one colour with its light and shade gets that one colour everywhere. On a part that has a second colour as
 *    well, a gem in the hair, the light and shade of a strong main colour takes that colour too: else every dark fold is printed in another filament.
 *
 * Every colour given is one the part has already. What nothing of this explains stays as it was painted.
 */
import type { Local } from './cut';
import { paletteOf } from './palette';
import { groovesOf } from './plates';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import { likeOf, madeLike, type Vec3 } from './types';

export interface CleanColourSizes {
  /** Remains are looked for up to this far from a cut, along the skin, mm, and no further than `reachShare` of the size of the part (the root of its skin): what reaches on is a detail, also on flat skin. Small ones are up to `speckMm2` large or `stripMm` wide: they begin within `besideMm` of it, or are no more than `looseMm2` or `looseMm`. */
  reachMm: number; reachShare: number; speckMm2: number; stripMm: number; besideMm: number; looseMm2: number; looseMm: number;
  /** A speck lies on something thin, a lash, when the straight way from its far end to a cut is at most this share of the way along the skin. */
  folded: number;
  /** A place to be cleaned by hand is looked for within `wantedMm` of where it was, and is no more than `wantedTimes` as large as it was. */
  wantedMm: number; wantedTimes: number;
  /** A mix that is this much of the colour of another part is named as its colour. */
  mostly: number;
  /** Larger ones are paint when they begin beside the cut, have at least the share `along` of their border there and `open` of it on the skin, and the skin turns by no more than `creaseDeg` where they end. On skin that turns by less than `flatDeg` the share `along` is not asked for. */
  along: number; open: number; creaseDeg: number; flatDeg: number;
  /** Those show the colour of the other part to within `pure`, or are a mix to within `mix` (of 441) and no wider than `mixMm`. */
  pure: number; mix: number; mixMm: number;
  /** They stay when the part has their colour on at least the share `owns` of its skin away from the cuts, or when they are the colour round them, only lighter or darker (the tint the same to within `tone`, of Lab). */
  owns: number; tone: number;
  /** What is lighter than both by more than this (of 255) is a shine, no mix. */
  shine: number;
  /** Up to this far from a cut, mm, a faint tint of the other part goes too when it makes the skin differ by `tint` from the calm colour there. */
  tintMm: number; tint: number;
  /** The colours of the other parts are read up to so far from the cut, mm; one with less than this share there does not count. */
  readMm: number; readShare: number;
  /** A colour is a mix of two when it lies this near to the way between them (of 441), or within `offShare` of how far they are apart, from `dark` to `bright` times as bright. */
  off: number; offShare: number; dark: number; bright: number;
  /** A colour that differs by less than this from the one around it is no remain. */
  differs: number;
  /**
   * What keeps real details. A mix goes only when it hangs on the cut, or on a remain that does, with this share of its border; an area that stands free of it
   * goes only when it shows the plain colour of the other part and begins beside the cut or is a speck, or when it is too small to print. A blurred edge has at least `bothSides` of its border on each of the two
   * colours. A tint that differs by more than `tintMost` is a colour. A shine from `shineMm2` on stays.
   */
  hangs: number; bothSides: number; tintMost: number; shineMm2: number;
  /** A larger area takes the colour round it only when the part has at least so many times as much of that: else nothing says whose it is. */
  hostTimes: number;
  /** A tone lighter than another part's colour is still its paint beside the cut, when it lies at least this far on the way from white to that colour. */
  pale: number;
  /** A rim between two colours of the part is no wider than this, mm. */
  rimMm: number;
  /** Colours of the part apart from the main one: patches of at least `leastMm2` and `leastMm` wide, or `dots` of them from `dotMm2` and `dotMm` on: a pattern. */
  leastMm2: number; leastMm: number; dots: number; dotMm2: number; dotMm: number;
  /** Light and shade of a colour: the same tint to within `shade` (of Lab), no further than `shadeLight` lighter or darker, and in creases no wider than `shadeMm` that cover less than `shadeShare` of the part. */
  shade: number; shadeLight: number; shadeMm: number; shadeShare: number;
  /** Wider ones are shade only when the colour changes at their border by less than this share of the whole difference. */
  step: number;
  /**
   * Light and shade of a main colour at least this strong (Lab a and b) is told by its hue, within `hueDeg`, where it has any (`hued`): a shadow painted on yellow is brown.
   * Not on skin, white and other weaker colours: there blush and a brow are meant. Skin comes to 24 (pale) to 49 (tan, brown), yellow hair to 57 to 68, red to 75 to 88.
   */
  strong: number; hued: number; hueDeg: number;
  /** And only with so much of the main colour, mm2: lips have a darker line between them that is meant. */
  aroundMm2: number;
  /** A thinner line counts as a colour of the part from so much on, mm2, when it stands clear of the cuts and is further from the main colour in lightness than any shade (`shadeLight`): an eyebrow 0.4 mm wide. */
  lineMm2: number;
  /** On a strong colour a thin line of that size is a drawn one, and stays, with less than `share` of it `leastMm` or more deep in a groove (`groovesOf`): painted shadows had 0.16 to 0.99 of it there. */
  drawn: { grooveMm: number; aroundMm: number; leastMm: number; share: number };
  /** Colours of a part nearer than this are one from the start (of Lab, lightness counts half). */
  same: number;
  /** The colour lent to a triangle is the calm one of its own kind in cells of this size, mm. */
  calmMm: number;
}
export interface CleanedPart {
  /** For each triangle what it is shown as, as `source` has it; null: as it was. */
  shown: Int32Array | null;
  /** The colours that are left on its skin, the largest first. */
  colours: { rgb: Vec3; share: number }[];
  /** It is of one colour, everywhere the same. */
  one: boolean;
  /** What shows its main colour best: every triangle gets it when the person wants the part in one colour. */
  main: number;
  recolouredMm2: number;
  /** Patches in the colour of another part that are things of their own, not paint: left there by the cut. They keep their colour, so that they are seen. */
  raised: LeftPlace[];
}
/** A place that keeps the colour of another part. `at`: a point in the middle of it on the skin; `way`: where the skin looks there. */
export interface LeftPlace { rgb: Vec3; areaMm2: number; at: Vec3; way: Vec3 }
/** Such a place the person wants cleaned. It is known by where it lies, its colour and its size, so it is found again on whatever part has it after the model was cut anew. */
export interface WantedPlace { at: Vec3; rgb: Vec3; areaMm2: number }

const far = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.sqrt((a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2);
/** How far along the way from `a` to `b` a colour lies when it is a mix of the two, else -1. */
export function mixOf(is: Vec3, a: Vec3, b: Vec3, { off, offShare, dark, bright }: Pick<CleanColourSizes, 'off' | 'offShare' | 'dark' | 'bright'>): number {
  const most = Math.max(off, offShare * far(a, b));
  let best = -1, least = most;
  for (let i = 0; i <= 20; i++) {
    const m = [0, 1, 2].map((k) => a[k]! + (i / 20) * (b[k]! - a[k]!)) as Vec3, mm = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] || 1;
    const light = Math.max(dark, Math.min(bright, (is[0] * m[0] + is[1] * m[1] + is[2] * m[2]) / mm)), d = far(is, [light * m[0], light * m[1], light * m[2]]) + 20 * Math.abs(1 - light);
    if (d < least) [best, least] = [i / 20, d];
  }
  return best;
}

/** How far a colour lies from the straight way between two others. */
function besideWay(is: ArrayLike<number>, a: ArrayLike<number>, b: ArrayLike<number>): number {
  const w = [0, 1, 2].map((k) => b[k]! - a[k]!), long = w[0]! ** 2 + w[1]! ** 2 + w[2]! ** 2 || 1, t = Math.max(0, Math.min(1, [0, 1, 2].reduce((q, k) => q + (is[k]! - a[k]!) * w[k]!, 0) / long));
  return far(is, [0, 1, 2].map((k) => a[k]! + t * w[k]!));
}

interface Skin {
  mesh: Local;
  /** The triangles of the skin, and for each triangle which of those it is, or -1. */
  of: Int32Array; at: Int32Array;
  /** Three each, as places in `of`: -1 at a cut, -2 where there is nothing. */
  near: Int32Array;
  area: Float32Array; middle: Float32Array; side: Float32Array; rgb: Uint8Array;
  /** How far from the nearest cut along the skin, and the triangle there. */
  off: Float32Array; seam: Int32Array;
  label: Uint8Array; colours: Vec3[]; lab: Float32Array;
}

function skinOf(mesh: Local, rgb: Uint8Array, sizes: CleanColourSizes): Skin {
  const { positions: p, indices: x, source } = mesh, n = source.length, at = new Int32Array(n).fill(-1);
  let count = 0;
  for (let t = 0; t < n; t++) if (source[t] !== -1) at[t] = count++;
  const of = new Int32Array(count), beside = neighboursOf(x, p.length / 3), near = new Int32Array(3 * count), area = new Float32Array(count), middle = new Float32Array(3 * count), side = new Float32Array(3 * count), own = new Uint8Array(3 * count), corners = new Uint32Array(3 * count);
  for (let t = 0; t < n; t++) {
    const i = at[t]!;
    if (i < 0) continue;
    const s = Math.max(source[t]!, likeOf(source[t]!));
    of[i] = t;
    area[i] = triangleArea(p, x, t);
    for (let k = 0; k < 3; k++) {
      const o = beside[3 * t + k]!, a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
      near[3 * i + k] = o < 0 ? -2 : at[o]!;
      side[3 * i + k] = Math.sqrt((p[a]! - p[b]!) ** 2 + (p[a + 1]! - p[b + 1]!) ** 2 + (p[a + 2]! - p[b + 2]!) ** 2);
      middle[3 * i + k] = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
      own[3 * i + k] = rgb[3 * s + k]!;
      corners[3 * i + k] = x[3 * t + k]!;
    }
  }
  // Outward from the cuts, from triangle to triangle.
  const off = new Float32Array(count).fill(Infinity), seam = new Int32Array(count).fill(-1);
  let todo: number[] = [];
  for (let i = 0; i < count; i++) if (near[3 * i] === -1 || near[3 * i + 1] === -1 || near[3 * i + 2] === -1) { off[i] = 0; seam[i] = i; todo.push(i); }
  while (todo.length) {
    const next: number[] = [];
    for (const i of todo) for (let k = 0; k < 3; k++) {
      const o = near[3 * i + k]!;
      if (o < 0) continue;
      const d = off[i]! + Math.sqrt((middle[3 * i]! - middle[3 * o]!) ** 2 + (middle[3 * i + 1]! - middle[3 * o + 1]!) ** 2 + (middle[3 * i + 2]! - middle[3 * o + 2]!) ** 2);
      if (d < off[o]! - 1e-6 && d <= sizes.reachMm) { off[o] = d; seam[o] = seam[i]!; next.push(o); }
    }
    todo = next;
  }
  const { of: label, colours } = paletteOf({ positions: p, indices: corners }, own, 16, sizes.same);
  return { mesh, of, at, near, area, middle, side, rgb: own, off, seam, label, colours: colours.map((c) => c.rgb), lab: labOf(Uint8Array.from(colours.flatMap((c) => c.rgb))) };
}

/** One number for a cell of space, and how many there are of them. */
const keyOf = (a: number, b: number, c: number): number => ((a + 2048) * 4096 + b + 2048) * 4096 + c + 2048, EACH = 2 ** 36;

/** A colour that another part has beside a cut. `much`: it has it on much of its skin, so there it is no remain itself. */
interface Beside { rgb: Vec3; much: boolean }
/** What lies beside the cuts of all parts, by place: how much of each colour each part has there. */
function besideCuts(skins: readonly Skin[], { readMm, readShare, owns }: CleanColourSizes): (part: number, i: number) => Beside[] {
  const cells = new Map<number, Map<number, Float64Array>>(), cell = (m: Float32Array, i: number): number[] => [0, 1, 2].map((k) => Math.floor(m[3 * i + k]! / readMm)), known = new Map<number, Beside[]>();
  const much = skins.map(({ label, area, colours }) => { const sum = new Float64Array(colours.length); let all = 0; for (let i = 0; i < area.length; i++) { sum[label[i]!]! += area[i]!; all += area[i]!; } return [...sum].map((v) => v >= owns * all); });
  skins.forEach(({ off, seam, middle, area, label, colours }, part) => {
    for (let i = 0; i < off.length; i++) if (off[i]! <= readMm) {
      const key = keyOf(...(cell(middle, seam[i]!) as [number, number, number]));
      let by = cells.get(key);
      if (!by) cells.set(key, (by = new Map()));
      let sum = by.get(part);
      if (!sum) by.set(part, (sum = new Float64Array(colours.length)));
      sum[label[i]!]! += area[i]!;
    }
  });
  return (part, i) => {
    const [a, b, c] = cell(skins[part]!.middle, i) as [number, number, number], key = part * EACH + keyOf(a, b, c), had = known.get(key);
    if (had) return had;
    const all = new Map<number, Float64Array>();
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (let w = -1; w <= 1; w++) for (const [o, sum] of cells.get(keyOf(a + u, b + v, c + w)) ?? []) {
      if (o === part) continue;
      const to = all.get(o) ?? new Float64Array(sum.length);
      sum.forEach((q, k) => { to[k]! += q; });
      all.set(o, to);
    }
    const list = [...all].flatMap(([o, sum]) => { const whole = sum.reduce((x, y) => x + y, 0); return [...sum].flatMap((q, k) => (q >= readShare * whole ? [{ rgb: skins[o]!.colours[k]!, much: much[o]![k]! }] : [])); });
    known.set(key, list);
    return list;
  };
}

/** A patch of one colour. */
interface Patch { label: number; list: number[]; area: number; border: number; /** Its border on the cuts. */ cut: number; /** Within `besideMm` of them. */ along: number; /** On other patches, by their colour. */ round: Map<number, number>; near: number; furthest: number; first: number; rgb: Vec3 }
function patchesOf(s: Skin, label: ArrayLike<number>, besideMm: number): Patch[] {
  const seen = new Uint8Array(s.area.length), out: Patch[] = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue;
    const is = label[i]!, p: Patch = { label: is, list: [i], area: 0, border: 0, cut: 0, along: 0, round: new Map(), near: Infinity, furthest: 0, first: i, rgb: [0, 0, 0] };
    seen[i] = 1;
    for (let q = 0; q < p.list.length; q++) {
      const t = p.list[q]!, a = s.area[t]!;
      p.area += a;
      for (let k = 0; k < 3; k++) p.rgb[k]! += a * s.rgb[3 * t + k]!;
      if (s.off[t]! < p.near) { p.near = s.off[t]!; p.first = t; }
      p.furthest = Math.max(p.furthest, s.off[t]!);
      for (let k = 0; k < 3; k++) {
        const o = s.near[3 * t + k]!, long = s.side[3 * t + k]!;
        if (o >= 0 && label[o] === is) { if (!seen[o]) { seen[o] = 1; p.list.push(o); } continue; }
        p.border += long;
        if (s.off[t]! <= besideMm) p.along += long;
        if (o === -1) p.cut += long;
        else if (o >= 0) p.round.set(label[o]!, (p.round.get(label[o]!) ?? 0) + long);
      }
    }
    if (p.area) for (let k = 0; k < 3; k++) p.rgb[k]! /= p.area;
    out.push(p);
  }
  return out;
}
const wide = (p: Patch): number => (p.border ? (2 * p.area) / p.border : Infinity);
/** Wide enough to be printed. `wide` is the width of a stripe, but only half of that of a spot. */
const prints = (p: Patch, leastMm: number): boolean => wide(p) >= leastMm || (wide(p) >= 0.5 * leastMm && p.area <= 10 * wide(p) ** 2);
const mostOf = (m: ReadonlyMap<number, number>): number => { let best = -1, most = 0; for (const [k, v] of m) if (v > most) [best, most] = [k, v]; return best; };

/** The way the skin looks at each triangle, evened out within its own colour: what it is like a little away from a border, on either side. */
function evenWays(s: Skin, now: ArrayLike<number>): Float32Array {
  const { positions: p, indices: x } = s.mesh, n = s.area.length;
  let way = new Float32Array(3 * n), next = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const t = 3 * s.of[i]!, a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!;
    way[3 * i] = uy * wz - uz * wy; way[3 * i + 1] = uz * wx - ux * wz; way[3 * i + 2] = ux * wy - uy * wx;
  }
  for (let round = 0; round < 4; round++) {
    next.set(way);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const o = s.near[3 * i + k]!; if (o >= 0 && now[o] === now[i]) { next[3 * i]! += way[3 * o]!; next[3 * i + 1]! += way[3 * o + 1]!; next[3 * i + 2]! += way[3 * o + 2]!; } }
    [way, next] = [next, way];
  }
  return way;
}

/** For tests and for looking into a figure: hears what was found of each larger patch. */
export interface PatchFacts { rgb: Vec3; host: Vec3; area: number; wide: number; near: number; furthest: number; crease: number; along: number; open: number; pure: boolean; mix: boolean; gone: boolean }

function* cleaned(s: Skin, part: number, rgb: Uint8Array, beside: (part: number, i: number) => Beside[], mixed: Uint8Array | null, sizes: CleanColourSizes, elsewhere: readonly Vec3[], wanted: readonly WantedPlace[], hear?: (f: PatchFacts) => void): Generator<void, CleanedPart> {
  const n = s.area.length, D = sizes, { colours, lab } = s, now = Uint8Array.from(s.label), all = s.area.reduce((a, b) => a + b, 0), raised: (LeftPlace & { patch: Patch; owned: boolean })[] = [], own = new Set<number>(), reach = Math.min(D.reachMm, D.reachShare * Math.sqrt(all));
  const shares = new Float64Array(colours.length);
  for (let i = 0; i < n; i++) shares[now[i]!]! += s.area[i]!;
  const main = shares.indexOf(Math.max(...shares)), apart = (a: number, b: number): number => Math.hypot(lab[3 * a + 1]! - lab[3 * b + 1]!, lab[3 * a + 2]! - lab[3 * b + 2]!);
  /** What lies round a patch: the colour it shares most of its border with, or the main one when it is all by itself. */
  const host = (p: Patch): number => { const h = mostOf(p.round); return h < 0 ? main : h; };
  // Colours the part has on much of its skin away from the cuts are its own, and so is a lighter or darker tone of the one round it.
  const away = new Float64Array(colours.length), chroma = (k: number): number => Math.hypot(lab[3 * k + 1]!, lab[3 * k + 2]!);
  for (const p of patchesOf(s, now, D.besideMm)) if (p.furthest > reach) away[p.label]! += p.area / all;
  const itsOwn = (p: Patch, h: number): boolean => away[p.label]! >= D.owns || (apart(p.label, h) <= D.tone && Math.min(chroma(p.label), chroma(h)) >= D.tone);
  /** The colours of the parts that lay beside a patch, as far as they are others than the one round it. None when both are there too: then nothing says whose it is. */
  const others = (p: Patch, h: number): Vec3[] => {
    const own = colours[h]!, there = beside(part, s.seam[p.first]!), least = 2 * D.differs;
    return there.some((o) => o.much && far(o.rgb, own) < least) && there.some((o) => far(o.rgb, colours[p.label]!) < least) && far(own, colours[p.label]!) >= least ? [] : there.map((o) => o.rgb).filter((o) => far(o, own) >= least);
  };
  /** How sharply the skin turns where a patch ends, degrees: paint ends on smooth skin, a thing of its own in a fold. */
  const crease = (p: Patch, way: Float32Array): number => {
    let sum = 0, long = 0;
    for (const i of p.list) for (let k = 0; k < 3; k++) {
      const o = s.near[3 * i + k]!;
      if (o < 0 || now[o] === p.label) continue;
      const a = 3 * i, b = 3 * o, l = Math.hypot(way[a]!, way[a + 1]!, way[a + 2]!) * Math.hypot(way[b]!, way[b + 1]!, way[b + 2]!) || 1, side = s.side[a + k]!;
      sum += side * Math.acos(Math.max(-1, Math.min(1, (way[a]! * way[b]! + way[a + 1]! * way[b + 1]! + way[a + 2]! * way[b + 2]!) / l)));
      long += side;
    }
    return long ? (180 / Math.PI) * (sum / long) : 90;
  };
  /** How much the colour jumps where a patch ends: hardly where one colour runs into the other. `to`: only against these colours. */
  const stepOf = (p: Patch, to?: (k: number) => boolean): number => {
    let step = 0, long = 0;
    for (const i of p.list) for (let k = 0; k < 3; k++) { const o = s.near[3 * i + k]!; if (o >= 0 && now[o] !== p.label && (!to || to(now[o]!))) { const side = s.side[3 * i + k]!; long += side; step += side * far([s.rgb[3 * i]!, s.rgb[3 * i + 1]!, s.rgb[3 * i + 2]!], [s.rgb[3 * o]!, s.rgb[3 * o + 1]!, s.rgb[3 * o + 2]!]); } }
    return long ? step / long : to ? Infinity : 0;
  };
  /** The skin that goes as a remain of another part, and hangs on the cut. */
  const gone = new Uint8Array(n);
  /** The share of a patch's border that lies on a cut, or on a remain that goes and hangs on one. */
  const hanging = (p: Patch): number => {
    let on = p.cut;
    for (const i of p.list) for (let k = 0; k < 3; k++) { const o = s.near[3 * i + k]!; if (o >= 0 && now[o] !== p.label && gone[o]) on += s.side[3 * i + k]!; }
    return p.border ? on / p.border : 0;
  };
  /** A pale tone of another part's colour right beside the cut: skin in bright light, where white has no tint of it. */
  const pale = (p: Patch, o: Vec3): boolean => {
    const w = o.map((v) => v - 255), long = w[0]! ** 2 + w[1]! ** 2 + w[2]! ** 2;
    return p.near <= D.besideMm && long >= (2 * D.differs) ** 2 && besideWay(p.rgb, [255, 255, 255], o) <= D.pure && p.rgb.reduce((q, v, k) => q + (v - 255) * w[k]!, 0) >= D.pale * long;
  };
  /** The plain colour of another part, in light or shade. */
  const plainly = (p: Patch, h: number, from: readonly Vec3[]): boolean => from.some((o) => far(p.rgb, o) <= D.pure || pale(p, o) || (far(p.rgb, colours[h]!) >= 2 * D.differs && mixOf(p.rgb, colours[h]!, o, { ...D, off: D.pure, offShare: 0 }) >= 0.9));
  let cuts: number[] | null = null;
  /** A speck in the plain colour of what was cut off right there, on something as thin as a lash: far from the cut along the skin, which goes round it, but with the cut close behind. */
  const onLash = (p: Patch, from: readonly Vec3[]): boolean => {
    if (p.area > D.speckMm2 || p.near > D.besideMm || p.furthest > 2 * reach || !from.some((o) => far(p.rgb, o) <= D.pure)) return false;
    if (!cuts) { cuts = []; for (let i = 0; i < n; i++) if (s.off[i] === 0) cuts.push(i); }
    const least = (D.folded * p.furthest) ** 2;
    return p.list.every((i) => cuts!.some((c) => (s.middle[3 * i]! - s.middle[3 * c]!) ** 2 + (s.middle[3 * i + 1]! - s.middle[3 * c + 1]!) ** 2 + (s.middle[3 * i + 2]! - s.middle[3 * c + 2]!) ** 2 <= least));
  };
  /** Where nothing says whose an area is, it stays so, also once the colours round it are gone. */
  const held = new Uint8Array(n);
  const unsure = (p: Patch): boolean => p.list.reduce((q, i) => q + (held[i] ? s.area[i]! : 0), 0) > 0.5 * p.area;
  const asLeft = (p: Patch, owned: boolean): (typeof raised)[number] => ({ rgb: p.rgb, areaMm2: p.area, ...middleOf(s, p.list), patch: p, owned });
  const keep = (p: Patch): void => { own.add(p.label); raised.push(asLeft(p, true)); };
  /** What lies behind the blurred rim of a patch, and that rim: a mark that goes takes its own rim along, and never its colour. */
  const behind = (patches: readonly Patch[], which: Int32Array) => {
    const by = new Map<Patch, Set<Patch>>(patches.map((p) => [p, new Set()]));
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const o = s.near[3 * i + k]!; if (o > i && which[o] !== which[i]) { const a = patches[which[i]!]!, b = patches[which[o]!]!; by.get(a)!.add(b); by.get(b)!.add(a); } }
    return (p: Patch, sure = false): { h: number; rim: Patch[] } => beyondOf(p, (q) => by.get(q)!, sure);
  };
  const beyondOf = (p: Patch, next: (q: Patch) => Set<Patch>, sure = false): { h: number; rim: Patch[] } => {
    const plain = host(p);
    // Only a mark that is plainly of another part has a rim of its own; a tone in an iris has none.
    if (!sure && (p.near > reach || !beside(part, s.seam[p.first]!).some((o) => far(o.rgb, p.rgb) <= D.pure))) return { h: plain, rim: [] };
    const thin = (q: Patch): boolean => q.label !== p.label && q.area < 0.5 * all && wide(q) <= D.rimMm, first = next(p);
    if (![...first].some((q) => q.label === plain && thin(q))) return { h: plain, rim: [] };
    // Outwards through what is thin, to the colour most of it ends at.
    const seen = new Set<Patch>([p, ...first]), ends = new Map<number, number>(), list = [...first].filter(thin);
    if (list.length > 200) return { h: plain, rim: [] };
    for (let q = 0; q < list.length && list.length < 200; q++) for (const o of next(list[q]!)) { if (seen.has(o)) continue; seen.add(o); if (thin(o) && mixOf(o.rgb, p.rgb, list[q]!.rgb, D) < 0.5) list.push(o); }
    for (const q of seen) if (q.label !== p.label && !thin(q)) ends.set(q.label, (ends.get(q.label) ?? 0) + q.area);
    const h = mostOf(ends);
    if (h < 0) return { h: plain, rim: [] };
    const rim = list.filter((q) => far(q.rgb, colours[h]!) > D.differs && besideWay(q.rgb, p.rgb, colours[h]!) <= D.mix);
    return rim.some((q) => q.label === plain) ? { h, rim } : { h: plain, rim: [] };
  };
  const light = (c: Vec3): number => (c[0] + c[1] + c[2]) / 3;
  // More than once: what lies behind a rim, or between two remains, is only seen once those are gone.
  for (let round = 0; round < 4; round++) {
    yield;
    let way: Float32Array | null = null, changed = false;
    raised.length = 0;
    own.clear();
    const to: [Patch, number[]][] = [];
    const much = new Float64Array(colours.length);
    for (let i = 0; i < n; i++) much[now[i]!]! += s.area[i]!;
    const patches = patchesOf(s, now, D.besideMm), which = new Int32Array(n);
    patches.forEach((p, q) => { for (const i of p.list) which[i] = q; });
    const beyond = behind(patches, which);
    // From the cut outwards, so that what hangs on a remain is looked at after it.
    for (const p of [...patches].sort((a, b) => a.near - b.near)) {
      if (p.area >= 0.5 * all) continue;
      const w = wide(p), apartOf = p.area >= D.leastMm2 && p.near > D.besideMm, { h, rim } = beyond(p), small = p.area <= D.speckMm2 || w <= D.stripMm, from = p.near <= reach && h !== p.label ? others(p, h).filter((o) => light(p.rgb) <= Math.max(light(o), light(colours[h]!)) + D.shine || pale(p, o)) : [], around = colours[h]!;
      if (from.length) {
        // An area that stands free of the cut is a detail. Only paint in the plain colour of the other part goes, beside the cut or as a speck, and what is too small to be printed.
        const plain = plainly(p, h, from), free = (prints(p, D.leastMm) || apartOf) && hanging(p) < D.hangs && (plain ? p.near > D.besideMm && p.area >= D.looseMm2 : p.area >= D.shineMm2);
        const along = p.along / p.border, open = 1 - p.cut / p.border;
        let goes: boolean, turn = 0;
        if (small) goes = (p.furthest <= reach || onLash(p, from)) && from.some((o) => far(p.rgb, o) <= 2 * D.off || pale(p, o) || mixOf(p.rgb, around, o, D) > 0.1) && (p.area <= D.looseMm2 || w <= D.looseMm || (p.near <= D.besideMm && (p.area <= D.speckMm2 || along >= D.along)));
        else {
          const pure = from.some((o) => far(p.rgb, o) <= D.pure), mix = w <= D.mixMm && from.some((o) => besideWay(p.rgb, around, o) <= D.mix);
          goes = false;
          if (p.near <= D.besideMm && (pure || mix) && !itsOwn(p, h)) {
            turn = crease(p, (way ??= evenWays(s, now)));
            goes = open >= D.open && p.furthest <= reach && ((along >= D.along && turn <= D.creaseDeg) || (pure && turn <= D.flatDeg));
            if (goes && much[h]! < D.hostTimes * p.area) {
              goes = false;
              // When a darker tone of its own colour lies round it, that goes first, and then it is looked at again.
              if (besideWay(around, [0, 0, 0], p.rgb) > D.pure) for (const i of p.list) held[i] = 1;
            }
            if (!goes && pure) keep(p);
          }
          hear?.({ rgb: p.rgb, host: around, area: p.area, wide: w, near: p.near, furthest: p.furthest, crease: turn, along, open, pure, mix, gone: goes });
        }
        // Whose it is cannot be told: it stays, and is named.
        if (goes && (free || unsure(p))) { goes = false; if (plain) keep(p); }
        if (goes) for (const q of [p, ...rim]) if (hanging(q) >= D.hangs || q !== p) for (const i of q.list) gone[i] = 1;
        if (goes) { to.push([p, [h]], ...rim.map((q): [Patch, number[]] => [q, [h]])); continue; }
      }
      // Nor is an area that can be printed blurred by a cut that is far from it: it is a shade of its own.
      if (w > D.rimMm || (p.near > reach && p.area >= D.leastMm2)) continue;
      // A band in the middle of a soft run of colours is no blurred edge: moved to one side it would make a hard, ragged line of it.
      const soft = w >= D.leastMm;
      const meets = [...p.round].filter(([, v]) => v >= (w >= D.leastMm || apartOf ? D.bothSides : 0.12) * p.border).map(([k]) => k);
      const two = meets.flatMap((a, i) => meets.slice(i + 1).map((b) => [a, b])).find(([a, b]) => far(colours[a!]!, colours[b!]!) >= 2 * D.differs && mixOf(p.rgb, colours[a!]!, colours[b!]!, D) >= 0 && (!soft || stepOf(p) > D.step * Math.min(far(p.rgb, colours[a!]!), far(p.rgb, colours[b!]!))));
      if (two) to.push([p, two as number[]]);
    }
    for (const [p, list] of to) for (const i of p.list) {
      const is = [s.rgb[3 * i]!, s.rgb[3 * i + 1]!, s.rgb[3 * i + 2]!];
      now[i] = list.reduce((a, b) => (far(is, colours[b]!) < far(is, colours[a]!) ? b : a));
      changed = true;
    }
    if (!changed) break;
  }
  // What the person wants gone goes, whatever it is: the place that lies there in that colour, with its blurred rim and the specks beside it. Never the part itself, nor much more than was meant.
  for (const { at, rgb: is, areaMm2 } of wanted) {
    const patches = patchesOf(s, now, D.besideMm), here = (p: Patch): number => p.list.reduce((d, i) => Math.min(d, Math.hypot(s.middle[3 * i]! - at[0], s.middle[3 * i + 1]! - at[1], s.middle[3 * i + 2]! - at[2])), Infinity);
    const found = patches.filter((p) => p.label !== main && p.area < 0.5 * all && p.area <= D.wantedTimes * areaMm2 && far(p.rgb, is) <= D.off).map((p) => ({ p, d: here(p) })).filter(({ d }) => d <= D.wantedMm).sort((a, b) => a.d - b.d)[0]?.p;
    if (!found) continue;
    const which = new Int32Array(n);
    patches.forEach((p, q) => { for (const i of p.list) which[i] = q; });
    const { h, rim } = behind(patches, which)(found, true), goes = new Set<number>();
    // Specks of it right beside it go along: nobody can point at those one by one.
    const edge = found.list.filter((i) => [0, 1, 2].some((k) => { const o = s.near[3 * i + k]!; return o < 0 || now[o] !== found.label; }));
    const by = (q: Patch): boolean => q.list.some((i) => edge.some((o) => Math.hypot(s.middle[3 * i]! - s.middle[3 * o]!, s.middle[3 * i + 1]! - s.middle[3 * o + 1]!, s.middle[3 * i + 2]! - s.middle[3 * o + 2]!) <= D.wantedMm));
    const specks = patches.filter((q) => q !== found && q.label !== h && q.area <= D.speckMm2 && far(q.rgb, colours[h]!) > D.differs && (far(q.rgb, found.rgb) <= 2 * D.off || mixOf(q.rgb, colours[h]!, found.rgb, D) > 0.1) && by(q));
    for (const q of [found, ...rim, ...specks]) for (const i of q.list) { now[i] = h; goes.add(i); }
    for (let k = raised.length - 1; k >= 0; k--) if (goes.has(raised[k]!.patch.first)) raised.splice(k, 1);
    own.clear();
    for (const r of raised) if (r.owned) own.add(r.patch.label);
  }
  const hue = (k: number): number => Math.atan2(lab[3 * k + 2]!, lab[3 * k + 1]!), strong = chroma(main) >= D.strong && shares[main]! >= D.aroundMm2;
  /** The main colour, only darker or lighter: what is pale has no hue that could be told. */
  const toneOf = (k: number): boolean => { const turn = Math.abs(hue(k) - hue(main)); return strong && chroma(k) >= D.hued && Math.min(turn, 2 * Math.PI - turn) <= (Math.PI / 180) * D.hueDeg; };
  /** Light and shade of a colour go over into each other; another colour starts with a step. */
  const shaded = (p: Patch): boolean => {
    if (apart(p.label, main) > D.shade || Math.abs(lab[3 * p.label]! - lab[3 * main]!) > D.shadeLight) return false;
    return (wide(p) <= D.shadeMm && p.area < D.shadeShare * all) || stepOf(p) <= D.step * far(p.rgb, colours[main]!);
  };
  // What is left apart from the main colour.
  const left = patchesOf(s, now, D.besideMm), kept = new Set<number>([main, ...own]), dots = new Map<number, number>();
  for (const p of left) {
    if (p.label === main) continue;
    const w = wide(p);
    if (shaded(p)) continue;
    if (p.area >= D.leastMm2 && w >= D.leastMm) kept.add(p.label);
    // An eyebrow: without it the whole face would be of one colour, and its blush would go too.
    else if (p.area >= D.lineMm2 && w >= D.dotMm && p.near > D.besideMm && !toneOf(p.label) && Math.abs(lab[3 * p.label]! - lab[3 * main]!) > D.shadeLight) kept.add(p.label);
    else if (p.area >= D.dotMm2 && w >= D.dotMm) dots.set(p.label, (dots.get(p.label) ?? 0) + 1);
  }
  for (const [k, many] of dots) if (many >= D.dots) kept.add(k);
  let deep: Float32Array | null = null;
  /** A thin line on smooth skin, such as a smile: light paints its shadows into folds. */
  const drawn = (p: Patch): boolean => {
    if (p.area < D.lineMm2 || wide(p) < D.dotMm || wide(p) > D.shadeMm || lab[3 * p.label]! >= lab[3 * main]!) return false;
    const { indices: x } = s.mesh, low = (deep ??= groovesOf(s.mesh, D.drawn).deep);
    return p.list.reduce((q, i) => q + ([0, 1, 2].some((k) => low[x[3 * s.of[i]! + k]!]! >= D.drawn.leastMm) ? s.area[i]! : 0), 0) < D.drawn.share * p.area;
  };
  if (strong && kept.size > 1) for (const p of left) {
    if (p.label === main || own.has(p.label)) continue;
    // With its hue, a line too thin to be printed is shade as well, and so is what runs over into it softly, whatever a gem or a line beside it does. Dots can be a pattern.
    if (shaded(p) || (toneOf(p.label) && (!kept.has(p.label) || !prints(p, D.leastMm) || stepOf(p, toneOf) <= D.step * far(p.rgb, colours[main]!)))) { if (!drawn(p)) for (const i of p.list) now[i] = main; }
  }
  if (kept.size === 1) {
    // A shine on a part of one colour: all its light tones together. It stays, and only it.
    const bright = Uint8Array.from(now, (k) => (light(colours[k]!) > light(colours[main]!) + D.shine && far(colours[k]!, colours[main]!) >= 2 * D.differs ? 1 : 0));
    const shines = patchesOf(s, bright, D.besideMm).filter((p) => p.label === 1 && p.area >= D.shineMm2 && prints(p, D.leastMm) && p.cut === 0);
    if (shines.length) {
      const sum = new Map<number, number>(), of = new Uint8Array(n);
      for (const p of shines) for (const i of p.list) { of[i] = 1; sum.set(now[i]!, (sum.get(now[i]!) ?? 0) + s.area[i]!); }
      // Its lightest tone of some size is the shine; what is nearer to the main colour is its blurred edge.
      const all = [...sum.values()].reduce((a, b) => a + b, 0), top = [...sum].filter(([, v]) => v >= 0.15 * all).reduce((a, [k]) => (a < 0 || light(colours[k]!) > light(colours[a]!) ? k : a), -1);
      kept.add(top);
      for (let i = 0; i < n; i++) now[i] = of[i] && far(colours[now[i]!]!, colours[top]!) < far(colours[now[i]!]!, colours[main]!) ? top : main;
    }
  }
  const calm = (k: number): number[] => { const list: number[] = []; for (let i = 0; i < n; i++) if (now[i] === k && s.label[i] === k) list.push(i); return list; }, best = calmest(s, calm(main), colours[main]!, mixed);
  const one = kept.size === 1, shown = Int32Array.from(s.mesh.source);
  let recolouredMm2 = 0;
  if (one) {
    for (let i = 0; i < n; i++) { shown[s.of[i]!] = best; recolouredMm2 += s.area[i]!; }
    // What stands out in the colour of the part itself is no piece of another one.
    return { shown, raised: [], colours: [{ rgb: [0, 1, 2].map((k) => rgb[3 * likeOf(best) + k]!) as Vec3, share: 1 }], one, main: best, recolouredMm2 };
  }
  // At a cut, in the main colour, a little lighter or darker or a mix that is mostly of it, of a part that did not lie beside it (hair on a collar): it stays, as nothing there says whose it is, and is named.
  for (const p of left) {
    if (own.has(p.label) || !kept.has(p.label) || p.label === main || p.near > D.besideMm || p.area < D.leastMm2 || wide(p) < D.leastMm || shaded(p) || itsOwn(p, host(p))) continue;
    if (elsewhere.some((o) => (far(o, p.rgb) <= D.off || mixOf(p.rgb, colours[main]!, o, { ...D, off: D.pure, offShare: 0 }) >= D.mostly) && far(o, colours[main]!) >= 2 * D.differs)) raised.push(asLeft(p, false));
  }
  yield;
  const lend = lender(s, now, colours, mixed, D), shownAs = (i: number): void => { shown[s.of[i]!] = lend(i); recolouredMm2 += s.area[i]!; };
  /** A faint tint of what lay beside the cut, too little to be a colour of its own. */
  const tinted = (i: number): boolean => {
    if (s.off[i]! > D.tintMm) return false;
    const at = 3 * likeOf(lend(i)), own = [rgb[at]!, rgb[at + 1]!, rgb[at + 2]!], is = [s.rgb[3 * i]!, s.rgb[3 * i + 1]!, s.rgb[3 * i + 2]!], d = far(is, own);
    return d >= D.tint && d <= D.tintMost && beside(part, s.seam[i]!).some(({ rgb: o }) => far(o, own) >= 2 * D.differs && besideWay(is, own, o) <= 0.5 * d);
  };
  for (let i = 0; i < n; i++) if (now[i] !== s.label[i] || tinted(i)) shownAs(i);
  shares.fill(0);
  for (let i = 0; i < n; i++) shares[now[i]!]! += s.area[i]! / all;
  const list = [...kept].sort((a, b) => shares[b]! - shares[a]!).map((k) => ({ rgb: colours[k]!, share: shares[k]! }));
  return { shown: recolouredMm2 ? shown : null, raised: raised.map(({ rgb, areaMm2, at, way }) => ({ rgb, areaMm2, at, way })), colours: list, one, main: best, recolouredMm2 };
}

/** The triangle of a patch nearest to its middle, and where the skin looks round it. */
function middleOf(s: Skin, list: readonly number[]): { at: Vec3; way: Vec3 } {
  const { positions: p, indices: x } = s.mesh, middle = (i: number, k: number): number => s.middle[3 * i + k]!, sum = [0, 0, 0], way: Vec3 = [0, 0, 0];
  let all = 0, best = list[0]!, least = Infinity;
  for (const i of list) { all += s.area[i]!; for (let k = 0; k < 3; k++) sum[k]! += s.area[i]! * middle(i, k); }
  const off = (i: number, to: ArrayLike<number>): number => Math.hypot(middle(i, 0) - to[0]!, middle(i, 1) - to[1]!, middle(i, 2) - to[2]!), centre = sum.map((v) => v / (all || 1));
  for (const i of list) { const d = off(i, centre); if (d < least) [best, least] = [i, d]; }
  const at = [0, 1, 2].map((k) => middle(best, k)) as Vec3;
  for (const i of list) if (off(i, at) <= 1) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * s.of[i]! + k]!) as Vec3, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Vec3;
    way[0] += u[1] * v[2] - u[2] * v[1]; way[1] += u[2] * v[0] - u[0] * v[2]; way[2] += u[0] * v[1] - u[1] * v[0];
  }
  const long = Math.hypot(...way) || 1;
  return { at, way: way.map((v) => v / long) as Vec3 };
}

/** The colour a part has on most of its skin. */
function mainOf({ label, area, colours }: Skin): Vec3 | null {
  const much = colours.map(() => 0);
  label.forEach((k, i) => { much[k]! += area[i]!; });
  return colours[much.indexOf(Math.max(...much))] ?? null;
}

/** The triangle that shows a colour best: the nearest to it of one plain colour. None in the list: the nearest of the whole skin, so nothing is left without a colour. */
function calmest(s: Skin, list: Iterable<number>, is: Vec3, mixed: Uint8Array | null): number {
  let best = -1, least = Infinity;
  const look = (i: number): void => {
    const from = s.mesh.source[s.of[i]!]!, of = Math.max(from, likeOf(from)), d = far([s.rgb[3 * i]!, s.rgb[3 * i + 1]!, s.rgb[3 * i + 2]!], is) + (mixed?.[of] ? 100 : 0);
    if (d < least) [best, least] = [of, d];
  };
  for (const i of list) look(i);
  if (best < 0) for (let i = 0; i < s.of.length; i++) look(i);
  return madeLike(best);
}

/** The colour that is lent at a place: the calm one of its kind near there. */
function lender(s: Skin, now: Uint8Array, colours: readonly Vec3[], mixed: Uint8Array | null, { calmMm }: CleanColourSizes): (i: number) => number {
  const cells = new Map<number, number[]>(), known = new Map<number, number>(), whole = new Map<number, number>(), many = new Uint32Array(256);
  const cell = (i: number): [number, number, number] => [Math.floor(s.middle[3 * i]! / calmMm), Math.floor(s.middle[3 * i + 1]! / calmMm), Math.floor(s.middle[3 * i + 2]! / calmMm)];
  for (let i = 0; i < now.length; i++) if (now[i] === s.label[i]) { const key = now[i]! * EACH + keyOf(...cell(i)), had = cells.get(key); if (had) had.push(i); else cells.set(key, [i]); }
  return (i) => {
    const k = now[i]!, [a, b, c] = cell(i), key = k * EACH + keyOf(a, b, c), had = known.get(key);
    if (had !== undefined) return had;
    const list: number[] = [];
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (let w = -1; w <= 1; w++) for (const t of cells.get(k * EACH + keyOf(a + u, b + v, c + w)) ?? []) list.push(t);
    let best: number;
    if (list.length) {
      // The middle one of each, so that a few that are still blurred do not count.
      const mid = [0, 1, 2].map((q) => { many.fill(0); for (const t of list) many[s.rgb[3 * t + q]!]!++; let v = 0; for (let sum = many[0]!; 2 * sum <= list.length; sum += many[++v]!); return v; }) as Vec3;
      best = calmest(s, list, mid, mixed);
    } else {
      const all: number[] = [];
      if (!whole.has(k)) for (let t = 0; t < now.length; t++) if (now[t] === k && s.label[t] === k) all.push(t);
      best = whole.get(k) ?? calmest(s, all, colours[k]!, mixed);
      whole.set(k, best);
    }
    known.set(key, best);
    return best;
  };
}

/**
 * What a mesh made from a part, with pegs or rooms, is shown as: its skin says which triangles of the model it lies on, as that of the part does.
 * Where pieces of one of those are shown differently on the part, the nearest one there decides, or for a mesh that was `moved` the one of the same shape.
 */
export function carryColours(from: Local, shown: Int32Array, to: Local, moved = false): Int32Array {
  const as = new Map<number, number>(), split = new Map<number, number[]>(), middle = ({ positions: p, indices: x }: Local, t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  from.source.forEach((s, t) => { if (s !== -1) { const had = as.get(s); if (had === undefined) as.set(s, shown[t]!); else if (had !== shown[t]) split.set(s, []); } });
  /** The middle of a triangle, or its sides by length: those are the same wherever it lies. */
  const mark = (m: Local, t: number): number[] => {
    if (!moved) return [0, 1, 2].map((k) => middle(m, t, k));
    const c = [0, 1, 2].map((k) => { const v = 3 * m.indices[3 * t + k]!; return [m.positions[v]!, m.positions[v + 1]!, m.positions[v + 2]!]; });
    return [far(c[0]!, c[1]!), far(c[1]!, c[2]!), far(c[2]!, c[0]!)].sort((a, b) => a - b);
  };
  if (split.size) from.source.forEach((s, t) => split.get(s)?.push(t));
  return to.source.map((s, t) => {
    const list = s === -1 ? undefined : split.get(s);
    if (!list) return s === -1 ? s : as.get(s) ?? s;
    const at = mark(to, t);
    let best = s, least = Infinity;
    for (const o of list) { const d = far(at, mark(from, o)); if (d < least) [best, least] = [shown[o]!, d]; }
    return best;
  });
}

/** The parts of a finished split with their colours clean (see the top of this file). `rgb`: three values for each triangle of the model, as `source` names them; `mixed`: 1 where several colours lie on one. */
export function cleanColours(parts: readonly Local[], rgb: Uint8Array, mixed: Uint8Array | null, sizes: CleanColourSizes, hear?: (part: number, f: PatchFacts) => void, wanted: readonly WantedPlace[] = []): CleanedPart[] {
  const steps = cleaningColours(parts, rgb, mixed, sizes, hear, wanted);
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
}

/** The same in short steps, so that whoever runs it can look in between whether it is still wanted. */
export function* cleaningColours(parts: readonly Local[], rgb: Uint8Array, mixed: Uint8Array | null, sizes: CleanColourSizes, hear?: (part: number, f: PatchFacts) => void, wanted: readonly WantedPlace[] = []): Generator<void, CleanedPart[]> {
  const skins: Skin[] = [], out: CleanedPart[] = [];
  for (const m of parts) { yield; skins.push(skinOf(m, rgb, sizes)); }
  yield;
  const beside = besideCuts(skins, sizes), mains = skins.map(mainOf);
  for (const [i, s] of skins.entries()) out.push(s.area.length ? yield* cleaned(s, i, rgb, beside, mixed, sizes, mains.flatMap((c, j) => (j !== i && c ? [c] : [])), wanted, hear && ((f) => hear(i, f))) : { shown: null, raised: [], colours: [], one: false, main: -1, recolouredMm2: 0 });
  return out;
}

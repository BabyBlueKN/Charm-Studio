import { concat, cutAtPlane, type Local, type Plane } from './cut';
import { closedParts, overlapping } from './cleanSplit';
import { cutObject, type ObjectPart, type ObjectStage } from './object';
import { packChoice, unpackChoice } from './choice';
import type { Engine } from './engine';
import { paletteOf, withoutSpecks } from './palette';
import { inRegion, neighboursOf, regionsAt, type RegionTree } from './regions';
import { triangleArea, volume } from './topology';
import { MeshError, painted, type TriMesh, type Vec3 } from './types';
import { evenSeam, type EvenSeamSizes } from './smoothSeam';

/** Fraction of a triangle above a plane, given sorted vertex heights. */
function above(lo: number, mid: number, hi: number, z: number): number {
  if (lo >= z) return 1;
  if (hi <= z) return 0;
  return mid > z ? 1 - (z - lo) ** 2 / ((mid - lo) * (hi - lo)) : (hi - z) ** 2 / ((hi - lo) * (hi - mid));
}

/**
 * Wider than long: a piece that stands out of its rim's plane less than this times the width of the rim. Half a ball has 0.5, an arm far
 * more. Such a piece, as the top of a head sunk in a shell with no neck, is not offered as a joint pick. Its length is measured from the
 * plane of its rim, not from the body: a low stump whose rim reaches onto the body can stand out further from that plane, and can still be
 * offered. The same share as `stubby` of the limbs found by
 * their shape (`findLimbs`, PR #177), which compares the cut face with the skin of the limb instead: for a round piece the two agree (half a
 * ball is 0.5 in both), but only length against width also sees a wide, low oval as stubby.
 */
export const STUBBY = 0.45;
/** Directions in which the width of a rim is measured, over half a turn: the widest of them is within 0.5 % of the true width. */
const WIDTH_TURNS = 16;

/** The widest a set of points is across, seen along `n` (length 1). */
function widthAcross(p: Float32Array, points: readonly number[], [nx, ny, nz]: readonly [number, number, number]): number {
  // Two directions in the plane: across the axis `n` is least along, then across both.
  const [ax, ay, az] = Math.abs(nx) < 0.6 ? [1, 0, 0] : Math.abs(ny) < 0.6 ? [0, 1, 0] : [0, 0, 1];
  let ux = ay * nz - az * ny, uy = az * nx - ax * nz, uz = ax * ny - ay * nx;
  const l = Math.hypot(ux, uy, uz);
  ux /= l; uy /= l; uz /= l;
  const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
  let widest = 0;
  for (let i = 0; i < WIDTH_TURNS; i++) {
    const c = Math.cos((Math.PI * i) / WIDTH_TURNS), s = Math.sin((Math.PI * i) / WIDTH_TURNS);
    const dx = c * ux + s * vx, dy = c * uy + s * vy, dz = c * uz + s * vz;
    let lo = Infinity, hi = -Infinity;
    for (const a of points) {
      const d = dx * p[a]! + dy * p[a + 1]! + dz * p[a + 2]!;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    widest = Math.max(widest, hi - lo);
  }
  return widest;
}

/** Project the rim onto its mean plane. A neck has a small cross-section
 * compared with the skin it holds, and a tip well clear of that plane. */
function hasNeck({ positions: p, indices: x }: TriMesh, tree: RegionTree, on: Uint8Array, area: number): boolean {
  let length = 0, nx = 0, ny = 0, nz = 0, count = 0, cx = 0, cy = 0, cz = 0;
  const rim: number[] = [];
  on.forEach((yes, t) => {
    if (!yes) return;
    for (let k = 0; k < 3; k++) {
      if (on[tree.neighbours[3 * t + k]!]) continue;
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + (k + 1) % 3]!;
      const u = p[a]!, v = p[a + 1]!, w = p[a + 2]!;
      rim.push(a);
      length += Math.hypot(u - p[b]!, v - p[b + 1]!, w - p[b + 2]!);
      nx += v * p[b + 2]! - w * p[b + 1]!;
      ny += w * p[b]! - u * p[b + 2]!;
      nz += u * p[b + 1]! - v * p[b]!;
      cx += u;
      cy += v;
      cz += w;
      count++;
    }
  });
  const twice = Math.hypot(nx, ny, nz);
  if (!count || twice < 1e-8 || area < 0.65 * twice || length ** 2 > 24 * twice) return false;
  const base = (nx * cx + ny * cy + nz * cz) / count;
  let height = 0;
  on.forEach((yes, t) => {
    if (!yes) return;
    const a = 3 * x[3 * t]!;
    height = Math.max(height, (nx * p[a]! + ny * p[a + 1]! + nz * p[a + 2]! - base) / twice);
  });
  const radius = Math.sqrt(twice / (2 * Math.PI));
  if (height < 0.55 * radius || height < STUBBY * widthAcross(p, rim, [nx / twice, ny / twice, nz / twice])) return false;
  // The signed projection of the skin above a plane equals the section
  // through that plane. Compare the rim to slices a quarter radius away.
  const z = new Float64Array(p.length / 3);
  for (let i = 0; i < z.length; i++) z[i] = (nx * p[3 * i]! + ny * p[3 * i + 1]! + nz * p[3 * i + 2]! - base) / twice;
  const d = radius / 4;
  let delta = 0;
  for (let i = 0; i < x.length; i += 3) {
    const a = x[i]!, b = x[i + 1]!, c = x[i + 2]!;
    const lo = Math.min(z[a]!, z[b]!, z[c]!), hi = Math.max(z[a]!, z[b]!, z[c]!);
    if (lo >= d || hi <= -d) continue;
    const mid = z[a]! + z[b]! + z[c]! - lo - hi;
    const ux = p[3 * b]! - p[3 * a]!, uy = p[3 * b + 1]! - p[3 * a + 1]!, uz = p[3 * b + 2]! - p[3 * a + 2]!;
    const vx = p[3 * c]! - p[3 * a]!, vy = p[3 * c + 1]! - p[3 * a + 1]!, vz = p[3 * c + 2]! - p[3 * a + 2]!;
    const projection = nx * (uy * vz - uz * vy) + ny * (uz * vx - ux * vz) + nz * (ux * vy - uy * vx);
    delta += projection * (above(lo, mid, hi, d) + above(lo, mid, hi, -d) - 2 * above(lo, mid, hi, 0));
  }
  return delta > 0.015 * twice ** 2;
}

export function jointPicks(mesh: TriMesh, tree: RegionTree, limit: number) {
  const { areaMm2: area, parent, strength, patch } = tree;
  const total = tree.triangleMm2.reduce((a, b) => a + b, 0);
  const seed = new Int32Array(parent.length).fill(-1);
  patch.forEach((r, t) => { seed[r] = t; });
  const candidates: { r: number; score: number }[] = [];
  parent.forEach((up, r) => {
    if (up < 0) return;
    if (seed[up]! < 0 || tree.triangleMm2[seed[r]!]! > tree.triangleMm2[seed[up]!]!) seed[up] = seed[r]!;
    if (area[r]! < total / 500 || area[r]! > total / 2) return;
    const stands = strength[up]! / Math.max(60, strength[r]!);
    if (stands > 1.1) candidates.push({ r, score: stands * Math.sqrt(area[r]!) });
  });
  const used = new Uint8Array(patch.length), picks = [];
  // Bound the number of full surface scans on highly textured files.
  for (const { r } of candidates.sort((a, b) => b.score - a.score).slice(0, 40)) {
    if (picks.length >= limit) break;
    const triangle = seed[r]!;
    if (used[triangle]) continue;
    const step = regionsAt(tree, triangle).regions.indexOf(r);
    if (step < 0) continue;
    const on = inRegion(tree, r);
    if (on.some((v, t) => v && used[t] === 1) || !hasNeck(mesh, tree, on, area[r]!)) continue;
    on.forEach((v, t) => { if (v) used[t] = 1; });
    picks.push({ triangle, step });
  }
  return picks;
}

/** Sizes for the parts of a split by colour, and what the grouping did to reach them. */
export interface PartSizes {
  /** A patch smaller than this, or narrower than `widthMm` on average, is too small to be a part of its own: it joins its neighbour. */
  leastMm2: number;
  widthMm: number;
  /**
   * A thing of several colours close together (one patch with others inside it) smaller than this is not split by its colours: all such
   * things together, as the eyes, come off as one part, each with all its colours.
   */
  clusterMm2: number;
}
export interface GroupNotes {
  /** Small things of several colours that are not split by colour, as an eye: together they come off as one part, each whole. */
  whole: number;
  /** Patches that lie inside another patch: they come off with it. */
  nested: number;
  /** Patches too small to be a part: they come off with the colour around them. */
  merged: number;
  /** Colours that go with another so that there are no more parts than asked for: which, with which, and whether that is the body. */
  limited?: { from: [number, number, number]; to: [number, number, number]; body?: true }[];
}

/**
 * The patches of one colour each, side by side: for each triangle its patch, and for each patch its colour, area, edge length and how
 * much of its edge it shares with each other patch. A cut face (255) belongs to no patch.
 */
function patchesOf({ positions: p, indices: x }: TriMesh, of: Uint8Array, near: Int32Array) {
  const n = x.length / 3, patch = new Int32Array(n).fill(-1);
  /** `edge`: all of its edge; `cut`: the part of it along faces of a cut, which have no colour. */
  const list: { colour: number; area: number; edge: number; cut: number; next: Map<number, number> }[] = [];
  const side = (t: number, k: number): number => {
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + (k + 1) % 3]!;
    return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  };
  for (let t = 0; t < n; t++) {
    if (patch[t]! >= 0 || of[t] === 255) continue;
    const id = list.length, todo = [t];
    patch[t] = id;
    list.push({ colour: of[t]!, area: 0, edge: 0, cut: 0, next: new Map() });
    for (let i = 0; i < todo.length; i++) {
      const u = todo[i]!;
      list[id]!.area += triangleArea(p, x, u);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * u + k]!;
        if (o >= 0 && of[o] === of[t] && patch[o]! < 0) {
          patch[o] = id;
          todo.push(o);
        }
      }
    }
  }
  for (let t = 0; t < n; t++) {
    if (patch[t]! < 0) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, me = list[patch[t]!]!;
      if (o >= 0 && patch[o] !== patch[t]) {
        const l = side(t, k);
        me.edge += l;
        if (patch[o]! >= 0) me.next.set(patch[o]!, (me.next.get(patch[o]!) ?? 0) + l);
        else me.cut += l;
      }
    }
  }
  return { patch, list };
}

/**
 * Makes the colours of a split into parts that can be made. A patch that lies wholly inside one other patch, which is not of the main
 * colour, goes with it: when the two together are small (an eye with its pupil and its light) it is not split by its colours, and all
 * such things come off together as one part, each whole (WHOLE); when larger it comes off as one part with its colours. Then a patch
 * too small or too thin to be a part joins the patch it shares the most edge with. Changes `of`; gives back how many patches each rule moved.
 */
function asParts(mesh: TriMesh, of: Uint8Array, main: number, sizes: PartSizes, near: Int32Array): GroupNotes {
  const notes = { nested: 0, merged: 0, whole: 0 }, several = new Uint8Array(of.length);
  // The patches stay as they are until something takes another colour: whatever changes `of` lets them go. No step changes them itself.
  let found: ReturnType<typeof patchesOf> | null = null;
  const patches = (): ReturnType<typeof patchesOf> => (found ??= patchesOf(mesh, of, near));
  for (let round = 0; round < 6; round++) {
    const { patch, list } = patches();
    // Inside out: the smallest first, so a light in a pupil in an eye ends with the eye.
    const order = list.map((_, i) => i).sort((a, b) => list[a]!.area - list[b]!.area), to = new Int32Array(list.length).fill(-1);
    for (const i of order) {
      const me = list[i]!;
      if (me.colour === main || me.next.size !== 1) continue;
      const [j] = [...me.next.keys()], around = list[j!]!;
      // Only when the edge touches nothing else (cut faces aside) and the patch around is larger and not the main colour.
      if (around.colour === main || around.area <= me.area || me.next.get(j!)! < 0.98 * (me.edge - me.cut)) continue;
      let k = j!;
      while (to[k]! >= 0) k = to[k]!;
      to[i] = k;
    }
    for (let i = 0; i < list.length; i++) {
      let k = to[i]!;
      if (k < 0) continue;
      while (to[k]! >= 0) k = to[k]!;
      to[i] = k;
      notes.nested++;
    }
    if (!to.some((k) => k >= 0)) break;
    // A pupil touches the eye and its light: it is inside the eye only once the light has joined it. So round after round.
    const taker = new Uint8Array(list.length);
    for (const k of to) if (k >= 0) taker[k] = 1;
    for (let t = 0; t < patch.length; t++) {
      const i = patch[t]!;
      if (i < 0) continue;
      if (to[i]! >= 0) {
        of[t] = list[to[i]!]!.colour;
        several[t] = 1;
      } else if (taker[i]) several[t] = 1;
    }
    found = null;
  }
  // A small thing of several colours close together, such as an eye, is not split by its colours: all such things come off together as
  // one part (both eyes), each with all its colours. They are marked WHOLE, apart from every colour, and are never taken in elsewhere.
  {
    const { patch, list } = patches(), small = list.map((me) => me.colour !== main && me.area < sizes.clusterMm2), has = new Uint8Array(list.length);
    for (let t = 0; t < patch.length; t++) if (patch[t]! >= 0 && several[t]) has[patch[t]!] = 1;
    notes.whole = list.filter((_, i) => small[i] && has[i]).length;
    for (let t = 0; t < patch.length; t++) if (patch[t]! >= 0 && small[patch[t]!] && has[patch[t]!]) of[t] = WHOLE;
    if (notes.whole) found = null;
  }
  // Too small to be a part. Not the main colour's patches: they stay, as the rest.
  // One after another, the smallest first: two small patches side by side join once, rather than both taking the other's colour.
  for (let round = 0; round < 6; round++) {
    const { patch, list } = patches(), up = Int32Array.from(list, (_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
    const order = list.map((_, i) => i).sort((a, b) => list[a]!.area - list[b]!.area || a - b);
    // What each root holds so far: a patch that took a smaller one in is judged with it, so two that together are a part stay one.
    const area = Float64Array.from(list, (q) => q.area), edge = Float64Array.from(list, (q) => q.edge), next = list.map((q) => new Map(q.next));
    let joined = 0;
    for (const i of order) {
      const me = list[i]!;
      if (me.colour === main || me.colour === WHOLE || root(i) !== i) continue;
      if (area[i]! >= sizes.leastMm2 && 2 * area[i]! >= sizes.widthMm * edge[i]!) continue;
      const to = [...next[i]!].map(([j, l]) => [root(j), l] as const).filter(([k]) => k !== i), by = new Map<number, number>();
      for (const [k, l] of to) by.set(k, (by.get(k) ?? 0) + l);
      const best = [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      if (!best) continue;
      const [k, shared] = best;
      up[i] = k;
      area[k]! += area[i]!;
      edge[k] = edge[k]! + edge[i]! - 2 * shared;
      for (const [j, l] of next[i]!) if (root(j) !== k) next[k]!.set(j, (next[k]!.get(j) ?? 0) + l);
      joined++;
    }
    if (!joined) break;
    for (let t = 0; t < patch.length; t++) if (patch[t]! >= 0) of[t] = list[root(patch[t]!)]!.colour;
    notes.merged += joined;
    found = null;
  }
  return notes;
}

/** In `of`: the small things of several colours, as the eyes, that come off together as one part. Not a colour of the palette. */
const WHOLE = 254;

/**
 * The parts of a split by colour: the main colour first (the rest), then one per colour, then, `whole`, the small things of several
 * colours together, shown in the colour that covers the most of them. Never more than `most` parts, those things counted.
 */
export const colourGroups = (...from: Parameters<typeof shownGroups>) => shownGroups(...from).groups;

/** The same, each with its triangles as they are when its choice is read again (`unpackChoice`), for what shows them right away. */
export function shownGroups(mesh: Local, rgb: Uint8Array, most: number, leastMm2: number, widthMm: number, parts?: PartSizes, notes?: GroupNotes) {
  // A cut face has no paint. Give it no vote in the palette, and let
  // unpackChoice fill it from the surrounding rim when the cut is replayed.
  const skin = mesh.source.includes(-1) ? { positions: mesh.positions, indices: mesh.indices.filter((_, i) => mesh.source[Math.floor(i / 3)] !== -1) } : mesh;
  const palette = paletteOf(skin, skin === mesh ? rgb : rgb.filter((_, i) => mesh.source[Math.floor(i / 3)] !== -1), most);
  let next = 0;
  const { colours } = palette, of = Uint8Array.from(mesh.source, (s) => s === -1 ? 255 : palette.of[next++]!);
  // A part that is all faces of cuts has no paint to split by.
  if (!colours.length) return { groups: [], masks: [] };
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3);
  withoutSpecks(mesh, of, leastMm2, widthMm, undefined, near);
  // The main colour is the rest: the one that covers the most once the specks are gone. It is first in the list, as the rest.
  const area = new Float64Array(colours.length);
  of.forEach((c, t) => { if (c !== 255) area[c]! += triangleArea(mesh.positions, mesh.indices, t); });
  const main = area.indexOf(Math.max(...area));
  if (parts) {
    const made = asParts(mesh, of, main, parts, near), limited: NonNullable<GroupNotes['limited']> = [];
    if (notes) Object.assign(notes, made, { limited });
    // The small things of several colours are a part more than the colours. With them over the limit they stay as they were found, each
    // whole, and a place is kept for them: the colour that covers the least goes with the colour most like it, until all fit. (Fewer
    // colours told apart from the start would paint an eye anew, and its pupil and its white could come off as parts of their own.)
    // The body stays the largest: a colour that would outgrow it with what it takes in is passed over, and the body takes it at the last.
    while (of.includes(WHOLE)) {
      const here = colours.map((_, i) => i).filter((i) => of.includes(i));
      if (here.length + 1 <= most || here.length < 2) break;
      const covers = new Float64Array(colours.length);
      of.forEach((c, t) => { if (c < colours.length) covers[c]! += triangleArea(mesh.positions, mesh.indices, t); });
      const least = here.filter((i) => i !== main).sort((a, b) => covers[a]! - covers[b]! || a - b)[0]!;
      const far = (i: number) => colours[i]!.rgb.reduce((s, v, k) => s + (v - colours[least]!.rgb[k]!) ** 2, 0);
      const like = here.filter((i) => i !== least).sort((a, b) => far(a) - far(b) || a - b).find((i) => i === main || covers[i]! + covers[least]! <= covers[main]!) ?? main;
      of.forEach((c, t) => { if (c === least) of[t] = like; });
      limited.push({ from: colours[least]!.rgb, to: colours[like]!.rgb, ...(like === main && { body: true as const }) });
    }
  }
  // Every colour that is shown, also one only on repaired places (no triangle of the model as opened): it has nothing a choice could
  // keep, and the check below says whether that matters. Left out here, its area would be shared out unseen.
  const order = [main, ...colours.map((_, i) => i).filter((i) => i !== main)].filter((i) => of.includes(i));
  const masks = order.map((i) => of.map((c) => Number(c === i)));
  const groups: { rgb: [number, number, number]; object: string; whole?: true }[] = order.map((i, g) => ({ rgb: colours[i]!.rgb, object: packChoice(mesh, masks[g]!) }));
  if (of.includes(WHOLE)) {
    // Shown in the colour that covers the most of them.
    const mask = of.map((c) => Number(c === WHOLE)), seen = new Float64Array(colours.length);
    let k = 0;
    mesh.source.forEach((s, t) => { if (s === -1) return; if (mask[t]) seen[palette.of[k]!]! += triangleArea(mesh.positions, mesh.indices, t); k++; });
    order.push(WHOLE);
    masks.push(mask);
    groups.push({ rgb: colours[seen.indexOf(Math.max(...seen))]!.rgb, object: packChoice(mesh, mask), whole: true });
  }
  // Every triangle as opened, each once and in order: a choice reads back exactly as it was made, so there is nothing to check.
  let plain = true;
  for (let t = 0; t < mesh.source.length && plain; t++) plain = mesh.source[t]! >= 0 && (t === 0 || mesh.source[t]! > mesh.source[t - 1]!);
  if (plain) return { groups, masks };
  // Checked first, with every colour and the small things of several colours; only then is anything left out.
  const again = groups.map((g) => unpackChoice(mesh, g.object, near)), kept = sameWhenMade(mesh, of, order, again);
  // A colour that reads back as nothing (only on repaired places, small enough to pass) is left out: there is nothing of it to cut, and
  // an empty choice could not be saved. The rest stays first, also when all of it is on repaired places: it is what the others leave,
  // and its own choice is never cut.
  const left = (_: unknown, g: number): boolean => g === 0 || kept[g]!;
  return { groups: groups.filter(left), masks: again.filter(left) };
}

/**
 * A choice is kept by the triangles of the model as opened; places repaired or made smooth since take the choice around them when it is
 * read again. Where that would cut the parts otherwise than they are shown (a colour that is mostly on such places), say so, instead.
 */
function sameWhenMade(mesh: Local, of: Uint8Array, order: number[], again: Uint8Array[]): boolean[] {
  const colourOf = new Int32Array(256).fill(-1);
  order.forEach((c, g) => { colourOf[c] = g; });
  const n = mesh.source.length, shown = new Float64Array(again.length), wrong = new Float64Array(again.length), made = new Int32Array(n), kept = again.map(() => false);
  // What each triangle becomes when the choices are read again: the first colour after the rest that takes it, else the rest.
  for (let g = again.length - 1; g >= 1; g--) {
    const mask = again[g]!;
    for (let t = 0; t < n; t++) if (mask[t]) { made[t] = g; kept[g] = true; }
  }
  for (let t = 0; t < n; t++) {
    if (of[t] === 255) continue;
    const g = colourOf[of[t]!]!, a = triangleArea(mesh.positions, mesh.indices, t);
    shown[g]! += a;
    if (made[t] !== g) { wrong[g]! += a; if (made[t]! > 0) wrong[made[t]!]! += a; }
  }
  if (again.some((_, g) => wrong[g]! > 0.05 * shown[g]! + 1)) {
    throw new MeshError('cut-failed', 'Some colours are on places that were repaired or made smooth, so they cannot be cut out as they are shown. Split by colour first, then repair or smooth the parts.');
  }
  return kept;
}

/** A planar colour boundary can be capped directly if the whole skin on
 * either side agrees with the choice. Otherwise use the local object cut. */
function dividingPlane({ indices: x, positions: p }: Local, on: Uint8Array): Plane | null {
  const near = neighboursOf(x, p.length / 3), normal: Vec3 = [0, 0, 0];
  let start = -1;
  on.forEach((yes, t) => {
    if (!yes) return;
    for (let k = 0; k < 3; k++) {
      if (on[near[3 * t + k]!]) continue;
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + (k + 1) % 3]!;
      start = a;
      for (let j = 0; j < 3; j++) {
        const u = (j + 1) % 3, v = (j + 2) % 3;
        normal[j]! += p[a + u]! * p[b + v]! - p[a + v]! * p[b + u]!;
      }
    }
  });
  const length = Math.hypot(...normal);
  if (length < 1e-8) return null;
  const point: Vec3 = [p[start]!, p[start + 1]!, p[start + 2]!];
  for (let i = 0; i < x.length; i++) {
    const a = 3 * x[i]!;
    const d = normal[0] * (p[a]! - point[0]) + normal[1] * (p[a + 1]! - point[1]) + normal[2] * (p[a + 2]! - point[2]);
    if ((on[Math.floor(i / 3)] ? d : -d) < -1e-5 * length) return null;
  }
  return { normal, point };
}

/** How one colour of `cutColours` was cut off: `asked`, the surface it was cut from, divided on its line, and what of it was to come off. */
export interface ColourReport { even: boolean; fallbacks: string[]; asked?: { mesh: Local; on: Uint8Array } }
function separate(engine: Engine, mesh: Local, on: Uint8Array, stage: ((stage: ObjectStage, attempt: number) => void) | undefined, smoothSeam: boolean, even: EvenSeamSizes | null, report: ColourReport): ObjectPart[] {
  report.asked = { mesh, on };
  const plane = dividingPlane(mesh, on);
  if (plane) {
    try {
      // A straight cut names the triangle each piece lies on. Where the part shows some as another (`shown`), it is asked for the
      // triangles of the part itself, and both are read from those.
      const { shown } = mesh, cut = cutAtPlane(engine, shown ? { positions: mesh.positions, indices: mesh.indices, source: Int32Array.from(mesh.source.keys()) } : mesh, plane);
      if (cut.parts.some((p) => p.side === 1) && cut.parts.some((p) => p.side === -1)) {
        return cut.parts.map((p) => {
          const from = p.mesh.source!;
          return { mesh: shown ? { ...p.mesh, source: from.map((t) => (t < 0 ? -1 : mesh.source[t]!)), shown: from.map((t) => (t < 0 ? -1 : shown[t]!)) } : { ...p.mesh, source: from }, chosen: p.side === 1, volumeMm3: p.volumeMm3 };
        });
      }
    } catch (e) {
      if (!(e instanceof MeshError)) throw e;
    }
  }
  const line = even && evenSeam(mesh, on, even);
  if (line) {
    const { positions, indices, source: from } = line.mesh, { shown } = mesh;
    try {
      const parts = closedParts(mesh, cutObject(engine, { positions, indices, source: from.map((t) => mesh.source[t]!), ...(shown && { shown: from.map((t) => shown[t]!) }) } as Local, line.on, stage).parts);
      if (parts) {
        report.asked = { mesh: { positions, indices, source: from.map((t) => mesh.source[t]!) }, on: line.on };
        report.even = line.lines.length > 0 && line.lines.every((l) => l.offMm > 0);
        if (!report.even) report.fallbacks.push('A short color edge kept its steps.');
        return parts;
      }
    } catch (e) {
      if (!(e instanceof MeshError)) throw e;
    }
  }
  const cut = cutObject(engine, mesh, on, stage, null, smoothSeam);
  report.even = !!cut.smoothed;
  if (even) report.fallbacks.push(report.even ? 'The color edge needed a different smoothing method.' : 'The smooth color edge could not be used.');
  report.fallbacks.push(...(cut.fallbacks ?? []));
  return cut.parts;
}

/** Several meshes as one, with what they are shown as (`shown`) where any of them has that. */
function together(meshes: Local[]): Local {
  const all = concat(meshes);
  if (meshes.length === 1 || !meshes.some((m) => m.shown)) return all;
  const shown = new Int32Array(all.source.length);
  let at = 0;
  for (const m of meshes) {
    shown.set(m.shown ?? m.source, at);
    at += m.source.length;
  }
  return { ...all, shown };
}

/** Keep each colour together even if it occurs on opposite sides. Every
 * cut is checked before its remainder can be used in the next cut.
 * A colour that cannot be cut out stays with the rest and the others are
 * still made: `skipped` (when given) gets its place in `masks` and why.
 * Without `skipped`, or when no colour can be cut, the first reason is thrown.
 * `smoothSeam` (opt-in) cuts along a smooth line through each painted edge instead of along the triangles. `even`: along one even line
 * instead (`evenSeam`), where that can be cut. */
export function cutColours(engine: Engine, mesh: Local, masks: string[], stage?: (stage: ObjectStage, attempt: number) => void, skipped?: { index: number; why: string }[], smoothSeam = false, even: EvenSeamSizes | null = null, reports?: ColourReport[]): ObjectPart[] {
  const parts: ObjectPart[] = [], failed: { index: number; why: string }[] = [];
  let rest = mesh;
  for (const [index, text] of masks.entries()) {
    let cut: ObjectPart[];
    try {
      // What is chosen goes by what the part shows; the cut and its checks by where each piece lies.
      const report: ColourReport = { even: false, fallbacks: [] };
      cut = separate(engine, rest, unpackChoice(painted(rest), text), stage, smoothSeam, even, report);
      reports?.push(report);
    } catch (e) {
      if (!(e instanceof MeshError) || !skipped) throw e;
      failed.push({ index, why: e.message });
      continue;
    }
    const group = together(cut.filter((p) => p.chosen).map((p) => p.mesh));
    rest = together(cut.filter((p) => !p.chosen).map((p) => p.mesh));
    parts.push({ mesh: group, chosen: true, volumeMm3: volume(group) });
  }
  if (!parts.length && failed.length) throw new MeshError('cut-failed', failed[0]!.why);
  skipped?.push(...failed);
  const all = [{ mesh: rest, chosen: false, volumeMm3: volume(rest) }, ...parts];
  // Each cut was checked for itself; all together they must still not lie in one another, or the parts would not go together.
  if (overlapping(engine, mesh, all.map((p) => p.mesh))) throw new MeshError('cut-failed', 'Two parts would run into each other. Cancel, then split the model another way: Choose an object, or cut it straight.');
  return all;
}

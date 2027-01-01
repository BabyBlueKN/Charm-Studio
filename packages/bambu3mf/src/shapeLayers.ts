/**
 * Layers that follow the shape of a part (W-65): thin where a face that shows slopes gently, as there the steps are wide, thick where it stands steep. Written as Bambu Studio's
 * own list of heights (`Metadata/layer_heights_profile.txt`), so it can be seen and changed there. Sizes: `shapeLayerDefaults`.
 */
import { figureProfiles, layerEndDefaults, shapeLayerDefaults } from '@charm-studio/defaults';
import { boundsOf } from './hold';
import type { Mesh } from './writer';

export interface ShapeLayerRules { slabMm: number; thin: number; thick: number; stepMm: number; share: number; leastNz: number; flatNz: number; changeMm: number; passes: number; around: number }
/** How gently the shape slopes at each height, by its gentlest faces there: what takes long to find out, and is the same for every place between finer and faster. */
export interface Slopes { high: number; /** For each slab the upright share of the way its faces look, 0 for a wall; -1: nothing there slopes. */ nz: Float64Array }
export interface ShapeLayers { /** Height and thickness by turns, as Bambu Studio keeps it. */ profile: string; /** The top of each layer it makes of that. */ tops: number[] }

/** The rules a profile starts from: those of a figure's profile, else the usual ones. */
export const startRules = (strategy: string | undefined): ShapeLayerRules => ({ ...shapeLayerDefaults, ...(strategy && strategy in figureProfiles ? figureProfiles[strategy as keyof typeof figureProfiles].shape : null) });
/** The rules for a place between finer (0) and faster (100). */
export function rulesAt(fine: number, r: ShapeLayerRules, ends: { usual: number; fine: Partial<ShapeLayerRules>; fast: Partial<ShapeLayerRules> }): ShapeLayerRules {
  const to = fine < ends.usual ? ends.fine : ends.fast, share = Math.min(1, fine < ends.usual ? (ends.usual - fine) / ends.usual : (fine - ends.usual) / (100 - ends.usual));
  return { ...r, ...Object.fromEntries((Object.entries(to) as [keyof ShapeLayerRules, number][]).map(([k, v]) => [k, r[k] + share * (v - r[k])])) };
}
/** The list of a part whose layers are even: for one that is an object with others whose layers are not. */
export const evenProfile = (firstMm: number, layerMm: number, heightMm: number): string => { const high = Number(heightMm.toFixed(6)); return [0, firstMm, firstMm, firstMm, ...(high > firstMm + 1e-6 ? [firstMm, layerMm, high, layerMm] : [])].join(';'); };

/** The thickness at a height: a straight line between the entries. */
export function thickAt(list: readonly number[], z: number): number {
  let i = 0;
  while (i + 2 < list.length && list[i + 2]! < z) i += 2;
  if (i + 2 >= list.length) return list.at(-1)!;
  const wide = list[i + 2]! - list[i]!;
  return wide > 0 ? list[i + 1]! + ((z - list[i]!) / wide) * (list[i + 3]! - list[i + 1]!) : list[i + 3]!;
}
/** The same list, from a height up no thicker than this. */
export function thinAbove(profile: string, fromMm: number, thinMm: number): string {
  const list = profile.split(';').map(Number), high = list.at(-2)!, out: number[] = [], mm = Number(thinMm.toFixed(4));
  const above = Number((fromMm + layerEndDefaults.justAboveMm).toFixed(6));
  if (above >= high) return profile;
  let turned = false;
  for (let i = 0; i < list.length; i += 2) {
    const z = list[i]!, h = list[i + 1]!;
    if (!turned && z > above) { const here = Number(thickAt(list, fromMm).toFixed(4)); out.push(Number(fromMm.toFixed(6)), here, above, Math.min(here, mm)); turned = true; }
    out.push(z, turned ? Math.min(h, mm) : h);
  }
  return out.join(';');
}
/** How far from flat a face must be, in degrees, so that each layer lies on enough of the one below: for thinner layers less. */
export const leansFrom = (layerMm: number, nozzleMm: number, reach: number): number => (Math.atan(layerMm / (reach * nozzleMm)) * 180) / Math.PI;
/** The top of every layer of such a list. */
export function topsOfProfile(profile: string, firstMm: number, heightMm: number): number[] {
  const list = profile.split(';').map(Number), tops = [firstMm];
  for (let z = firstMm; ;) {
    const h = thickAt(list, z + thickAt(list, z) / 2);
    if (!(h > 0) || z + h / 2 > heightMm) return tops;
    tops.push((z += h));
  }
}

/** One list for several parts that are one object: at every height as thin as the thinnest of those that reach it. */
export function finestOf(profiles: readonly string[]): string {
  const { justAboveMm } = layerEndDefaults;
  const lists = profiles.map((p) => p.split(';').map(Number)), tops = lists.map((l) => l.at(-2)!), high = Math.max(...tops), at = [...new Set(lists.flatMap((l) => l.filter((_, i) => i % 2 === 0)))].sort((a, b) => a - b), first = lists[0]![1]!;
  const out = [0, first, first, first], thinnest = (z: number, ofTop: (top: number) => boolean): number => Number(Math.min(...lists.flatMap((l, k) => (ofTop(tops[k]!) ? [thickAt(l, z)] : []))).toFixed(4));
  // A repeated first height marks a step. Take its right-hand value for the next interval.
  const after = Math.min(...lists.flatMap((l, k) => tops[k]! > first ? [l[2] === first && l[4] === first ? l[5]! : thickAt(l, first)] : []));
  if (Number.isFinite(after) && after !== first) out.push(first, after);
  // The list must never go down again: what lies under `done` was told already.
  let done = first;
  for (const z of at) {
    if (z <= done || z >= high) continue;
    const here = thinnest(z, (top) => top >= z), near = tops.filter((top) => top >= z && top <= z + justAboveMm);
    out.push(z, here);
    // Where a part ends, it still counts for the entry at its top; right above it only the others do. Ends as near to each other as that are one.
    if (!near.length) continue;
    const end = Math.max(...near), above = Number((end + justAboveMm).toFixed(6));
    if (above >= high) continue;
    const next = thinnest(above, (top) => top > above);
    if (next === here) continue;
    out.push(above, next);
    done = above;
  }
  out.push(high, Math.min(...lists.flatMap((l, k) => (tops[k] === high ? [l.at(-1)!] : []))));
  return out.join(';');
}

/** `all`: the part first, then what is printed with it as one. `hidden`: 1 for each triangle of the part that does not show. */
export function slopesOf(all: readonly [Mesh, ...Pick<Mesh, 'positions' | 'indices'>[]], hidden: ArrayLike<number> | undefined, r: Pick<ShapeLayerRules, 'slabMm' | 'flatNz' | 'share'>): Slopes {
  const { lo, hi } = boundsOf(all), z0 = lo[2]!, high = hi[2]! - z0, n = Math.max(1, Math.ceil(high / r.slabMm)), faces: [number, number][][] = Array.from({ length: n }, () => []), { positions: p, indices: t } = all[0];
  for (let q = 0; q < t.length / 3; q++) {
    if (hidden?.[q]) continue;
    const a = 3 * t[3 * q]!, b = 3 * t[3 * q + 1]!, c = 3 * t[3 * q + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const w = ux * vy - uy * vx, l = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, w), nz = l ? Math.abs(w) / l : 0;
    // What lies quite flat is one layer, whatever its thickness.
    if (!l || nz > r.flatNz) continue;
    const from = Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) - z0, to = Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) - z0, k0 = Math.max(0, Math.floor(from / r.slabMm)), k1 = Math.min(n - 1, Math.floor(to / r.slabMm));
    for (let k = k0; k <= k1; k++) faces[k]!.push([nz, l / 2 / (k1 - k0 + 1)]);
  }
  // In each slab by its gentlest faces, but not by a speck of them.
  return { high, nz: Float64Array.from(faces, (f) => {
    const least = r.share * f.reduce((s, v) => s + v[1], 0);
    let sum = 0, nz = 0;
    for (const [v, mm2] of f.sort((x, y) => y[0] - x[0])) { nz = v; if ((sum += mm2) > least) break; }
    return f.length ? nz : -1;
  }) };
}
/** The layers for slopes. `nozzleMm`, and the ends its printer allows. `rulesAt` may change the thickness, not how the slopes were found. */
export function layersFor({ high, nz }: Slopes, firstMm: number, nozzleMm: number, ends: { min: number; max: number }, r: ShapeLayerRules): ShapeLayers {
  const n = nz.length, thin = Math.max(ends.min, r.thin * nozzleMm), thick = Math.min(ends.max, r.thick * nozzleMm), want = Array.from(nz, (v) => (v < 0 ? thick : Math.min(thick, Math.max(thin, r.stepMm / Math.max(r.leastNz, v)))));
  // Smooth steps, always on the thin side.
  for (let turn = 0; turn < r.passes; turn++) {
    for (let k = 1; k < n; k++) want[k] = Math.min(want[k]!, want[k - 1]! + r.changeMm);
    for (let k = n - 2; k >= 0; k--) want[k] = Math.min(want[k]!, want[k + 1]! + r.changeMm);
  }
  const even = want.map((_, k) => { let sum = 0, m = 0; for (let j = Math.max(0, k - r.around); j <= Math.min(n - 1, k + r.around); j++) { sum += want[j]!; m++; } return sum / m; });
  const list = [0, firstMm, firstMm, firstMm];
  for (let k = 1; k < n; k++) { const z = (k + 0.5) * r.slabMm; if (z > firstMm && z < high) list.push(Number(z.toFixed(4)), Number(even[k]!.toFixed(4))); }
  list.push(Number(high.toFixed(6)), Number(even.at(-1)!.toFixed(4)));
  const profile = list.join(';');
  return { profile, tops: topsOfProfile(profile, firstMm, high) };
}
/** Both in one. */
export const shapeLayers = (all: Parameters<typeof slopesOf>[0], hidden: ArrayLike<number> | undefined, firstMm: number, nozzleMm: number, ends: { min: number; max: number }, r: ShapeLayerRules): ShapeLayers => layersFor(slopesOf(all, hidden, r), firstMm, nozzleMm, ends, r);

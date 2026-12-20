import { concat, cutAtPlane, type Local, type Plane } from './cut';
import { cutObject, type ObjectPart, type ObjectStage } from './object';
import { packChoice, unpackChoice } from './choice';
import type { Engine } from './engine';
import { paletteOf, withoutSpecks } from './palette';
import { inRegion, neighboursOf, regionsAt, type RegionTree } from './regions';
import { volume } from './topology';
import { MeshError, type TriMesh, type Vec3 } from './types';

/** Fraction of a triangle above a plane, given sorted vertex heights. */
function above(lo: number, mid: number, hi: number, z: number): number {
  if (lo >= z) return 1;
  if (hi <= z) return 0;
  return mid > z ? 1 - (z - lo) ** 2 / ((mid - lo) * (hi - lo)) : (hi - z) ** 2 / ((hi - lo) * (hi - mid));
}

/** Project the rim onto its mean plane. A neck has a small cross-section
 * compared with the skin it holds, and a tip well clear of that plane. */
function hasNeck({ positions: p, indices: x }: TriMesh, tree: RegionTree, on: Uint8Array, area: number): boolean {
  let length = 0, nx = 0, ny = 0, nz = 0, count = 0, cx = 0, cy = 0, cz = 0;
  on.forEach((yes, t) => {
    if (!yes) return;
    for (let k = 0; k < 3; k++) {
      if (on[tree.neighbours[3 * t + k]!]) continue;
      const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + (k + 1) % 3]!;
      const u = p[a]!, v = p[a + 1]!, w = p[a + 2]!;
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
  if (height < 0.55 * radius) return false;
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

export function colourGroups(mesh: Local, rgb: Uint8Array, most: number, leastMm2: number, widthMm: number) {
  // A cut face has no paint. Give it no vote in the palette, and let
  // unpackChoice fill it from the surrounding rim when the cut is replayed.
  const skin = mesh.source.includes(-1) ? { positions: mesh.positions, indices: mesh.indices.filter((_, i) => mesh.source[Math.floor(i / 3)] !== -1) } : mesh;
  const palette = paletteOf(skin, skin === mesh ? rgb : rgb.filter((_, i) => mesh.source[Math.floor(i / 3)] !== -1), most);
  let next = 0;
  const { colours } = palette, of = Uint8Array.from(mesh.source, (s) => s === -1 ? 255 : palette.of[next++]!);
  withoutSpecks(mesh, of, leastMm2, widthMm);
  return colours.flatMap(({ rgb }, i) => {
    if (!of.includes(i)) return [];
    const mask = of.map((c) => Number(c === i));
    if (!mesh.source.some((s, t) => s >= 0 && mask[t])) return [];
    return [{ rgb, object: packChoice(mesh, mask) }];
  });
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

function separate(engine: Engine, mesh: Local, on: Uint8Array, stage?: (stage: ObjectStage, attempt: number) => void): ObjectPart[] {
  const plane = dividingPlane(mesh, on);
  if (plane) {
    try {
      const cut = cutAtPlane(engine, mesh, plane);
      if (cut.parts.some((p) => p.side === 1) && cut.parts.some((p) => p.side === -1)) {
        return cut.parts.map((p) => ({ mesh: { ...p.mesh, source: p.mesh.source! }, chosen: p.side === 1, volumeMm3: p.volumeMm3 }));
      }
    } catch (e) {
      if (!(e instanceof MeshError)) throw e;
    }
  }
  return cutObject(engine, mesh, on, stage).parts;
}

/** Keep each colour together even if it occurs on opposite sides. Every
 * cut is checked before its remainder can be used in the next cut.
 * A colour that cannot be cut out stays with the rest and the others are
 * still made: `skipped` (when given) gets its place in `masks` and why.
 * Without `skipped`, or when no colour can be cut, the first reason is thrown. */
export function cutColours(engine: Engine, mesh: Local, masks: string[], stage?: (stage: ObjectStage, attempt: number) => void, skipped?: { index: number; why: string }[]): ObjectPart[] {
  const parts: ObjectPart[] = [], failed: { index: number; why: string }[] = [];
  let rest = mesh;
  for (const [index, text] of masks.entries()) {
    let cut: ObjectPart[];
    try {
      cut = separate(engine, rest, unpackChoice(rest, text), stage);
    } catch (e) {
      if (!(e instanceof MeshError) || !skipped) throw e;
      failed.push({ index, why: e.message });
      continue;
    }
    const group = concat(cut.filter((p) => p.chosen).map((p) => p.mesh));
    rest = concat(cut.filter((p) => !p.chosen).map((p) => p.mesh));
    parts.push({ mesh: group, chosen: true, volumeMm3: volume(group) });
  }
  if (!parts.length && failed.length) throw new MeshError('cut-failed', failed[0]!.why);
  skipped?.push(...failed);
  return [{ mesh: rest, chosen: false, volumeMm3: volume(rest) }, ...parts];
}

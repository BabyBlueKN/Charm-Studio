/** A choice of triangles on a part: finding the one under the pointer, showing the choice, and keeping it so that the same cut can be made again. */
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { likeOf, MeshError, type TriMesh, type Vec3 } from './types';

type Part = TriMesh & { source: Int32Array };

/** The first triangle a ray meets from its outside, or -1. Quick enough for a click without any preparation. */
export function rayHit({ positions: p, indices: x }: TriMesh, from: Vec3, way: Vec3): number {
  const [ox, oy, oz] = from, [dx, dy, dz] = way;
  let best = Infinity, hit = -1;
  for (let i = 0; i < x.length; i += 3) {
    const a = 3 * x[i]!, b = 3 * x[i + 1]!, c = 3 * x[i + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
    const ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[c]! - ax, vy = p[c + 1]! - ay, vz = p[c + 2]! - az;
    const qx = dy * vz - dz * vy, qy = dz * vx - dx * vz, qz = dx * vy - dy * vx, det = ux * qx + uy * qy + uz * qz;
    if (!(det > 0)) continue;
    const sx = ox - ax, sy = oy - ay, sz = oz - az, g = sx * qx + sy * qy + sz * qz;
    if (g < 0 || g > det) continue;
    const rx = sy * uz - sz * uy, ry = sz * ux - sx * uz, rz = sx * uy - sy * ux, h = dx * rx + dy * ry + dz * rz;
    if (h < 0 || g + h > det) continue;
    const far = (vx * rx + vy * ry + vz * rz) / det;
    if (far > 0 && far < best) {
      best = far;
      hit = i / 3;
    }
  }
  return hit;
}

/** The chosen triangles, and their edge as pairs of points. */
export function choiceShape({ positions, indices }: TriMesh, neighbours: Int32Array, chosen: Uint8Array): { positions: Float32Array; indices: Uint32Array; edge: Float32Array } {
  const at = new Int32Array(positions.length / 3).fill(-1), points: number[] = [], list: number[] = [], edge: number[] = [];
  chosen.forEach((yes, t) => {
    if (!yes) return;
    for (let k = 0; k < 3; k++) {
      const v = indices[3 * t + k]!, w = indices[3 * t + ((k + 1) % 3)]!, o = neighbours[3 * t + k]!;
      if (at[v]! < 0) {
        at[v] = points.length / 3;
        points.push(positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!);
      }
      list.push(at[v]!);
      if (o >= 0 && !chosen[o]) for (const q of [v, w]) edge.push(positions[3 * q]!, positions[3 * q + 1]!, positions[3 * q + 2]!);
    }
  });
  return { positions: Float32Array.from(points), indices: Uint32Array.from(list), edge: Float32Array.from(edge) };
}

/** Between the triangles of the file and those that were repainted, simplified or repaired. No sign of base64. */
const MADE = '~';

/** For each number, whether most of the skin that has it is chosen, as runs of "not" and "yes". */
function packRuns({ positions, indices, source }: Part, chosen: Uint8Array, idOf: (source: number) => number): string {
  const share = new Float64Array(source.reduce((m, s) => Math.max(m, idOf(s)), -1) + 1);
  source.forEach((s, t) => { const i = idOf(s); if (i >= 0) share[i]! += (chosen[t] ? 1 : -1) * Math.max(1e-12, triangleArea(positions, indices, t)); });
  return packBits(share.length, (i) => share[i]! > 0);
}
/** Yes or no for each number, as runs of "not" and "yes". */
export function packBits(n: number, on: (i: number) => boolean): string {
  const bytes: number[] = [];
  let run = 0, yes = false;
  const put = (): void => {
    for (; run > 127; run = Math.floor(run / 128)) bytes.push((run & 127) | 128);
    bytes.push(run);
    run = 0;
  };
  for (let i = 0; i < n; i++) {
    if (on(i) !== yes) {
      put();
      yes = !yes;
    }
    run++;
  }
  if (yes) put();
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.slice(i, i + 8192));
  return btoa(text);
}
export function unpackRuns(text: string, most: number): Uint8Array {
  let raw: string;
  try {
    raw = atob(text);
  } catch {
    throw new MeshError('bad-pick', 'What was chosen for this cut cannot be read.');
  }
  const on = new Uint8Array(most);
  let at = 0, run = 0, by = 1, yes = false;
  for (let i = 0; i < raw.length; i++) {
    const b = raw.charCodeAt(i);
    run += (b & 127) * by;
    by *= 128;
    if (b & 128) continue;
    if (yes) on.fill(1, Math.min(at, most), Math.min(at + run, most));
    at += run;
    run = 0;
    by = 1;
    yes = !yes;
  }
  return on;
}

/**
 * A choice as text: which triangles of the original model, as runs of "not" and "yes". These numbers belong to the file, so they mean the same
 * after it is opened again. Of a triangle that earlier cuts divided, the larger share decides. Use what `unpackChoice` gives for the cut itself,
 * or the cut made again later could be another one.
 */
export function packChoice(part: Part, chosen: Uint8Array): string {
  const file = packRuns(part, chosen, (s) => s);
  // Triangles that were made have no number of their own, but look like one that has (`likeOf`). On a model made ready they are most of a
  // claw, and guessed from their neighbours the cut would be given another claw than was chosen (CX-62).
  const made = part.source.some((s) => s < -1) ? packRuns(part, chosen, likeOf) : '';
  return made || (file && part.source.some((s) => s < -1)) ? `${file}${MADE}${made}` : file;
}

/** How much skin of a part is chosen, and how much it has, mm2. Faces that a repair made are skin too, only those of a cut are none: of a joined plate and cake they were nearly all there is. */
export function chosenSkin({ positions, indices, source }: Part, on: Uint8Array): { chosen: number; all: number } {
  let chosen = 0, all = 0;
  source.forEach((s, t) => { if (s === -1) return; const mm2 = triangleArea(positions, indices, t); all += mm2; if (on[t]) chosen += mm2; });
  return { chosen, all };
}

/** The triangles of a part that belong to a kept choice. Faces made by earlier cuts go with the skin nearest to them. */
export function unpackChoice({ indices, positions, source }: Part, text: string, neighbours?: Int32Array): Uint8Array {
  const most = source.reduce((m, s) => Math.max(m, s, likeOf(s)), -1) + 1, [file, made] = text.split(MADE) as [string, string?], on = unpackRuns(file, most), like = made === undefined ? null : unpackRuns(made, most);
  // Of a choice kept without them, those that were made go with their neighbours too, as they did then.
  const known = (s: number): boolean => s >= 0 || (!!like && s < -1), out = Uint8Array.from(source, (s) => (s >= 0 ? on[s]! : known(s) ? like![likeOf(s)]! : 0));
  if (source.every(known)) return out;
  // From the rim of each cut face inwards, ring by ring.
  const near = neighbours ?? neighboursOf(indices, positions.length / 3), done = Uint8Array.from(source, (s) => Number(known(s)));
  let ring: number[] = [];
  done.forEach((d, t) => { if (d) ring.push(t); });
  while (ring.length) {
    const next: number[] = [];
    for (const t of ring) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || done[o]) continue;
      done[o] = 1;
      out[o] = out[t]!;
      next.push(o);
    }
    ring = next;
  }
  return out;
}

/** The way an object comes out: away from where it was joined, as a direction of length 1, or null when its skin faces every way alike. */
export function wayOut({ positions: p, indices: x, source }: Part): Vec3 | null {
  const sum: Vec3 = [0, 0, 0];
  let all = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t] === -1) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) sum[k]! += n[k]!;
    all += Math.hypot(...n);
  }
  const l = Math.hypot(...sum);
  return l > 0.02 * all ? (sum.map((v) => v / l) as Vec3) : null;
}

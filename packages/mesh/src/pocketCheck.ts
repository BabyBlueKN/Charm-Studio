/**
 * The check before printing, for the pockets of magnets (CX-47): read from the finished parts, with their peg holes and the rooms inside,
 * which are made after the pockets. Changes nothing. An estimate along rays, not a slicer.
 *
 * - Wall: from the middle of a pocket outward all round, and through its bottom, to where the material behind it ends.
 * - Roof: a pocket that opens downward as the part is printed has a level roof, printed in the air from edge to edge. One that opens to
 *   the side is a lying hole: only the top of its round wall is level enough to count.
 */
import type { Magnet, MagnetJoint, Pocket } from './magnets';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface PocketCheckSizes {
  /** Material that has to stay round and behind a pocket, mm. */
  wallMm: number;
  /** The widest level roof that prints without support, mm, and how near to level counts, degrees. */
  roof: { mostMm: number; levelDeg: number };
}
export interface PocketFinding {
  kind: 'pocket-wall' | 'pocket-roof';
  part: number;
  /** The part on the other side of the joint. */
  other: number;
  magnet: Magnet;
  /** Wall: how thin it is. Roof: how wide. Mm. */
  mm: number;
  areaMm2: number;
  /** The mouth of the pocket, as triangles, and its middle. */
  face: { positions: Float32Array; indices: Uint32Array };
  centre: Vec3;
  /** Where to look at it from: into the pocket. */
  look: Vec3;
}

/** A wall may be this much thinner than asked: the flat sides of a pocket, rounding. */
const OFF_MM = 0.05;
const ROUND = 32, HEIGHTS = [0.3, 0.55, 0.8, 0.97];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** `down`: which way of the part lies on the plate, as it is printed. `joints`: as `connectParts` gives them. */
export function checkPockets(parts: readonly { mesh: TriMesh; down: Vec3 }[], joints: readonly Pick<MagnetJoint, 'pairs'>[], { wallMm, roof }: PocketCheckSizes): PocketFinding[] {
  const trees = new Map<number, TriTree>(), out: PocketFinding[] = [];
  const tree = (i: number): TriTree => { if (!trees.has(i)) trees.set(i, new TriTree(parts[i]!.mesh.positions, parts[i]!.mesh.indices)); return trees.get(i)!; };
  for (const { pairs } of joints) for (const { magnet, pockets } of pairs) pockets.forEach((p, k) => {
    const other = pockets[1 - k]!.part, found = (kind: PocketFinding['kind'], mm: number): void => { out.push({ kind, part: p.part, other, magnet, mm, ...mouthOf(p) }); };
    const thin = thinnest(tree(p.part), p, wallMm);
    if (thin < wallMm - OFF_MM) found('pocket-wall', thin);
    const upward = -dot(p.way, parts[p.part]!.down), wide = upward > Math.cos((roof.levelDeg * Math.PI) / 180) ? p.diameterMm : upward > -0.5 ? p.diameterMm * Math.sin((roof.levelDeg * Math.PI) / 180) : 0;
    if (wide > roof.mostMm) found('pocket-roof', wide);
  });
  return out;
}

/**
 * Where a joint with magnets keeps less wall than asked: the thinnest place and the part it is in, for each joint; null where every wall is
 * thick enough. Read from the finished parts as in the check, but only from what lies near the pockets, so that it is quick.
 */
export function thinWalls(parts: readonly TriMesh[], joints: readonly Pick<MagnetJoint, 'pairs'>[], wallMm: number, beforeHollow?: readonly TriMesh[]): ({ part: number; mm: number; thinBefore?: true } | null)[] {
  return joints.map(({ pairs }) => {
    const pockets = pairs.flatMap((p) => p.pockets);
    const measure = (mesh: TriMesh, p: Pocket) => thinnest(nearby(mesh, p.at, p.depthMm + p.diameterMm / 2 + wallMm + 1.5), p, wallMm);
    let least: { part: number; mm: number } | null = null;
    for (const p of pockets) {
      const mm = measure(parts[p.part]!, p);
      if (mm < (least?.mm ?? wallMm - OFF_MM)) least = { part: p.part, mm };
    }
    if (!least || !beforeHollow) return least;
    // A thicker shell cannot fix a pocket already too close to the outside.
    const { part } = least, solid = beforeHollow[part]!;
    return solid === parts[part] || pockets.some((p) => p.part === part && measure(solid, p) < wallMm - OFF_MM)
      ? { ...least, thinBefore: true as const } : least;
  });
}
/** The triangles whose box comes within `reach` of a point. */
function nearby({ positions: p, indices: x }: TriMesh, at: Vec3, reach: number): TriTree {
  const kept: number[] = [];
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!];
    if ([0, 1, 2].every((k) => Math.min(p[a + k]!, p[b + k]!, p[c + k]!) <= at[k]! + reach && Math.max(p[a + k]!, p[b + k]!, p[c + k]!) >= at[k]! - reach)) kept.push(x[t]!, x[t + 1]!, x[t + 2]!);
  }
  return new TriTree(p, Uint32Array.from(kept));
}

const acrossOf = (way: Vec3): [Vec3, Vec3] => { const u = cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), l = Math.hypot(...u), side: Vec3 = [u[0] / l, u[1] / l, u[2] / l]; return [side, cross(way, side)]; };
function mouthOf({ at, way, diameterMm }: Pocket): Pick<PocketFinding, 'areaMm2' | 'face' | 'centre' | 'look'> {
  const [u, v] = acrossOf(way), rim = Array.from({ length: ROUND }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / ROUND; return along(along(at, u, (diameterMm / 2) * Math.cos(a)), v, (diameterMm / 2) * Math.sin(a)); });
  return {
    areaMm2: (Math.PI * diameterMm ** 2) / 4, centre: at, look: [-way[0], -way[1], -way[2]],
    // Seen from outside, against the way into the part.
    face: { positions: Float32Array.from([at, ...rim].flat()), indices: Uint32Array.from(rim.flatMap((_, i) => [0, 1 + ((i + 1) % ROUND), 1 + i])) },
  };
}
/** The least material round and behind a pocket, up to `enough`. */
function thinnest(tree: TriTree, { at, way, diameterMm, depthMm }: Pocket, enough: number): number {
  const [u, v] = acrossOf(way), radius = diameterMm / 2;
  let least = enough;
  // From inside the pocket: into the material at its wall, and out of it again.
  const wall = (from: Vec3, to: Vec3, first: number): void => {
    let enter = Infinity;
    const leave: number[] = [];
    tree.ray(from, to, (_, d, side) => { if (side < 0) enter = Math.min(enter, d); else leave.push(d); }, first + enough + 1);
    // No wall there at all: the pocket is open to something else.
    if (enter > first + 0.1) { least = 0; return; }
    for (const d of leave) if (d > enter) least = Math.min(least, d - enter);
  };
  for (let i = 0; i < ROUND; i++) {
    const a = (2 * Math.PI * (i + 0.5)) / ROUND, to = along(along([0, 0, 0], u, Math.cos(a)), v, Math.sin(a));
    for (const h of HEIGHTS) wall(along(at, way, h * depthMm), to, radius);
    for (const r of [0.45, 0.9]) wall(along(along(at, way, 0.5 * depthMm), to, r * radius), way, 0.5 * depthMm);
  }
  return Math.max(0, least);
}

/**
 * The tapered seat of an eye for a large area of colour, a belly or the strip under a tail (cleanup 12; owner, 2026-12-23: "I would taper
 * the cut for the belly parts, similar on how the eyes are cut"). Such an area bends round the body, so that no wall goes straight back
 * from all of its edge: behind its edge the cut narrows inward to one flat back instead, as behind any line (`cutAlongLoop`). The
 * area prints face up on that back, and its hole is wider and deeper by the room of the connectors, but for the edge at the surface.
 */
import { cutAlongLoop, type CurveCut, type CurveCutSizes } from './curveCut';
import { isFatal, type Engine } from './engine';
import { outlineOf, type InlayCut } from './inlay';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface LargeSeatSizes extends CurveCutSizes {
  /** How far the wall leans in, degrees from upright, and how far the back lies behind the lowest point of the edge, mm: tried in turn, what has more room at the back first. */
  walls: readonly { deg: number; marginMm: number }[];
  /** It has to face one way by this share of its area: a limb, which faces all round, is no such area. */
  facesShare: number;
  /** How much skin that was not chosen may come with it, and how much of what was chosen may stay, each as a share of the area chosen. */
  mostAstray: number;
  /** Where the edge turns by more than `deg` within `mm` to both sides it has a corner, and the cut goes exactly to it (cleanup 13). Missing: in even steps all round, which cut a corner off. */
  corner?: { deg: number; mm: number };
}

/**
 * A choice without the faces of earlier cuts that lie beside it, such as the hole of a belly beside the strip that goes on from it: they
 * belong to the body. A face that chosen skin goes all round, the hole of an eye in a head, is part of the choice.
 */
export function onSkin({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }, chosen: Uint8Array): Uint8Array {
  const near = neighboursOf(x, p.length / 3), out = chosen.slice(), seen = new Uint8Array(chosen.length);
  source.forEach((s, first) => {
    if (s !== -1 || seen[first]) return;
    const face = [first];
    let mine = false, others = false;
    seen[first] = 1;
    for (let i = 0; i < face.length; i++) for (let k = 0; k < 3; k++) {
      const o = near[3 * face[i]! + k]!;
      if (o < 0) continue;
      if (source[o] !== -1) { if (chosen[o]) mine = true; else others = true; }
      else if (!seen[o]) { seen[o] = 1; face.push(o); }
    }
    for (const t of face) out[t] = mine && !others ? 1 : 0;
  });
  return out;
}

/** Where the edge runs along the face of an earlier cut, the line goes this far past it, mm: nothing of the body is left standing there as a hair. */
const PAST_MM = 0.4;
/** The edge of what is chosen, run out past the faces of earlier cuts. */
function lineOf(mesh: TriMesh & { source: Int32Array }, chosen: Uint8Array): Vec3[] | null {
  const { positions: p, indices: x, source } = mesh, ring = outlineOf(mesh, chosen), near = neighboursOf(x, p.length / 3), out = new Map<string, Vec3>();
  const at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  chosen.forEach((v, t) => {
    if (!v || source[t] === -1) return;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || chosen[o] || source[o] !== -1) continue;
      // Away from the triangle, square to this side of it and along the skin.
      const a = at(x[3 * t + k]!), b = at(x[3 * t + ((k + 1) % 3)]!), c = at(x[3 * t + ((k + 2) % 3)]!), e: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const f = (e[0] * g[0] + e[1] * g[1] + e[2] * g[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 || 1), away: Vec3 = [f * e[0] - g[0], f * e[1] - g[1], f * e[2] - g[2]], l = Math.hypot(...away) || 1, weight = Math.hypot(...e) / l;
      for (const q of [a, b]) { const was = out.get(String(q)) ?? [0, 0, 0]; out.set(String(q), was.map((w, i) => w + weight * away[i]!) as Vec3); }
    }
  });
  return ring && ring.map((q) => { const w = out.get(String(q)), l = w && Math.hypot(...w); return w && l ? (q.map((v, i) => v + (PAST_MM * w[i]!) / l) as Vec3) : q; });
}

/** The corners of a closed line, by their places in it: where it turns by more than `deg` between what lies up to `mm` before and behind, each at the sharpest place of its turn. */
export function cornersOf(line: readonly Vec3[], { deg, mm }: { deg: number; mm: number }): number[] {
  const n = line.length, far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  /** The point `mm` on along the line from one of its points. */
  const on = (i: number, step: 1 | -1): Vec3 => {
    let left = mm, j = i;
    for (let k = 0; k < n; k++) {
      const a = line[j]!, b = line[(j + step + n) % n]!, l = far(a, b);
      if (l >= left) return a.map((v, c) => v + (left / l) * (b[c]! - v)) as Vec3;
      left -= l;
      j = (j + step + n) % n;
    }
    return line[j]!;
  };
  const turn = line.map((q, i) => { const a = on(i, -1), b = on(i, 1), u = q.map((v, k) => v - a[k]!) as Vec3, w = b.map((v, k) => v - q[k]!) as Vec3; return (Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (Math.hypot(...u) * Math.hypot(...w) || 1)))) * 180) / Math.PI; });
  const out: number[] = [];
  for (const i of [...turn.keys()].filter((k) => turn[k]! > deg).sort((a, b) => turn[b]! - turn[a]! || a - b)) if (out.every((o) => far(line[o]!, line[i]!) > mm)) out.push(i);
  return out.sort((a, b) => a - b);
}

/** Cuts what is chosen out with a tapered seat, its edge exactly as it is: made even before (`evenSeam`). Throws when it cannot be cut so. */
export function cutLargeSeat(engine: Engine, mesh: TriMesh & { source: Int32Array }, choice: Uint8Array, sizes: LargeSeatSizes): InlayCut {
  const { positions: p, indices: x } = mesh, sum: Vec3 = [0, 0, 0], chosen = onSkin(mesh, choice);
  let all = 0;
  chosen.forEach((v, t) => {
    if (!v) return;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) sum[k]! += n[k]! / 2;
    all += Math.hypot(...n) / 2;
  });
  const ring = all > 0 && Math.hypot(...sum) >= sizes.facesShare * all ? lineOf(mesh, chosen) : null;
  if (!ring) throw new MeshError('bad-pick', 'What was chosen faces every way: it has no one way out for a tapered seat.');
  // Cut with its own triangles as the names of its skin, so that what came with it can be counted.
  const named = Int32Array.from(mesh.source, (s, t) => (s === -1 ? -1 : t)), tries: MeshError[] = [];
  let cut: CurveCut | null = null;
  const corners = sizes.corner ? cornersOf(ring, sizes.corner) : [];
  for (const { deg, marginMm } of sizes.walls) {
    try {
      cut = cutAlongLoop(engine, { ...mesh, source: named } as TriMesh, ring, { ...sizes, wallDeg: deg, marginMm }, sum, false, null, null, null, corners.length ? { corners } : null);
      break;
    } catch (e) {
      if (!(e instanceof MeshError) || isFatal(e)) throw e;
      tries.push(e);
    }
  }
  if (!cut) throw tries[0] ?? new MeshError('cut-failed', 'No wall was asked for.');
  const [piece, rest] = cut.parts;
  let kept = 0, others = 0;
  piece.mesh.source.forEach((s, t) => { if (s >= 0) { const a = triangleArea(piece.mesh.positions, piece.mesh.indices, t); if (chosen[s]) kept += a; else others += a; } });
  if (others > sizes.mostAstray * all || all - kept > sizes.mostAstray * all) throw new MeshError('cut-failed', 'Along its edge, skin that was not chosen would come with it, or some of what was chosen would stay.');
  const back = (m: TriMesh & { source: Int32Array }): TriMesh & { source: Int32Array } => ({ ...m, source: m.source.map((s) => (s < 0 ? -1 : mesh.source[s]!)) });
  return {
    parts: [{ mesh: back(piece.mesh), volumeMm3: piece.volumeMm3, chosen: true }, { mesh: back(rest.mesh), volumeMm3: rest.volumeMm3, chosen: false }],
    gates: cut.gates, blocked: false, way: cut.down.map((v) => -v) as Vec3, areaMm2: cut.floorMm2, depthMm: cut.depthMm, share: Math.min(1, cut.floorMm2 / all),
  };
}

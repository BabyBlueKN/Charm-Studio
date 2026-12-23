/** Where things are on a figure: which way it faces, its left and right, and what its areas of colour are (eyes, a mouth). Plain functions, without the worker around them. */
import { sideOf, triangleArea, type PartCandidate, type TriMesh, type Vec3 } from '@charm-studio/mesh';

type Mesh = TriMesh;

/** Which way a figure faces (in the ground plane, z up) and the middle of its body: left and right are as it sees them (`sideOf`). */
export interface Frame { front: Vec3; centre: Vec3 }
export function limbName(kind: string, tip: Vec3, frame: Frame): string {
  const side = sideOf(tip, frame.centre, frame.front);
  return kind === 'arm' ? `${side} arm` : kind === 'leg' ? `${side} leg` : kind === 'ear' ? `${side} ear` : kind === 'head' ? 'Head' : kind === 'tail' ? 'Tail' : 'Part';
}
/** Of each area: the middle of its skin, the way it faces (its triangles added up, not of length 1) and its area. */
export function areaFacts(mesh: Mesh, areas: readonly { triangles: Uint8Array }[]): { mid: Vec3; n: Vec3; area: number }[] {
  return areas.map((c) => {
    const mid: Vec3 = [0, 0, 0], n: Vec3 = [0, 0, 0], p = mesh.positions;
    let area = 0;
    c.triangles.forEach((v, t) => {
      if (!v) return;
      const a = 3 * mesh.indices[3 * t]!, b = 3 * mesh.indices[3 * t + 1]!, d = 3 * mesh.indices[3 * t + 2]!, w = triangleArea(p, mesh.indices, t);
      area += w;
      for (let k = 0; k < 3; k++) mid[k]! += (w * (p[a + k]! + p[b + k]! + p[d + k]!)) / 3;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
      n[0] += uy * vz - uz * vy;
      n[1] += uz * vx - ux * vz;
      n[2] += ux * vy - uy * vx;
    });
    return { mid: mid.map((v) => v / (area || 1)) as Vec3, n, area };
  });
}
const heightOf = (mesh: Mesh): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) [lo, hi] = [Math.min(lo, mesh.positions[i]!), Math.max(hi, mesh.positions[i]!)];
  return [lo, hi - lo];
};
/**
 * The way a figure faces, from its eyes: two alike small areas side by side in its upper half that face the same way, sideways, across
 * the line between them. The best such pair, or undefined (then the shape decides, `findLimbs`).
 */
export function frontFromEyes(mesh: Mesh, areas: readonly { triangles: Uint8Array }[], total: number): Vec3 | undefined {
  const facts = areaFacts(mesh, areas), [zLo, tall] = heightOf(mesh);
  let best: { front: Vec3; across: number } | undefined;
  for (let i = 0; i < facts.length; i++) for (let j = i + 1; j < facts.length; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (Math.max(a.area, b.area) > 1.6 * Math.min(a.area, b.area) || a.area + b.area > 0.08 * total || Math.abs(a.mid[2] - b.mid[2]) > 0.1 * tall || Math.min(a.mid[2], b.mid[2]) < zLo + tall / 2) continue;
    const ua = Math.hypot(...a.n) || 1, ub = Math.hypot(...b.n) || 1, w: Vec3 = [a.n[0] / ua + b.n[0] / ub, a.n[1] / ua + b.n[1] / ub, 0], flat = Math.hypot(w[0], w[1]);
    // Both face sideways the same way, not up or down, and the line between them goes across that way.
    if (flat < 1 || (a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2]) / (ua * ub) < 0.3) continue;
    const front: Vec3 = [w[0] / flat, w[1] / flat, 0], d = [b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]], dl = Math.hypot(d[0]!, d[1]!) || 1, across = Math.abs((d[0]! * front[0] + d[1]! * front[1]) / dl);
    if (across < 0.35 && (!best || across < best.across)) best = { front, across };
  }
  return best?.front;
}
/** Names areas of colour by where they are on the figure (`frame`): two alike, side by side on the front of the upper half, are the eyes. */
export function nameAreas(mesh: Mesh, areas: PartCandidate[], frame: Frame): void {
  const [zLo, tall] = heightOf(mesh), F = frame.front, L: Vec3 = [-F[1], F[0], 0], c = frame.centre;
  // Across (to the figure's left) and forward from the middle of its body.
  const facts = areaFacts(mesh, areas).map(({ mid, n, area }) => {
    const r = [mid[0] - c[0], mid[1] - c[1]];
    return { mid, area, x: r[0]! * L[0] + r[1]! * L[1], y: r[0]! * F[0] + r[1]! * F[1], front: n[0] * F[0] + n[1] * F[1] > 0.5 * Math.hypot(...n) };
  });
  const named = new Set<number>(areas.flatMap((a, i) => (a.name ? [i] : [])));
  let k = 0;
  // Two alike areas mirrored left and right are a pair; on the front of the upper half, they are the eyes.
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (named.has(i) || named.has(j) || a.front !== b.front) continue;
    if (Math.max(a.area, b.area) > 1.6 * Math.min(a.area, b.area) || Math.abs(a.x + b.x) > 0.15 * Math.abs(a.x - b.x) || Math.abs(a.mid[2] - b.mid[2]) > 0.1 * tall || Math.abs(a.y - b.y) > 0.1 * tall) continue;
    const eyes = a.front && a.mid[2] > zLo + tall / 2 && b.mid[2] > zLo + tall / 2, n = ++k;
    areas[i]!.name = eyes ? (a.x > 0 ? 'Left eye' : 'Right eye') : `Area ${n}, ${a.x > 0 ? 'left' : 'right'}`;
    areas[j]!.name = eyes ? (b.x > 0 ? 'Left eye' : 'Right eye') : `Area ${n}, ${b.x > 0 ? 'left' : 'right'}`;
    areas[i]!.pair = areas[j]!.pair = `area ${n}`;
    named.add(i).add(j);
  }
  // A small area alone in the middle of the front of the upper half, below the eyes, is the mouth.
  let skin = 0;
  for (let t = 0; t < mesh.indices.length / 3; t++) skin += triangleArea(mesh.positions, mesh.indices, t);
  const most = Math.max(0.08 * facts.reduce((n, f) => n + f.area, 0), 0.03 * skin), wide = Math.max(...facts.map((f) => Math.abs(f.x))) || 1;
  const eyeZ = areas.flatMap((a, i) => (a.name?.endsWith(' eye') ? [facts[i]!.mid[2]] : []));
  let mouth = -1;
  facts.forEach((f, i) => {
    if (named.has(i) || !f.front || f.mid[2] < zLo + tall / 2 || Math.abs(f.x) > 0.15 * wide || f.area > most) return;
    if (eyeZ.length && f.mid[2] > Math.min(...eyeZ)) return;
    if (mouth < 0 || f.area > facts[mouth]!.area) mouth = i;
  });
  if (mouth >= 0) { areas[mouth]!.name = 'Mouth'; named.add(mouth); }
  // On a figure whose body stays in one piece: a large one in the middle of the front, below the middle, is the belly, and what it goes on as under the body its underside.
  const belly = facts.findIndex((f, i) => !named.has(i) && areas[i]!.own && f.front && f.area > 0.03 * skin && f.mid[2] < zLo + 0.6 * tall && Math.abs(f.x) < 0.1 * tall);
  if (belly >= 0) {
    areas[belly]!.name = 'Belly';
    named.add(belly);
    const under = areas.findIndex((a, i) => !named.has(i) && a.whole !== undefined && a.whole === areas[belly]!.whole);
    if (under >= 0) { areas[under]!.name = 'Underside'; named.add(under); }
  }
  areas.forEach((a, i) => { if (!named.has(i)) a.name = `Area ${++k}`; });
}

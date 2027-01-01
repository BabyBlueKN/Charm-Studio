/**
 * The edge of an area of the skin as one closed line to cut along: round a limb where it goes into a shell, or round a shell along its rim.
 *
 * The edge runs along the sides of triangles, in small zigzags; it is followed in even steps and evened out over a few millimetres, so
 * that the cut face behind it has no crease at every corner. Where the edge runs along something that comes off before (`open`: a limb
 * that sits on the rim of a shell), it goes straight across from where it meets that to where it leaves it: the skin there is gone by
 * the time of the cut, and what is left is the hollow the limb sat in.
 */
import { neighboursOf } from './regions';
import { planeOf } from './seam';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface EdgeLoopSizes {
  /** The line is followed in steps of this length, mm. */
  stepMm: number;
  /** It is evened out over this length along itself, mm: zigzags along triangles shorter than this are gone, the line itself stays. */
  evenMm: number;
  /**
   * The line lies this far outside the edge of the area, on the skin around it, mm; under 0, inside it. A piece whose skin stands
   * upright at its edge, or leans out over it, only comes off whole when the cut begins a little outside it.
   */
  outMm: number;
  /** How the skin of the piece faces at the line is read from its triangles within this far of it, mm. */
  bandMm: number;
  /** Skin of the piece that faces the way it comes off by less than this, as a cosine, leans out over the line: 0 is skin seen from the side. */
  away: number;
}

export interface EdgeLoop {
  points: Vec3[];
  lengthMm: number;
  /** Of that, straight across what comes off before, mm. */
  acrossMm: number;
  /** How far the line lies from the edge it was made from, at most, mm; not counted where it goes straight across. */
  offMm: number;
  /** 1 for each point that lies straight across what comes off before. */
  across: Uint8Array;
}

/**
 * The longest closed edge of the triangles marked in `on`, evened out; null when they have no edge, or only one too short to cut along.
 * `gone`: 1 for each triangle that is cut off before, which `on` never takes any of; of those, `hollow` marks what leaves a hollow
 * behind (a limb cut along its own edge), which the line goes straight across. Along the flat face that another cut leaves it follows
 * the edge as it is: that edge is still there.
 */
export function edgeLoop(mesh: TriMesh, on: Uint8Array, sizes: EdgeLoopSizes, gone: Uint8Array | null = null, hollow: Uint8Array | null = gone, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): EdgeLoop | null {
  const longest = ringsOf(mesh, on, sizes, gone, hollow, near)[0];
  return longest ? lineAlong(mesh, longest, sizes) : null;
}

/** The same where earlier cuts left faces (`gone`): the longest closed edge that lies on skin somewhere. The rim of such a face can be longer and is no edge to cut along. */
export function edgeLoopOnSkin(mesh: TriMesh, on: Uint8Array, sizes: EdgeLoopSizes, gone: Uint8Array | null, near: Int32Array): EdgeLoop | null {
  const longest = ringsOf(mesh, on, sizes, gone, gone, near).find((r) => r.gone.some((v) => !v));
  return longest ? lineAlong(mesh, longest, sizes) : null;
}

/**
 * Every closed edge of the triangles marked in `on`, evened out, the longest first: a tail without the flame it ends in has two. One too
 * short to cut along is left out.
 */
export function edgeLoops(mesh: TriMesh, on: Uint8Array, sizes: EdgeLoopSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): EdgeLoop[] {
  return ringsOf(mesh, on, sizes, null, null, near).filter((ring) => ring.length > 2 * sizes.evenMm).flatMap((ring) => lineAlong(mesh, ring, sizes) ?? []);
}

/** A closed edge along the sides of triangles: its corners in order, whether the side from each one lies along what comes off before, and its length, mm. */
interface Ring { ring: number[]; gone: boolean[]; length: number }

/** The closed edges of an area, the longest first. */
function ringsOf(mesh: TriMesh, on: Uint8Array, sizes: EdgeLoopSizes, gone: Uint8Array | null, open: Uint8Array | null, near: Int32Array): Ring[] {
  const { positions: p, indices: x } = mesh, n = x.length / 3, area = sizes.outMm ? grown(mesh, on, sizes.outMm, near, gone) : on, mine = (t: number): boolean => !!area[t] && !gone?.[t];
  // Each side of the edge, from its first corner to its second with the area on the left; and whether what lies beyond comes off before.
  const next = new Map<number, { to: number; gone: boolean }[]>();
  for (let t = 0; t < n; t++) {
    if (!mine(t)) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && mine(o)) continue;
      const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
      next.set(a, [...(next.get(a) ?? []), { to: b, gone: o >= 0 && !!open?.[o] }]);
    }
  }
  const far = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!), rings: Ring[] = [];
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const ring: number[] = [], gone: boolean[] = [];
      let v = start, length = 0;
      for (;;) {
        const out = next.get(v);
        if (!out?.length) break;
        const side = out.pop()!;
        ring.push(v);
        gone.push(side.gone);
        length += far(v, side.to);
        v = side.to;
        if (v === start) break;
      }
      if (v === start) rings.push({ ring, gone, length });
    }
  }
  return rings.sort((a, b) => b.length - a.length);
}

/** The line along one closed edge, in even steps and evened out; null when it is too short to cut along. */
function lineAlong({ positions: p }: TriMesh, { ring, gone }: Ring, sizes: EdgeLoopSizes): EdgeLoop | null {
  const at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], far = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (ring.length < 6) return null;
  // Straight across what comes off before: of each run of such sides only its two ends are kept.
  const m = ring.length, corners: Vec3[] = [], straight: boolean[] = [];
  for (let i = 0; i < m; i++) {
    const before = gone[(i - 1 + m) % m]!, after = gone[i]!;
    if (before && after) continue;
    corners.push(at(ring[i]!));
    straight.push(after);
  }
  if (corners.length < 6) return null;
  // In even steps.
  const c = corners.length, along = [0];
  for (let i = 0; i < c; i++) along.push(along[i]! + far(corners[i]!, corners[(i + 1) % c]!));
  const all = along[c]!, count = Math.max(12, Math.round(all / Math.max(0.05, sizes.stepMm)));
  let points: Vec3[] = [], acrossMm = 0;
  const across: boolean[] = [];
  for (let i = 0; i < c; i++) if (straight[i]) acrossMm += along[i + 1]! - along[i]!;
  for (let k = 0, i = 0; k < count; k++) {
    const s = (k * all) / count;
    while (along[i + 1]! < s) i++;
    const f = (s - along[i]!) / (along[i + 1]! - along[i]! || 1), a = corners[i]!, b = corners[(i + 1) % c]!;
    points.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]);
    across.push(straight[i]!);
  }
  // Evened out: the mean of what lies within half that length either way, twice.
  const raw = points, reach = Math.max(0, Math.round(sizes.evenMm / 2 / (all / count)));
  for (let round = 0; round < 2 && reach > 0; round++) {
    const from = points;
    points = from.map((_, i): Vec3 => {
      const sum: Vec3 = [0, 0, 0];
      for (let j = -reach; j <= reach; j++) { const q = from[(i + j + count * (reach + 1)) % count]!; sum[0] += q[0]; sum[1] += q[1]; sum[2] += q[2]; }
      return [sum[0] / (2 * reach + 1), sum[1] / (2 * reach + 1), sum[2] / (2 * reach + 1)];
    });
  }
  let offMm = 0, lengthMm = 0;
  points.forEach((q, i) => {
    lengthMm += far(q, points[(i + 1) % count]!);
    if (across[i]) return;
    // From the line as it was: the nearest of the stretches around this point.
    let least = Infinity;
    for (let j = -2 * reach - 1; j <= 2 * reach; j++) {
      const a = raw[(i + j + count * (2 * reach + 2)) % count]!, b = raw[(i + j + 1 + count * (2 * reach + 2)) % count]!, d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const f = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1)));
      least = Math.min(least, far(q, [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]]));
    }
    offMm = Math.max(offMm, least);
  });
  return { points, lengthMm, acrossMm, offMm, across: Uint8Array.from(across, Number) };
}

export interface LoopWay {
  /** The way the piece comes off, length 1: straight off the plane the line lies nearest to. The flat floor of the cut lies across it. */
  way: Vec3;
  /**
   * How much of the line the skin of the piece leans out over, facing away from `way` by more than `away`: 0 to 1. A little of it
   * still comes free, as the cut begins a little outside the edge; along much of it the piece is held behind its own edge.
   */
  awayShare: number;
}

/**
 * The way a piece comes off along its edge, and whether it can: seen from that way its skin has to face the eye along the line.
 * `piece`: 1 for each triangle of the piece; `toward`: roughly where it comes off to.
 */
export function wayOffLoop(mesh: TriMesh, loop: Pick<EdgeLoop, 'points' | 'across'>, piece: Uint8Array, toward: Vec3, sizes: Pick<EdgeLoopSizes, 'bandMm' | 'away'>, tree = new TriTree(mesh.positions, mesh.indices)): LoopWay {
  const { positions: p, indices: x } = mesh, r = sizes.bandMm, dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let way = planeOf(loop.points).plane.normal;
  const length = Math.hypot(...way) || 1, turn = dot(way, toward) < 0 ? -1 : 1;
  way = way.map((v) => (turn * v) / length) as Vec3;
  let seen = 0, away = 0;
  loop.points.forEach((q, i) => {
    if (loop.across[i]) return;
    // How the skin of the piece faces here: its triangles within reach, each by its area.
    const sum: Vec3 = [0, 0, 0];
    tree.query(q[0] - r, q[1] - r, q[2] - r, q[0] + r, q[1] + r, q[2] + r, (t) => {
      if (!piece[t]) return;
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
      if (Math.hypot((p[a]! + p[b]! + p[c]!) / 3 - q[0], (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3 - q[1], (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3 - q[2]) > r) return;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      sum[0] += uy * vz - uz * vy;
      sum[1] += uz * vx - ux * vz;
      sum[2] += ux * vy - uy * vx;
    });
    const l = Math.hypot(...sum);
    if (!(l > 1e-9)) return;
    seen++;
    if (dot(sum, way) / l < sizes.away) away++;
  });
  return { way, awayShare: seen ? away / seen : 0 };
}

/** The area with all that lies within `mm` of its edge on the skin around it; under 0, without what lies that near its edge inside it. From middle to middle of the triangles. Never from or into `gone`. */
export function grown({ positions: p, indices: x }: TriMesh, on: Uint8Array, mm: number, near: Int32Array, gone: Uint8Array | null): Uint8Array {
  const n = x.length / 3, inside = mm < 0 ? 0 : 1, reach = Math.abs(mm), out = on.slice(), far = new Float32Array(n).fill(Infinity);
  const mid = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const apart = (a: number, b: number): number => Math.hypot(mid(a, 0) - mid(b, 0), mid(a, 1) - mid(b, 1), mid(a, 2) - mid(b, 2));
  // From the triangles at the edge outward (or inward), nearest first; the ways are short, so a plain list does.
  let todo: number[] = [];
  for (let t = 0; t < n; t++) {
    // Not from what comes off before: the edge along it stays where it is, to be gone straight across.
    if (!!on[t] !== !!inside || gone?.[t]) continue;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || !!on[o] === !!inside || gone?.[o]) continue;
      const d = apart(t, o) / 2;
      if (d < far[o]!) { far[o] = d; todo.push(o); }
    }
  }
  while (todo.length) {
    const next: number[] = [];
    for (const t of todo) {
      if (far[t]! > reach) continue;
      out[t] = inside;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || !!on[o] === !!inside || gone?.[o]) continue;
        const d = far[t]! + apart(t, o);
        if (d < far[o]! && d <= reach) { far[o] = d; next.push(o); }
      }
    }
    todo = next;
  }
  return out;
}

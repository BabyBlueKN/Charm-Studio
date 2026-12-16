/**
 * The DuoLock's share of a stamp and its cutter (R23.5 §3): the receiver grooves in the stamp's rear
 * face, and the ears, parking pads and through-holes on the cutter. Both lie as printed, rear /
 * pressing face at z = 0, in the same plan coordinates. Sites come from `placeLocks`.
 *
 * Stamps and cutters are closed shells of planar faces until something needs the B-rep, so the locks
 * are worked into those faces: only the few faces around a site change, every other face is passed on
 * as it is. OCCT booleans on the same shells took 14 and 86 s for one cutter, the slower one invalid
 * (measured 2026-12-16 on the owner's goat and jumpsuit). The hole walls are 96 flats around the true
 * circle, so a hole is nowhere smaller than its diameter and at most 0.003 mm larger. CAD only.
 */
import { deserializeShape, type Shape3D } from 'replicad';
import { duoLockSpec, lockEar, lockPoint, pointInRing, ringArea, type LockSite, type P3, type PolyFace, type Region, type Ring, type Vec2 } from '@charm-studio/contours';
import { duolockParts, type LockPart } from './duolockParts';

const { ear, groove, backing, cutter: std } = duoLockSpec;
const PIVOT = duoLockSpec.pivotX - duoLockSpec.stampEdgeX;
const HOLE_SIDES = 96;

/** One loose lock part, as it prints. The caller deletes it. */
export const lockPart = (part: LockPart): Shape3D => deserializeShape(duolockParts[part]) as Shape3D;

/** Thinnest backing that keeps 1.50 mm under a groove; engravings opposite the groove count in full. */
export const minLockBackingMm = (engravingMm = 0, minRemainingMm = 0): number => groove.depth + Math.max(backing.minRemaining, minRemainingMm) + engravingMm;

const key2 = (p: readonly number[]) => `${p[0]},${p[1]}`;
const key3 = (p: P3) => `${p[0]},${p[1]},${p[2]}`;
const rev = <T>(r: readonly T[]): T[] => [...r].reverse();
const up = (p: readonly number[], z: number): P3 => [p[0]!, p[1]!, z];
const zMin = (f: PolyFace) => f.outer.reduce((m, p) => Math.min(m, p[2]), Infinity);
const zMax = (f: PolyFace) => f.outer.reduce((m, p) => Math.max(m, p[2]), -Infinity);
const simple = (outer: P3[]): PolyFace => ({ outer, holes: [] });
/** Drop repeated neighbours. */
const tidy = (r: P3[]): P3[] => r.filter((p, i) => key3(p) !== key3(r[(i + r.length - 1) % r.length]!));
const areaXY = (r: readonly (readonly number[])[]) => ringArea(r.map((p) => [p[0]!, p[1]!] as Vec2));

/** The face everything stands on: flat at z = 0, the largest one. */
function bedFace(faces: readonly PolyFace[]): number {
  let best = -1, size = 0;
  faces.forEach((f, i) => {
    if (f.outer.some((p) => p[2] !== 0)) return;
    const a = Math.abs(areaXY(f.outer));
    if (a > size) [best, size] = [i, a];
  });
  if (best < 0) throw new Error('This part has no flat face on the print bed for the lock.');
  return best;
}

// ---- grooves -----------------------------------------------------------------------------------

/**
 * The stamp's faces with a receiver groove at each site. `faces` is one closed solid of `debossStamp`
 * and is not changed; its rear face keeps its place in the list, so a handle seat can still be added.
 */
export function cutLockGrooves(faces: readonly PolyFace[], sites: readonly LockSite[], o: { backingMm: number; engravingMm?: number; /** More than the standard's 1.50 mm, when the stamp asks for it. */ minRemainingMm?: number }): PolyFace[] {
  const least = minLockBackingMm(o.engravingMm, o.minRemainingMm);
  if (o.backingMm < least - 1e-6)
    throw new Error(`The lock needs a backing of at least ${least.toFixed(2)} mm${o.engravingMm ? ` with ${o.engravingMm} mm engravings` : ''}, so that ${Math.max(backing.minRemaining, o.minRemainingMm ?? 0)} mm stays under its grooves. This one is ${o.backingMm} mm. Make the backing thicker or turn the lock off.`);
  return sites.reduce<PolyFace[]>((all, s) => cutGroove(all, s), [...faces]);
}

function cutGroove(faces: PolyFace[], s: LockSite): PolyFace[] {
  const a = (s.angleDeg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
  const A = groove.mouth / 2, B = groove.head / 2, D = groove.depth, Z0 = groove.shoulderStart, Z1 = groove.shoulderEnd, end = groove.from + groove.length;
  const bed = bedFace(faces);
  const edge = rev(faces[bed]!.outer).map((p) => [p[0], p[1]] as Vec2); // counter-clockwise from above
  const N = edge.length;
  const along = edge.map(([x, y]) => (x - s.x) * c + (y - s.y) * n), across = edge.map(([x, y]) => -(x - s.x) * n + (y - s.y) * c);
  // A corner of the outline almost on one of the groove's lines would leave a sliver: move the groove sideways by microns.
  const near = across.filter((y, i) => Math.abs(y) < B + 0.1 && along[i]! < 2);
  const shift = Array.from({ length: 21 }, (_, k) => (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.0015).find((d) => near.every((y) => [A, B, -A, -B].every((l) => Math.abs(y - d - l) > 5e-4)));
  if (shift === undefined) throw new Error('A lock groove does not fit on this edge.');
  const w = across.map((y) => y - shift);
  const inside = (x: number, y: number): Vec2 => [s.x + x * c - (y + shift) * n, s.y + x * n + (y + shift) * c];

  // The outline across the mouth, from +B to -B, cut where the groove's lines cross it.
  type Stop = { p: Vec2; y: number };
  const stops: Stop[] = [], perEdge: { i: number; row: Stop[] }[] = [];
  const first = w.findIndex((y, i) => y > B && w[(i + 1) % N]! < B && along[i]! + ((along[(i + 1) % N]! - along[i]!) * (y - B)) / (y - w[(i + 1) % N]!) < 1);
  if (first < 0) throw new Error('A lock groove does not reach the edge of the stamp.');
  for (let k = first; ; k = (k + 1) % N) {
    const j = (k + 1) % N, p = edge[k]!, q = edge[j]!, y0 = w[k]!, y1 = w[j]!;
    if (y1 >= y0 || perEdge.length > N) throw new Error('The edge of the stamp is too rough for a lock groove here.');
    const row: Stop[] = [{ p, y: y0 }];
    for (const l of [B, A, -A, -B]) if (y0 > l && y1 < l) {
      const t = (y0 - l) / (y0 - y1);
      row.push({ p: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], y: l });
    }
    row.push({ p: q, y: y1 });
    perEdge.push({ i: k, row });
    for (const t of row.slice(0, -1)) if (t.y <= B) stops.push(t);
    if (y1 < -B) break;
  }
  const last = stops[stops.length - 1]!;
  if (stops[0]!.y !== B || last.y !== -B) throw new Error('A lock groove does not fit on this edge.');

  /** Underside of the groove's shoulder at |y| between A and B. */
  const shoulder = (y: number) => Z0 + ((Z1 - Z0) * (Math.abs(y) - A)) / (B - A);
  const out: PolyFace[] = [];
  const replaced = new Set<number>([bed]);
  const walls = new Map<string, number>();
  faces.forEach((f, i) => {
    if (f.outer.length === 4 && f.outer[0]![2] === 0 && f.outer[1]![2] === 0) walls.set(`${key2(f.outer[0]!)}|${key2(f.outer[1]!)}`, i);
  });
  for (const { i, row } of perEdge) {
    const p = edge[i]!, q = edge[(i + 1) % N]!;
    const at = walls.get(`${key2(p)}|${key2(q)}`);
    if (at === undefined || key2(faces[at]!.outer[2]!) !== key2(q)) throw new Error('The stamp has no plain side wall where the lock groove goes.');
    replaced.add(at);
    const top = faces[at]!.outer[2]![2];
    // Solid cells of this wall on either side of the groove, then merged across their shared edges.
    const cells: P3[][] = [];
    for (let k = 0; k + 1 < row.length; k++) {
      const u = row[k]!, v = row[k + 1]!, mid = Math.abs(u.y + v.y) / 2;
      if (mid > B) {
        const rim = (t: Stop) => (Math.abs(t.y) === B ? [up(t.p, Z1), up(t.p, D)] : []);
        cells.push([up(u.p, 0), up(v.p, 0), ...rim(v), up(v.p, top), up(u.p, top), ...rev(rim(u))]);
      } else {
        if (mid > A) cells.push([up(u.p, 0), up(v.p, 0), up(v.p, shoulder(v.y)), up(u.p, shoulder(u.y))]);
        cells.push([up(u.p, D), up(v.p, D), up(v.p, top), up(u.p, top)]);
      }
    }
    const corners = new Set([key3(up(p, top)), key3(up(q, top))]);
    for (const loop of outline(cells)) out.push(simple(loop.filter((v) => v[2] !== top || corners.has(key3(v)))));
  }

  // Rear face: the outline turns in at +A, runs round the neck and comes out at -A.
  const mouth = stops.filter((t) => t.y >= A || t.y <= -A);
  const ring: P3[] = [];
  for (let k = (perEdge[perEdge.length - 1]!.i + 1) % N; ; k = (k + 1) % N) {
    ring.push(up(edge[k]!, 0));
    if (k === first) break;
  }
  ring.push(...mouth.filter((t) => t.y >= A).map((t) => up(t.p, 0)), up(inside(end, A), 0), up(inside(end, -A), 0), ...mouth.filter((t) => t.y <= -A).map((t) => up(t.p, 0)));
  const rear: PolyFace = { outer: rev(ring), holes: faces[bed]!.holes };

  const span = (lo: number, hi: number) => stops.filter((t) => t.y >= lo && t.y <= hi);
  const at = (t: Stop, z: number) => up(t.p, z);
  const mA = span(A, A)[0]!, mB = stops[0]!, nA = span(-A, -A)[0]!;
  // Neck sides, head sides, the shoulders the rail hangs on, the groove's floor, and its end. Normals point into the groove.
  out.push(
    simple([at(mA, 0), up(inside(end, A), 0), up(inside(end, A), Z0), at(mA, Z0)]),
    simple([up(inside(end, -A), 0), at(nA, 0), at(nA, Z0), up(inside(end, -A), Z0)]),
    simple([at(mB, Z1), up(inside(end, B), Z1), up(inside(end, B), D), at(mB, D)]),
    simple([up(inside(end, -B), Z1), at(last, Z1), at(last, D), up(inside(end, -B), D)]),
    simple([...span(A, B).map((t) => at(t, shoulder(t.y))), up(inside(end, A), Z0), up(inside(end, B), Z1)]),
    simple([...span(-B, -A).map((t) => at(t, shoulder(t.y))), up(inside(end, -B), Z1), up(inside(end, -A), Z0)]),
    simple([...rev(stops.map((t) => at(t, D))), up(inside(end, B), D), up(inside(end, -B), D)]),
    simple([up(inside(end, A), 0), up(inside(end, -A), 0), up(inside(end, -A), Z0), up(inside(end, -B), Z1), up(inside(end, -B), D), up(inside(end, B), D), up(inside(end, B), Z1), up(inside(end, A), Z0)]),
  );
  return [...faces.flatMap((f, i) => (i === bed ? [rear] : replaced.has(i) ? [] : [f])), ...out];
}

/** Outline of cells that meet along whole edges (each counter-clockwise). */
function outline(cells: P3[][]): P3[][] {
  const next = new Map<string, { a: P3; b: P3 }>();
  for (const cell of cells)
    cell.forEach((a, i) => {
      const b = cell[(i + 1) % cell.length]!;
      if (!next.delete(`${key3(b)}|${key3(a)}`)) next.set(`${key3(a)}|${key3(b)}`, { a, b });
    });
  const from = new Map([...next.values()].map((e) => [key3(e.a), e]));
  const loops: P3[][] = [];
  while (from.size) {
    const loop: P3[] = [];
    for (let e = from.values().next().value; e; e = from.get(key3(e.b))) {
      from.delete(key3(e.a));
      loop.push(e.a);
    }
    loops.push(loop);
  }
  return loops;
}

// ---- ears --------------------------------------------------------------------------------------

/**
 * The cutter's faces with an ear, a parking pad and two open through-holes at each site. `faces` is
 * one closed solid of `silhouetteCutter` (current cutter, sloping lip) and is not changed; `inner` is
 * that result's inner wall. Inside an ear's outline the lip is flat and 3.00 mm thick; the ear stops
 * 0.05 mm short of the cutter's wall, so the wall, the bore and the blade are the same faces as before.
 */
export function addLockEars(faces: readonly PolyFace[], sites: readonly LockSite[], inner: Region[], o: { wallMm?: number; lipHeightMm?: number } = {}): PolyFace[] {
  return sites.reduce<PolyFace[]>((all, s) => {
    const plan = lockEar(s, inner, o.wallMm);
    const bed = bedFace(all), pivot = lockPoint(s, [PIVOT, 0]);
    if (plan.length !== 1 || plan[0]!.holes.length || all[bed]!.holes.some((h) => pointInRing(pivot, h.map((p) => [p[0], p[1]] as Vec2)))) throw new Error('A lock ear does not fit on the cutter at this place.');
    const ring = ringArea(plan[0]!.outer) < 0 ? rev(plan[0]!.outer) : plan[0]!.outer;
    const holes = [[0, ear.pivotHole], [-duoLockSpec.dimpleRadius, ear.parkingHole]].map(([y, d]) => hole(lockPoint(s, [PIVOT, y!]), d!));
    for (let k = 0; k < 12; k++) {
      // A corner of the ear exactly on an edge of the lip has no clear side: try again a fraction of a micron or so away.
      const moved = ring.map(([x, y]) => [x + k * 1.7e-4, y + k * 1.1e-4] as Vec2);
      const r = addEar(all, bed, moved, holes, o.lipHeightMm ?? std.lipHeight);
      if (r) return r;
    }
    throw new Error('A lock ear could not be joined to the cutter at this place.');
  }, [...faces]);
}

/** Flats around a circle, touching it from outside. */
const hole = ([x, y]: Vec2, d: number): Ring =>
  Array.from({ length: HOLE_SIDES }, (_, i) => {
    const t = (2 * Math.PI * i) / HOLE_SIDES, r = d / 2 / Math.cos(Math.PI / HOLE_SIDES);
    return [x + r * Math.cos(t), y + r * Math.sin(t)];
  });

/** A point on the ear's outline; `h` is the height of the lip there, absent where there is no lip. */
interface OnEar {
  p: Vec2;
  h?: number;
  /** Set where the outline crosses an edge of the lip's faces. */
  cross?: string;
}
interface Crossing extends OnEar {
  cross: string;
  h: number;
  /** Place along the ear's edge and along the lip's edge (from its lower key). */
  u: number;
  w: number;
}
const EPS = 1e-6;

/** Null when a corner lies too close to an edge to tell its side. */
function addEar(faces: PolyFace[], bed: number, E: Ring, holes: Ring[], lipTop: number): PolyFace[] | null {
  const T = ear.thickness;
  const lo: Vec2 = [Infinity, Infinity], hi: Vec2 = [-Infinity, -Infinity];
  for (const p of E) for (const k of [0, 1] as const) {
    lo[k] = Math.min(lo[k], p[k]);
    hi[k] = Math.max(hi[k], p[k]);
  }
  const touches = (f: PolyFace) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of f.outer) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return x0 <= hi[0] && x1 >= lo[0] && y0 <= hi[1] && y1 >= lo[1];
  };
  // The lip's sloping faces and its outer walls near the ear.
  const slope: { i: number; ring: P3[]; plan: Ring }[] = [];
  const sides: { i: number; a: P3; b: P3 }[] = [];
  faces.forEach((f, i) => {
    if (i === bed || !touches(f)) return;
    const top = zMax(f), low = zMin(f);
    if (top > lipTop + EPS) return;
    if (low > 0 && top > low && areaXY(f.outer) > 1e-12) slope.push({ i, ring: f.outer, plan: f.outer.map((p) => [p[0], p[1]]) });
    else if (low === 0 && top > 0 && f.outer.length === 4 && f.outer[0]![2] === 0 && f.outer[1]![2] === 0 && f.outer[2]![2] === f.outer[3]![2]) sides.push({ i, a: f.outer[3]!, b: f.outer[2]! });
  });

  // Every crossing of the ear's outline with the lip's edges, once.
  const edgeKey = (a: P3, b: P3) => (key2(a) < key2(b) ? `${key2(a)}|${key2(b)}` : `${key2(b)}|${key2(a)}`);
  const edges = new Map<string, [P3, P3]>();
  for (const { ring } of slope) ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length]!;
    edges.set(edgeKey(a, b), key2(a) < key2(b) ? [a, b] : [b, a]);
  });
  const M = E.length;
  const onEar: Crossing[][] = E.map(() => []);
  const onLip = new Map<string, Crossing[]>();
  for (const [key, [a, b]] of edges) {
    if (Math.max(a[0], b[0]) < lo[0] || Math.min(a[0], b[0]) > hi[0] || Math.max(a[1], b[1]) < lo[1] || Math.min(a[1], b[1]) > hi[1]) continue;
    const ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey);
    for (let k = 0; k < M; k++) {
      const p = E[k]!, q = E[(k + 1) % M]!;
      if (Math.max(p[0], q[0]) < Math.min(a[0], b[0]) - EPS || Math.min(p[0], q[0]) > Math.max(a[0], b[0]) + EPS || Math.max(p[1], q[1]) < Math.min(a[1], b[1]) - EPS || Math.min(p[1], q[1]) > Math.max(a[1], b[1]) + EPS) continue;
      const dx = q[0] - p[0], dy = q[1] - p[1], dl = Math.hypot(dx, dy);
      // Signed distances of each segment's ends from the other's line.
      const sp = (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / el, sq = (ex * (q[1] - a[1]) - ey * (q[0] - a[0])) / el;
      const sa = (dx * (a[1] - p[1]) - dy * (a[0] - p[0])) / dl, sb = (dx * (b[1] - p[1]) - dy * (b[0] - p[0])) / dl;
      const apart = (s: number, t: number) => (s > EPS && t > EPS) || (s < -EPS && t < -EPS);
      if (apart(sp, sq) || apart(sa, sb)) continue;
      if (Math.min(Math.abs(sp), Math.abs(sq), Math.abs(sa), Math.abs(sb)) <= EPS) return null;
      const u = sp / (sp - sq), w = sa / (sa - sb);
      const h = a[2] === b[2] ? a[2] : a[2] + (b[2] - a[2]) * w;
      if (Math.abs(h - T) < 1e-5) return null;
      const c: Crossing = { p: [a[0] + ex * w, a[1] + ey * w], h, cross: key, u, w };
      onEar[k]!.push(c);
      onLip.set(key, [...(onLip.get(key) ?? []), c]);
    }
  }
  for (const l of onLip.values()) l.sort((a, b) => a.w - b.w);

  // The ear's outline in order, and the lip face under each piece of it (-1: outside the lip).
  const outer = rev(faces[bed]!.outer), lipPlan: Ring = outer.map((p) => [p[0], p[1]]);
  const path: OnEar[] = [];
  E.forEach((p, k) => path.push({ p }, ...onEar[k]!.sort((a, b) => a.u - b.u)));
  const under: number[] = [];
  for (let k = 0; k < path.length; k++) {
    const a = path[k]!.p, b = path[(k + 1) % path.length]!.p, mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const f = slope.findIndex((g) => pointInRing(mid, g.plan));
    if (f < 0 && pointInRing(mid, lipPlan)) return null; // over the cutter's wall: the ear does not belong there
    under.push(f);
  }
  const height = (f: number, [x, y]: Vec2): number => {
    const r = slope[f]!.ring, o = r[0]!;
    let nx = 0, ny = 0, nz = 0;
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length]!;
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    });
    return o[2] - (nx * (x - o[0]) + ny * (y - o[1])) / nz;
  };
  for (let k = 0; k < path.length; k++) {
    const c = path[k]!;
    if (c.h === undefined && under[k]! >= 0) {
      c.h = height(under[k]!, c.p);
      if (Math.abs(c.h - T) < 1e-5) return null;
    }
  }
  // Where the lip's surface passes through the ear's top, the step between them changes side.
  const Q: OnEar[] = [], face: number[] = [];
  path.forEach((c, k) => {
    const d = path[(k + 1) % path.length]!, f = under[k]!;
    Q.push(c);
    face.push(f);
    if (f >= 0 && (c.h! - T) * (d.h! - T) < 0) {
      const t = (T - c.h!) / (d.h! - c.h!);
      Q.push({ p: [c.p[0] + (d.p[0] - c.p[0]) * t, c.p[1] + (d.p[1] - c.p[1]) * t], h: T });
      face.push(f);
    }
  });
  const K = Q.length, wrap = (k: number) => (k + K) % K;
  const index = new Map(Q.map((c, k) => [c, k]));
  if (!Q.some((c) => c.cross)) return null;

  /**
   * Walk a counter-clockwise ring, leaving out what lies inside the ear: at each crossing into the
   * ear follow the ear's outline (`step` -1: backwards, for what is cut off; +1: forwards, for a
   * union) over `mine` pieces until it comes out again.
   */
  const walk = (ring: P3[], z: (c: OnEar) => number, mine: (f: number) => boolean, step: 1 | -1): P3[][] | null => {
    type Node = { at: P3; c?: OnEar };
    const nodes: Node[] = [];
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length]!, hits = onLip.get(edgeKey(a, b)) ?? [];
      nodes.push({ at: a }, ...(key2(a) < key2(b) ? hits : rev(hits)).map((c) => ({ at: up(c.p, z(c)), c })));
    });
    const L = nodes.length;
    const kept = nodes.map((a, k) => {
      const b = nodes[(k + 1) % L]!.at;
      return !pointInRing([(a.at[0] + b[0]) / 2, (a.at[1] + b[1]) / 2], E);
    });
    if (!nodes.some((x) => x.c)) return kept[0] ? [ring] : [];
    const place = new Map(nodes.flatMap((x, k) => (x.c ? [[x.c, k] as const] : [])));
    const done = new Set<number>(), loops: P3[][] = [];
    for (let s = 0; s < L; s++) {
      if (!nodes[s]!.c || !kept[s] || done.has(s)) continue;
      const loop: P3[] = [];
      let k = s;
      do {
        if (done.has(k)) return null;
        done.add(k);
        do {
          loop.push(nodes[k]!.at);
          k = (k + 1) % L;
        } while (!nodes[k]!.c);
        loop.push(nodes[k]!.at);
        let e = index.get(nodes[k]!.c!)!;
        for (let guard = 0; ; guard++) {
          if (guard > K || !mine(face[step > 0 ? e : wrap(e - 1)]!)) return null;
          e = wrap(e + step);
          if (Q[e]!.cross && place.has(Q[e]!)) break;
          loop.push(up(Q[e]!.p, z(Q[e]!)));
        }
        k = place.get(Q[e]!)!;
        if (!kept[k]) return null;
      } while (k !== s);
      loops.push(tidy(loop));
    }
    return loops;
  };

  const drop = new Set<number>([bed]), add: PolyFace[] = [];
  for (let f = 0; f < slope.length; f++) {
    const { i, ring } = slope[f]!;
    const loops = walk(ring, (c) => c.h!, (g) => g === f, -1);
    if (!loops) return null;
    if (loops.length === 1 && loops[0] === ring) continue;
    drop.add(i);
    add.push(...loops.map(simple));
  }
  for (const { i, a, b } of sides) {
    const hits = onLip.get(edgeKey(a, b)) ?? [];
    const row = [a, ...(key2(a) < key2(b) ? hits : rev(hits)).map((c) => up(c.p, c.h)), b];
    const keep = row.slice(1).map((q, k) => !pointInRing([(q[0] + row[k]![0]) / 2, (q[1] + row[k]![1]) / 2], E));
    if (keep.every(Boolean) && !hits.length) continue;
    drop.add(i);
    keep.forEach((yes, k) => {
      const p = row[k]!, q = row[k + 1]!;
      if (yes) add.push(simple([up(p, 0), up(q, 0), q, p]));
    });
  }

  // Pressing face: the lip and the ear together, with both holes.
  const loops = walk(outer, () => 0, (g) => g < 0, 1);
  if (!loops || !loops.length) return null;
  const whole = loops.reduce((m, r) => (areaXY(r) > areaXY(m) ? r : m));
  const gaps = loops.filter((r) => r !== whole);
  if (areaXY(whole) <= 0 || gaps.some((r) => areaXY(r) > 0)) return null;
  const rear: PolyFace = { outer: rev(whole), holes: [...faces[bed]!.holes, ...gaps.map(rev), ...holes.map((h) => h.map((p) => up(p, 0)))] };
  add.push({ outer: Q.map((c) => up(c.p, T)), holes: holes.map((h) => rev(h).map((p) => up(p, T))) });

  // Sides of the ear: down to the bed outside the lip, and the step to the lip's slope inside it.
  for (let k = 0; k < K; k++) {
    const c = Q[k]!, d = Q[wrap(k + 1)]!;
    if (face[k]! < 0) {
      const join = (x: OnEar) => (x.cross && x.h! < T ? [up(x.p, x.h!)] : []);
      if ((c.cross && c.h! > T) || (d.cross && d.h! > T)) return null;
      add.push(simple([up(c.p, 0), up(d.p, 0), ...join(d), up(d.p, T), up(c.p, T), ...join(c)]));
    } else {
      const ring = tidy([up(c.p, c.h!), up(d.p, d.h!), up(d.p, T), up(c.p, T)]);
      if (ring.length >= 3) add.push(simple(ring)); // either way round: where the lip is higher the same corners run the other way
    }
  }
  for (const h of holes) {
    const cw = rev(h);
    cw.forEach((a, k) => {
      const b = cw[(k + 1) % cw.length]!;
      add.push(simple([up(a, 0), up(b, 0), up(b, T), up(a, T)]));
    });
  }
  return [...faces.flatMap((f, i) => (i === bed ? [rear] : drop.has(i) ? [] : [f])), ...add];
}

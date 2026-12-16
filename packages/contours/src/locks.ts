/**
 * Where the two DuoLock latches go on a stamp, and the ear each one needs on the cutter
 * (charm standard R23.5 §3; choices and evidence in docs/research/duolock/README.md).
 *
 * Everything is in the stamp's print coordinates, which the cutter shares. A site's local frame has
 * its origin on the backing's edge (moved inward by `insetMm` on an outward curve, so the receiver's
 * corners stay inside the cutter), +x into the stamp and +y to the left of it. The lever points along
 * +x when locked and along -y when parked. One hand only: a mirrored lock would need a second receiver.
 */
import duoLock from '../../defaults/research/duolock.json';
import { bounds, difference, intersection, offset, ringArea, simplify, totalArea } from './clip';
import { centroid, pointInRing } from './stamp';
import type { Region, Ring, Vec2 } from './types';

/** The R23.5 DuoLock numbers (packages/defaults/research/duolock.json). */
export const duoLockSpec = duoLock;

export interface LockSite {
  x: number;
  y: number;
  /** Direction into the stamp, degrees counter-clockwise from +x. */
  angleDeg: number;
  /** How far the origin lies inside the backing's edge (0 on a straight edge). */
  insetMm: number;
}

export interface LockOptions {
  /** Keep-out circle for the handle and its recess. */
  handle?: { center: Vec2; diameterMm: number } | null;
  /** Cutter dimensions the ears must suit (defaults: the standard cutter). */
  clearanceMm?: number;
  wallMm?: number;
  lipExtensionMm?: number;
  lipHeightMm?: number;
  lipFlangeMm?: number;
}

export type LockFailure = 'no-backing' | 'several-pieces' | 'cutter-wall' | 'no-edge' | 'handle' | 'too-close';
export type LockPlacement =
  | { sites: [LockSite, LockSite]; separationMm: number; code?: undefined; reason?: undefined }
  | { sites: null; code: LockFailure; /** For the user. */ reason: string };

const { ear, lever, receiver: rc, groove, placement: rule } = duoLock;
/** x in the source's assembly frame to x from the stamp's edge. */
const local = (x: number) => x - duoLock.stampEdgeX;
const PIVOT = local(duoLock.pivotX);
const PARK = duoLock.dimpleRadius;
const SLAB = { x0: local(rc.from), x1: local(rc.from) + duoLock.rail.length, y0: -(rc.side + rc.width), y1: -rc.side };
const GROOVE_END = groove.from + groove.length;
/** Radius of the arm's centre line from the pivot to the middle of its round end. */
const ARM = duoLock.dimpleRadius + lever.pastDimple + lever.finger - lever.arm / 2;

/** Distances from the stamp's edge on the cutter. */
interface Cut {
  /** To its inner wall, the outside of its wall and the edge of its lip. */
  bore: number;
  wall: number;
  lip: number;
  /** To where an ear stops, and to where the sloping lip is no higher than the ear. */
  ear: number;
  low: number;
}
interface Candidate extends LockSite {
  at: number;
}

const unit = (deg: number): Vec2 => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
/** Local point to stamp coordinates. */
export function lockPoint(s: LockSite, [x, y]: Vec2): Vec2 {
  const [c, n] = unit(s.angleDeg);
  return [s.x + x * c - y * n, s.y + x * n + y * c];
}
const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const ex = px - ax - t * dx, ey = py - ay - t * dy;
  return Math.sqrt(ex * ex + ey * ey);
};
/** Does the segment enter the open box? (Liang-Barsky) */
function entersBox(ax: number, ay: number, bx: number, by: number, x0: number, x1: number, y0: number, y1: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]] as const) {
    if (p === 0) {
      if (q <= 0) return false;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
    if (t0 >= t1) return false;
  }
  return true;
}

/**
 * Everything one lock needs from the outline around it. `rings[0]` is the outer ring. In an inward
 * curve the parking pad may run into the cutter's wall, which is solid there, but its hole may not.
 */
function fits(s: LockSite, rings: Ring[], cut: Cut): boolean {
  const [c, n] = unit(s.angleDeg);
  // The receiver's base goes down into the cutter, so it must clear the inner wall; it may pass the stamp's edge by the rest of the gap.
  const x0 = SLAB.x0 + cut.bore - rule.boreGap;
  const wallY = groove.head / 2 + rule.grooveWall;
  const pivotClear = ear.clipRoom / 2 + cut.ear, padClear = ear.parkingHole / 2 + rule.holeToWall + cut.ear, path = ear.clipRoom / 2 + cut.low;
  const attach: Vec2[] = [[0, -ear.blendFrom], [0, 0], [0, -PARK]].map(([, y]) => [local(ear.blendX), y!]);
  const near = attach.map(() => Infinity);
  // Edges wholly beyond one of these lines cannot matter to any test below.
  const right = GROOVE_END + rule.grooveWall, left = PIVOT - ear.clipPath - cut.low, above = Math.max(cut.lip - ear.blendFrom, path), below = -PARK - Math.max(padClear, cut.lip), mouth = groove.head / 2 + 0.01;
  for (const r of rings) {
    const turn = Math.sign(ringArea(r));
    let [px, py] = r[r.length - 1]!;
    let ax = (px - s.x) * c + (py - s.y) * n, ay = -(px - s.x) * n + (py - s.y) * c;
    for (const q of r) {
      [px, py] = q;
      const bx = (px - s.x) * c + (py - s.y) * n, by = -(px - s.x) * n + (py - s.y) * c;
      if ((ax > right && bx > right) || (ax < left && bx < left) || (ay > above && by > above) || (ay < below && by < below)) {
        ax = bx;
        ay = by;
        continue;
      }
      if (entersBox(ax, ay, bx, by, x0, SLAB.x1, SLAB.y0, SLAB.y1)) return false;
      if (entersBox(ax, ay, bx, by, x0, right, -wallY, wallY)) return false;
      if (segDist(PIVOT, 0, ax, ay, bx, by) < pivotClear || segDist(PIVOT, -PARK, ax, ay, bx, by) < padClear) return false;
      // The clip is pushed onto the pin from outside: no wall or lip higher than the ear in its way.
      if (entersBox(ax, ay, bx, by, left, PIVOT, -path, path)) return false;
      // Across the groove's mouth the edge runs one way only, so the mouth is a clean opening.
      if (ax < x0 + 1 && Math.min(ay, by) < mouth && Math.max(ay, by) > -mouth && (ay - by) * turn <= 1e-9) return false;
      attach.forEach(([x, y], i) => (near[i] = Math.min(near[i]!, segDist(x, y, ax, ay, bx, by))));
      ax = bx;
      ay = by;
    }
  }
  // The ear joins the cutter's lip all the way from the pivot to the parking hole.
  if (near.some((d) => d > cut.lip)) return false;
  const inside = (p: Vec2) => rings.reduce((a, r) => a !== pointInRing(lockPoint(s, p), r), false);
  return inside([SLAB.x1 / 2, 0]) && !inside([PIVOT, 0]) && !inside([PIVOT, -PARK]);
}

/** Least distance from a point to the lever anywhere between locked and parked, or to the receiver. */
function hardwareDistance(s: LockSite, p: Vec2): number {
  const [c, n] = unit(s.angleDeg);
  const dx = p[0] - s.x, dy = p[1] - s.y;
  const x = dx * c + dy * n, y = -dx * n + dy * c;
  const u = x - PIVOT, v = -y;
  const sweep = u >= 0 && v >= 0 ? Math.hypot(u, v) - ARM : Math.min(segDist(u, v, 0, 0, ARM, 0), segDist(u, v, 0, 0, 0, ARM));
  const box = Math.hypot(Math.max(SLAB.x0 - x, 0, x - SLAB.x1), Math.max(SLAB.y0 - y, 0, y - SLAB.y1));
  return Math.max(0, Math.min(sweep - lever.arm / 2, box));
}

const fan = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): Ring =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
const ccw = (r: Ring): Ring => (ringArea(r) < 0 ? [...r].reverse() : r);
const placed = (s: LockSite, r: Ring): Region => ({ outer: ccw(r.map((p) => lockPoint(s, p))), holes: [] });

/** Hull of the Ø10.60 ear, the Ø7 parking pad and the strip that joins them to the cutter wall (local frame). */
function earRing(): Ring {
  const a = ear.diameter / 2, b = ear.pad / 2, x = local(ear.blendX);
  // Outer tangent of the two circles, then the tangent from the strip's far corner to the pad.
  const t = 180 + (Math.asin((a - b) / PARK) * 180) / Math.PI;
  const dx = x - PIVOT, dy = -ear.blendTo + PARK;
  const e = 360 + ((Math.atan2(dy, dx) - Math.acos(b / Math.hypot(dx, dy))) * 180) / Math.PI;
  return [
    [x + ear.blendWidth, -ear.blendFrom],
    ...fan(PIVOT, 0, a, 90, t, 48),
    ...fan(PIVOT, -PARK, b, t, e, 48),
    [x, -ear.blendTo],
    [x + ear.blendWidth, -ear.blendTo],
  ];
}

/** Plan of everything one lock occupies: ear and pad, receiver, and the lever from 0 to 90 degrees. */
export function lockFootprint(s: LockSite): Region[] {
  const r = lever.arm / 2;
  const sweep: Ring = [...fan(PIVOT, 0, ARM + r, 0, -90, 48), ...fan(PIVOT, -ARM, r, -90, -180, 8), ...fan(PIVOT, 0, r, 180, 90, 8), ...fan(PIVOT + ARM, 0, r, 90, 0, 8)];
  return [sweep, earRing(), [[SLAB.x0, SLAB.y0], [SLAB.x1, SLAB.y0], [SLAB.x1, SLAB.y1], [SLAB.x0, SLAB.y1]] as Ring].map((q) => placed(s, q));
}

/**
 * The plan of the ear to add to the cutter for this site: the hull, ending just short of the cutter's
 * wall. `inner` is the cutter's inner wall.
 */
export function lockEar(s: LockSite, inner: Region[], wallMm: number = duoLock.cutter.wall): Region[] {
  const cut = difference([placed(s, earRing())], offset(inner.map((g) => ({ outer: g.outer, holes: [] })), wallMm + ear.wallLand, 0.01));
  // Scraps beyond a tight corner are not part of the ear.
  return cut.filter((g) => pointInRing(lockPoint(s, [PIVOT, 0]), g.outer));
}

function clash(a: LockSite, b: LockSite): boolean {
  const A = lockFootprint(a), B = lockFootprint(b);
  return totalArea(intersection(offset(A, rule.siteGap, 0.02), B)) > 1e-6;
}

/** Does this site hold a lock, on this exact outline? Use it to check saved or hand-placed sites. */
export function lockFits(backing: Region[], site: LockSite, options: LockOptions = {}): boolean {
  const cut = cutOf(options);
  if (options.handle && hardwareDistance(site, options.handle.center) < options.handle.diameterMm / 2 + rule.handleGap) return false;
  return site.insetMm <= rule.maxInset + 1e-9 && fits(site, backing.flatMap((g) => [g.outer, ...g.holes]), cut);
}

function cutOf(o: LockOptions): Cut {
  const c = duoLock.cutter, lipExt = o.lipExtensionMm ?? c.lipExtension, high = o.lipHeightMm ?? c.lipHeight, flange = o.lipFlangeMm ?? c.lipFlange;
  const bore = o.clearanceMm ?? c.clearance, wall = bore + (o.wallMm ?? c.wall);
  const slope = high > flange ? Math.max(0, Math.min(1, (high - ear.thickness) / (high - flange))) : 0;
  return { bore, wall, lip: wall + lipExt, ear: wall + ear.wallLand, low: wall + lipExt * slope };
}

const fail = (code: LockFailure, reason: string): LockPlacement => ({ sites: null, code, reason });

/**
 * Two lock sites, as far apart as the outline allows and on opposite sides of the handle, or a
 * plain reason why they do not fit. Deterministic: the same outline always gives the same sites.
 */
export function placeLocks(backing: Region[], options: LockOptions = {}): LockPlacement {
  const box = bounds(backing);
  if (!box) return fail('no-backing', 'There is no stamp backing to put the lock on.');
  if (backing.length > 1) return fail('several-pieces', 'The stamp is in several separate pieces. The lock needs a stamp in one piece.');
  const cut = cutOf(options);
  if (ear.clipRoom / 2 + cut.ear > -PIVOT)
    return fail('cutter-wall', `The cutter's wall and gap are too thick for the lock: together they may be at most ${(-PIVOT - ear.clipRoom / 2 - ear.wallLand).toFixed(2)} mm and are ${cut.wall.toFixed(2)} mm.`);
  // Search a light copy of the outline; every chosen site is then checked on the real one.
  const light = simplify(backing, 0.01)[0] ?? backing[0]!;
  const outer = ccw(light.outer), rings = [outer, ...light.holes], real = [backing[0]!.outer, ...backing[0]!.holes];
  const found: Candidate[] = [];
  let blocked = 0;

  const N = outer.length;
  const start = [0];
  for (let i = 0; i < N; i++) start.push(start[i]! + Math.hypot(outer[(i + 1) % N]![0] - outer[i]![0], outer[(i + 1) % N]![1] - outer[i]![1]));
  const total = start[N]!;
  const pointAt = (d: number): { p: Vec2; i: number } => {
    d = ((d % total) + total) % total;
    let lo = 0, hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (start[m]! <= d) lo = m;
      else hi = m;
    }
    const a = outer[lo]!, b = outer[(lo + 1) % N]!, len = start[lo + 1]! - start[lo]!, t = len > 0 ? (d - start[lo]!) / len : 0;
    return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], i: lo };
  };
  const slack = cut.bore - rule.boreGap + SLAB.x0;
  /** How far inward the edge runs, in front of the receiver, for a site at p facing [c, n]. */
  const inset = (p: Vec2, i: number, c: number, n: number): number => {
    let deepest = 0;
    for (const dir of [1, -1]) {
      const end = dir > 0 ? SLAB.y0 : SLAB.y1; // travelling counter-clockwise goes towards -y
      let ax = 0, ay = 0, k = dir > 0 ? i + 1 : i + N;
      for (let guard = 0; guard < N; guard++, k += dir) {
        const q = outer[((k % N) + N) % N]!;
        const bx = (q[0] - p[0]) * c + (q[1] - p[1]) * n, by = -(q[0] - p[0]) * n + (q[1] - p[1]) * c;
        if (dir > 0 ? by <= end : by >= end) {
          deepest = Math.max(deepest, ax + ((bx - ax) * (end - ay)) / (by - ay));
          break;
        }
        deepest = Math.max(deepest, bx);
        if (deepest > 3) return Infinity;
        ax = bx;
        ay = by;
      }
    }
    return Math.max(0, deepest - slack + 1e-3);
  };

  const count = Math.max(8, Math.round(total / rule.step));
  for (let k = 0; k < count; k++) {
    const d = (k * total) / count;
    const { p, i } = pointAt(d);
    const a = pointAt(d - SLAB.y1).p, b = pointAt(d - SLAB.y0).p;
    // Counter-clockwise, the inside is to the left of the direction of travel.
    const base = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 90;
    const tries = [0, -3, 3, -6, 6]
      .map((turn) => ({ turn, in: inset(p, i, ...unit(base + turn)) }))
      .filter((t) => t.in <= rule.maxInset)
      .sort((x, y) => x.in - y.in || Math.abs(x.turn) - Math.abs(y.turn) || x.turn - y.turn);
    for (const t of tries) {
      const [c, n] = unit(base + t.turn);
      const site: Candidate = { x: p[0] + c * t.in, y: p[1] + n * t.in, angleDeg: (((base + t.turn) % 360) + 360) % 360, insetMm: t.in, at: k };
      if (!fits(site, rings, cut)) continue;
      if (options.handle && hardwareDistance(site, options.handle.center) < options.handle.diameterMm / 2 + rule.handleGap) {
        blocked++;
        continue;
      }
      found.push(site);
      break;
    }
  }
  if (found.length < 2)
    return blocked
      ? fail('handle', 'The stamp is too small for the lock next to the handle: the levers would touch the handle. Make the stamp larger, or turn the lock off.')
      : fail('no-edge', found.length
        ? 'Only one place on the edge of this stamp is long and straight enough for a lock, and it needs two. Make the stamp larger or its outline smoother, or turn the lock off.'
        : 'No part of this stamp\'s edge is long and straight enough for the lock. Make the stamp larger or its outline smoother, or turn the lock off.');

  const middle = options.handle?.center ?? centroid(backing)!;
  const least = rule.minSeparationRatio * Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]);
  const pairs: { a: Candidate; b: Candidate; far: number; score: number }[] = [];
  for (let i = 0; i < found.length; i++)
    for (let j = i + 1; j < found.length; j++) {
      const a = found[i]!, b = found[j]!, far = Math.hypot(a.x - b.x, a.y - b.y);
      // Far apart, with the line between them passing close to the handle, so both hold their share of
      // the pull; of two nearly equal pairs, the one on the flatter edge.
      if (far >= least) pairs.push({ a, b, far, score: Math.round((far - segDist(middle[0], middle[1], a.x, a.y, b.x, b.y) - rule.insetPenalty * (a.insetMm + b.insetMm)) * 1e4) });
    }
  pairs.sort((p, q) => q.score - p.score || p.a.at - q.a.at || p.b.at - q.b.at);
  const checked = new Map<Candidate, boolean>();
  const holds = (s: Candidate) => {
    let ok = checked.get(s);
    if (ok === undefined) checked.set(s, (ok = fits(s, real, cut)));
    return ok;
  };
  const reach = 2 * (ARM + lever.arm / 2 - PIVOT) + rule.siteGap;
  for (const { a, b, far } of pairs) {
    if (!holds(a) || !holds(b) || (far < reach && clash(a, b))) continue;
    const plain = ({ x, y, angleDeg, insetMm }: Candidate): LockSite => ({ x, y, angleDeg, insetMm });
    return { sites: [plain(a), plain(b)], separationMm: far };
  }
  return fail('too-close', 'The places where a lock fits are all close together, so two locks would touch or hold only one side of the stamp. Make the stamp larger or its outline smoother, or turn the lock off.');
}

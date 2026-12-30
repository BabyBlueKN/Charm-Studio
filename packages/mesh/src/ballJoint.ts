/**
 * A ball and a socket between two parts that were cut apart, so that an arm or a head can be turned and posed (CX-46). Found from the
 * finished parts alone, as pegs and magnets are. The ball stands on a short neck on one part. The socket is a cup with slots that
 * stands free in a pit in the other: its lips are short springs, which bend out when the ball is pushed in. How far they may reach
 * over the ball follows from how much the filament stretches before it breaks (`ballLip`).
 *
 * The part that is turned (the smaller side of the seam, with all that hangs on it) turns on the spot and tips to every side about
 * the middle of the ball. The room it needs for that is worked out from its real shape: all the places it takes are one round solid
 * (`sweepSolid`), and that is taken out of the other parts, but only under the face the two meet in, where it does not show, and a
 * little beside it (`grooveMm`). How far the joint then really turns is measured on the finished parts, by turning one in the other,
 * and never promised beyond that. Nothing here has been printed.
 */
import type { Manifold, Mat4 } from 'manifold-3d';
import type { KeptBall } from './ballEye';
import { keyBox, keyHole, keyLong, keySolid, keySpring, type BallKey, type KeySizes } from './ballKey';
import { checkMesh } from './check';
import { concat, prepare, read, type Local, type Own } from './cut';
import { withSolids, type Engine } from './engine';
import { strokes } from './fitPiece';
import type { PegOverride } from './pegs';
import { volume } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface BallSizes {
  ballsMm: readonly number[];
  customMm: readonly [number, number];
  /** Thickness of the lips of the socket, and material that stays round and behind the pit it stands in. */
  lipMm: number;
  wallMm: number;
  slots: number;
  slotMm: number;
  /** How far the slots go down below the middle of the ball, times its radius. */
  slotDeep: number;
  mostGripDeg: number;
  leadMm: number;
  /** Room behind the lips. */
  freeMm: number;
  /** The neck, times the radius of the ball, at most and at least. */
  neck: number;
  leastNeck: number;
  /** Wall round the hollow in the face of the part with the ball, and the least that is left of any skin. */
  rimMm: number;
  leastMm: number;
  /** Room between the parts while they turn. */
  gapMm: number;
  /** How far a joint tips to every side: the first of these for which there is room. */
  turnsDeg: readonly number[];
  /** How far outside the seam the other parts may be opened. */
  grooveMm: number;
  leastTurnDeg: number;
  /** A seam may rise and fall this much, times its radius, from a plane. */
  flat: number;
  nearMm: number;
  crumbMm3: number;
  /**
   * The ball is a loose piece that springs itself (`ballKey.ts`), and its socket a plain hollow: then `lipMm` is the wall round that, `slots`
   * is 0, and `besideMm` what has to be left of a part round the wall. Missing: a ball made on its part, and a socket with lips.
   */
  key?: KeySizes;
  besideMm?: number;
}
export interface BallFilament {
  /** How much a lip may stretch, printed standing (bent across the layers) and lying. */
  strain: { standing: number; lying: number };
  /** The socket is this much wider than the ball, on each side. */
  roomMm: number;
}
/**
 * What is asked for one joint; what is missing is chosen. `ballMm`: the ball, across; missing: the largest common one with which
 * the joint can tip, or else the largest that fits. `turnDeg`: how far it should tip to every side at most. `socket`: the part
 * that gets the socket; missing: the thicker one where it fits. `openMm`: how wide the seam may be opened to make room for tipping,
 * which shows as a gap round the joint; missing: `grooveMm` of the sizes, which is hardly seen.
 */
export interface BallAsk { ballMm?: number; turnDeg?: number; socket?: number; openMm?: number; /** Of a loose piece: which of `KeySizes.tightsMm`; missing: the middle one. */ tight?: number }
/**
 * `filament` by part. `keepOff`: spaces that stay as they are, such as pockets for magnets and the holes of pegs. `up`: which way a
 * part is printed, where that is known.
 */
export interface BallOptions { filament: (part: number) => BallFilament; /** Parts that are locked, and the ball joints they had then: these are made again as they were, before all others, and a locked part gets no others and gives nothing up for them. */ kept?: readonly { part: number; balls?: readonly KeptBall[] }[]; keepOff?: readonly TriMesh[]; up?: (part: number) => Vec3 | undefined }
/**
 * Why no ball: the parts do not meet in a cut face, or not in a flat enough one; a third part lies where the socket or the neck would
 * go; the face is too small; a part is too thin beside or behind the socket, or for the neck; the hole of another connector is in the
 * way; it could not turn; or a part is locked.
 */
export type NoBall = 'locked' | 'apart' | 'not-flat' | 'three-parts' | 'small-face' | 'thin-beside' | 'thin-behind' | 'thin-ball' | 'cut-near' | 'no-turn';
/**
 * How the lips of a socket bend. `gripDeg`: how far they reach round the ball, past its widest place. `undercutMm`: how far they
 * reach in over the ball, on each side, which is how far each has to bend out. `strain`: the greatest stretch in a lip then.
 */
export interface BallLip { gripDeg: number; undercutMm: number; strain: number }
/** How far the part that is turned tips towards `way`. */
export interface BallTurn { way: Vec3; deg: number }
export interface BallJoint {
  parts: [number, number];
  /** Which part has the ball, and which the socket. */
  ball: number | null;
  socket: number | null;
  ballMm: number;
  /** The one of the two that is turned: the smaller side of the seam. */
  moves: number | null;
  /** The middle of the ball, and the way out of the socket along the neck. */
  at: Vec3;
  way: Vec3;
  why: NoBall | null;
  /** In plain words: why there is none, or what to know about what there is. */
  text: string;
  /** Where the ball that was asked for does not fit: the largest common one that does. */
  largest?: number;
  lip?: BallLip;
  /**
   * `turnDeg`: what room was made for, to every side. `turns`: how far it really tips each way round, measured on the finished parts
   * and never more than `turnDeg`. `twistDeg`: how far it turns on the spot, one way and the other, up to 180.
   */
  turnDeg: number;
  turns: BallTurn[];
  twistDeg: [number, number];
  /** How wide the seam is open outside at its widest place, measured on the finished parts. */
  grooveMm: number;
  neckMm: number;
  made: boolean;
  /** How to print the two, in plain words. */
  printing: string[];
  /** What the joint takes up, for `keepOff` of the next ones. */
  spaces: TriMesh[];
  /** Third parts that gave up some material, for it to turn. */
  takes: number[];
  /** For a lock, when it is made. */
  keep?: KeptBall;
  /** The loose piece, and the way across its slit. */
  key?: BallKey;
  side?: Vec3;
}
/** One size in the list to choose from. `tips`: there is room for the joint to tip to the side as well, not only to turn on the spot. */
export interface BallChoice { ballMm: number; fits: boolean; tips: boolean; socket: number | null; why: NoBall | null; text: string }

/** Flat sides of everything round, and steps of an arc of 90 degrees. */
const SIDES = 72, ARC = 18;
/** The outline of a part is drawn to within `SAG_MM`; nearer the middle of the ball than `MIDDLE_MM` all counts as taken. */
const SAG_MM = 0.03, MIDDLE_MM = 0.75, LOT = 3000;
/**
 * A ball with which the limb can tip by `TIPS_DEG` is taken before a larger one with which it cannot. The room for turning is all
 * there when no more than `MORE_MM3` of it is missing, of the limb made smaller by `LESS_MM`: so that faces which only lie on
 * each other do not count.
 */
const TIPS_DEG = 15, MORE_MM3 = 0.2, LESS_MM = 0.1;
/** How far it turns is measured to this many sides, in steps of this on the spot, and to within a degree. */
const LOOKS = 8, TWIST_DEG = 45, MOST_DEG = 45;
/** Two parts run into each other when they share more than this, mm³. They are compared to within `ROUGH_MM`. */
const HIT_MM3 = 0.05, ROUGH_MM = 0.05;
/** A flat tip at the bottom of the socket, what the neck reaches into its part at least, and how long it may be, times the radius of the ball. */
const TIP_MM = 0.2, ROOT_MM = 2, LONG = 2.5;
/** A socket whose axis leans more than this from upright is printed lying. */
const LYING_DEG = 45;
/** Joints of less than this only meet along an edge. */
const LEAST_MM2 = 3;
/** Skin is looked at in pieces of this size. What is left of it thinner than a line of the nozzle is not printed, and counts as gone. */
const PIECE_MM = 0.8, LINE_MM = 0.4;
const FLAT = Math.SQRT2 - 1, RAD = Math.PI / 180;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const corner = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
const back = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const mm = (v: number): string => `${+v.toFixed(1)} mm`;
const lazily = <K, T>(make: (i: K) => T): ((i: K) => T) => { const had = new Map<K, T>(); return (i) => { if (!had.has(i)) had.set(i, make(i)); return had.get(i)!; }; };
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };
const boxOf = ({ positions: p }: TriMesh): number[] => {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    out[i % 3] = Math.min(out[i % 3]!, p[i]!);
    out[(i % 3) + 3] = Math.max(out[(i % 3) + 3]!, p[i]!);
  }
  return out;
};
const common = (a: Manifold, b: Manifold): number => { const m = a.intersect(b), v = m.volume(); m.delete(); return v; };

/* The lips. */

/**
 * A lip as a beam that is held at the foot of the slots and pushed out at its tip (Bayer MaterialScience, "Snap-Fit Joints for
 * Plastics: A Design Guide": a slotted ring is a row of cantilevers, each bent by the undercut y). For a beam whose section changes
 * along its length, bent by a force at its tip: y = F / E · ∫ a² / I dz, and the strain at a section is F · a · c / (E · I), with a
 * the distance from the tip, I the second moment of the section and c the distance of its furthest fibre from its middle line. For a
 * section that stays the same this is the guide's y = 0.67 · strain · length² / thickness. The section here is a piece of a ring,
 * thicker where the hollow gets narrower, so the sum is taken in steps: the result is the greatest strain for
 * 1 mm at the tip. The force, and with it E, drops out.
 */
function lipBeam(R: number, deg: number, deep: number, { lipMm, slots, slotMm }: BallSizes): number {
  const top = R * Math.sin(deg * RAD), long = top + deep, steps = 120;
  let give = 0, most = 0;
  for (let i = 0; i < steps; i++) {
    const z = -deep + (long * (i + 0.5)) / steps, ri = z >= 0 ? Math.sqrt(R * R - z * z) : z > -FLAT * R ? R : Math.max(TIP_MM, Math.SQRT2 * R + z), ro = R + lipMm;
    const half = Math.max(0.05, Math.PI / slots - slotMm / (ri + ro)), area = half * (ro ** 2 - ri ** 2), middle = ((2 / 3) * Math.sin(half) * (ro ** 3 - ri ** 3)) / area;
    const stiff = ((ro ** 4 - ri ** 4) / 4) * (half + Math.sin(half) * Math.cos(half)) - area * middle ** 2, arm = top - z, edge = Math.max(middle - ri * Math.cos(half), ro - middle);
    give += (arm * arm * long) / steps / stiff;
    most = Math.max(most, (arm * edge) / stiff);
  }
  return most / give;
}
/** How far the lips may close over a ball: as far as they still bend out over it within what the filament stretches (`strain`). */
export function ballLip(ballMm: number, f: BallFilament, sizes: BallSizes, lying = false): BallLip {
  const r = ballMm / 2, R = r + f.roomMm, most = lying ? f.strain.lying : f.strain.standing;
  const out = (deg: number): number => Math.max(0, r - R * Math.cos(deg * RAD)), strain = (deg: number): number => lipBeam(R, deg, sizes.slotDeep * r, sizes) * out(deg);
  let lo = 0, hi = sizes.mostGripDeg;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (strain(mid) <= most) lo = mid; else hi = mid; }
  return { gripDeg: lo, undercutMm: out(lo), strain: strain(lo) };
}

/* The shapes, with the middle of the ball at 0 and the way out of the socket up. */

type Flat2 = [number, number];
interface Shape { r: number; R: number; lip: BallLip; /** Where the lips are narrowest, and the top of the cup. */ rim: number; top: number; outer: number; pit: number; deep: number; neck: number }
/** The room that is made for the cup: a free one stands in a pit, a plain one is part of its part, and overlaps it by a hair. */
const pitOf = (R: number, { lipMm, freeMm, key }: BallSizes): number => R + lipMm + (key ? -0.02 : freeMm);
/** What has to be left of a part round that. */
const besideOf = ({ besideMm }: BallSizes, else_: number): number => besideMm ?? else_;
function shapeOf(ballMm: number, lip: BallLip, roomMm: number, turnDeg: number, sizes: BallSizes): Shape {
  const r = ballMm / 2, R = r + roomMm, rim = R * Math.sin(lip.gripDeg * RAD), top = rim + sizes.leadMm, across = R * Math.cos(lip.gripDeg * RAD);
  // As thick as it can be without touching the lips, or the slanted edge above them, when it leans over as far as it may.
  const clear = (x: number, z: number): number => Math.hypot(x, z) * Math.sin(Math.atan2(x, z) - turnDeg * RAD) - sizes.gapMm;
  return { r, R, lip, rim, top, outer: R + sizes.lipMm, pit: pitOf(R, sizes), deep: sizes.slotDeep * r, neck: Math.min(sizes.neck * r, clear(across, rim), clear(across + sizes.leadMm, top)) };
}
const arc = (r: number, from: number, to: number): Flat2[] => Array.from({ length: ARC + 1 }, (_, i) => { const a = (from + ((to - from) * i) / ARC) * RAD; return [Math.max(0, r * Math.cos(a)), r * Math.sin(a)]; });
const rect = (x0: number, z0: number, x1: number, z1: number): Flat2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** The outline of something round, seen from the side: from the axis out to `x`. */
const bar = (x: number, z0: number, z1: number): Flat2[] => rect(0, z0, x, z1);
/** The ball on its neck, which ends at the height `to`. */
function ballSolid(engine: Engine, r: number, neck: number, to: number): Manifold {
  return engine.Manifold.revolve([[...arc(r, -90, Math.acos(Math.min(1, neck / r)) / RAD), [neck, to], [0, to]]], SIDES);
}
/**
 * The cup: round inside from the lips down to the widest place of the ball, straight below it, and from 45 degrees below the middle
 * a cone, on which the ball sits. So it prints without support with its mouth up, and with its mouth down as well.
 */
function cupSolid(engine: Engine, own: Own, { R, lip, rim, top, outer, deep }: Shape, sizes: BallSizes, foot: number): Manifold {
  const whole = own(engine.Manifold.revolve([[[0, -deep - foot], [outer, -deep - foot], [outer, top], [R * Math.cos(lip.gripDeg * RAD) + top - rim, top], ...arc(R, lip.gripDeg, 0), [R, -FLAT * R], [TIP_MM, TIP_MM - Math.SQRT2 * R], [0, TIP_MM - Math.SQRT2 * R]]], SIDES));
  const high = deep + top + 1, box = own(own(engine.Manifold.cube([2 * outer + 2, sizes.slotMm, high], true)).translate([0, 0, high / 2 - deep]));
  // Turned by half a lip, so that a lip and not a slot looks along the first way across.
  const slots = Array.from({ length: Math.ceil(sizes.slots / 2) }, (_, i) => own(box.rotate([0, 0, ((i + 0.5) * 360) / sizes.slots])));
  return own(whole.subtract(own(engine.Manifold.union(slots))));
}
const roundSolid = (engine: Engine, radius: number, from: number, to: number): Manifold => engine.Manifold.revolve([rect(0, from, radius, to)], SIDES);

/**
 * All the places a round shape takes when it tips to every side about the middle of the ball by up to `turnDeg`, with `gapMm` of room
 * all round. `loops`: its outline in (distance from the axis, height), on one side of the axis. Tipped, every point of it stays as
 * far from the middle as it was, and what was round stays round: so it is enough to turn the outline both ways in its own plane and
 * to spin the result. Turning is a shift when the outline is drawn by angle and distance from the middle: every side of it then
 * sweeps a slanted box, and all of these together are what it takes, with nothing left out between steps.
 */
function sweepSolid(engine: Engine, loops: readonly Flat2[][], turnDeg: number, gapMm: number): Manifold {
  const { CrossSection } = engine, used: { delete(): void }[] = [], far = 1e4, keep = <C extends { delete(): void }>(c: C): C => { used.push(c); return c; };
  let taken = keep(new CrossSection([...loops]));
  if (turnDeg > 0) {
    // Round the middle itself an angle means nothing: what lies there is kept as a small round, which it is whichever way it is turned.
    const inner = keep(CrossSection.circle(MIDDLE_MM, 24)), outside = keep(taken.subtract(inner)), boxes: Flat2[][] = [];
    for (const loop of outside.toPolygons()) {
      if (sizeOf(loop) <= 0) continue;
      const fine: Flat2[] = [];
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
        for (let k = 0; k < n; k++) { const x = Math.max(0, a[0] + ((b[0] - a[0]) * k) / n), z = a[1] + ((b[1] - a[1]) * k) / n; fine.push([Math.atan2(x, z) / RAD, Math.hypot(x, z)]); }
      });
      for (const by of [-turnDeg, turnDeg]) boxes.push(fine.map(([a, d]): Flat2 => [a + by, d]));
      fine.forEach((a, i) => {
        const b = fine[(i + 1) % fine.length]!, box: Flat2[] = [[a[0] - turnDeg, a[1]], [b[0] - turnDeg, b[1]], [b[0] + turnDeg, b[1]], [a[0] + turnDeg, a[1]]], size = sizeOf(box);
        if (Math.abs(size) > 1e-9) boxes.push(size > 0 ? box : box.reverse());
      });
    }
    const turned = keep(new CrossSection(boxes)), shapes: Flat2[][] = turned.toPolygons().map((loop) => loop.flatMap((a, i) => {
      // An arc about the middle is a straight line here: back as a row of short ones.
      const b = loop[(i + 1) % loop.length]!, n = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / 2));
      return Array.from({ length: n }, (_, k): Flat2 => { const at = (a[0] + ((b[0] - a[0]) * k) / n) * RAD, d = a[1] + ((b[1] - a[1]) * k) / n; return [d * Math.sin(at), d * Math.cos(at)]; });
    }));
    taken = keep(new CrossSection(shapes));
    if (!keep(inner.intersect(used[0] as typeof taken)).isEmpty()) taken = keep(taken.add(keep(CrossSection.circle(MIDDLE_MM + 0.05, 24))));
  }
  // What went over the axis lies on the other side of it as well.
  const whole = keep(taken.add(keep(taken.mirror([1, 0])))), right = keep(whole.intersect([rect(0, -far, far, far)])), wider = keep(right.offset(gapMm, 'Round', 2, 32)), tidy = keep(wider.simplify(0.02));
  // Flat sides lie inside the round they stand for: made wider by that much, nothing of it is lost.
  const out = engine.Manifold.revolve(tidy.toPolygons().map((l) => l.map(([x, z]): Flat2 => [Math.max(0, x) / Math.cos(Math.PI / SIDES), z])), SIDES);
  for (const c of used) c.delete();
  return out;
}
/**
 * What a solid takes up when it is spun about the axis: its outline in (distance from the axis, height), with all that it
 * encloses. Each triangle is drawn where its corners go; a side that would sag from that by more than `SAG_MM` is halved first.
 * Its skin so drawn is a thin band round what the solid takes up, closed by the axis; made a little thicker it has no gaps, and
 * what lies inside it is filled.
 */
function spunOutline(engine: Engine, solid: Manifold): Flat2[][] {
  const { vertProperties: p, triVerts: x, numProp } = solid.getMesh(), tris: Flat2[][] = [], thick = 0.03;
  const from = (q: Vec3): number => Math.hypot(q[0], q[1]);
  let low = Infinity, high = -Infinity;
  const add = (a: Vec3, b: Vec3, c: Vec3, depth: number): void => {
    const q = [a, b, c];
    let worst = SAG_MM, at = -1;
    for (let k = 0; k < 3 && depth < 8; k++) {
      const i = q[k]!, j = q[(k + 1) % 3]!, sag = (from(i) + from(j)) / 2 - Math.hypot((i[0] + j[0]) / 2, (i[1] + j[1]) / 2);
      if (sag > worst) { worst = sag; at = k; }
    }
    if (at >= 0) {
      const i = q[at]!, j = q[(at + 1) % 3]!, k = q[(at + 2) % 3]!, m = along(i, along(j, i, -1), 0.5);
      add(i, m, k, depth + 1);
      add(m, j, k, depth + 1);
      return;
    }
    const [u, v, w] = q.map((c): Flat2 => [from(c), c[2]]) as [Flat2, Flat2, Flat2], turn = (v[0] - u[0]) * (w[1] - u[1]) - (w[0] - u[0]) * (v[1] - u[1]);
    if (Math.abs(turn) > 1e-6) return void tris.push(turn > 0 ? [u, v, w] : [u, w, v]);
    // Seen from the side it is a line: a face square to the axis, or one that stands along it.
    const ends = [u, v, w].sort((i, j) => i[0] - j[0] || i[1] - j[1]), [lo, hi] = [ends[0]!, ends[2]!], l = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
    if (l > 1e-6) { const n: Flat2 = [((lo[1] - hi[1]) / l) * 0.01, ((hi[0] - lo[0]) / l) * 0.01]; tris.push([[lo[0] - n[0], lo[1] - n[1]], [hi[0] - n[0], hi[1] - n[1]], [hi[0] + n[0], hi[1] + n[1]], [lo[0] + n[0], lo[1] + n[1]]]); }
  };
  const at = (v: number): Vec3 => { const z = p[numProp * v + 2]!; low = Math.min(low, z); high = Math.max(high, z); return [p[numProp * v]!, p[numProp * v + 1]!, z]; };
  for (let t = 0; t < x.length; t += 3) add(at(x[t]!), at(x[t + 1]!), at(x[t + 2]!), 0);
  if (!tris.length) return [];
  // Joined a few thousand at a time, which is several times as fast as all at once.
  const lots: InstanceType<Engine['CrossSection']>[] = [new engine.CrossSection([rect(-thick, low, thick, high)])];
  for (let i = 0; i < tris.length; i += LOT) lots.push(new engine.CrossSection(tris.slice(i, i + LOT)));
  const far = 1e4, band = engine.CrossSection.union(lots), wider = band.offset(thick, 'Round', 2, 16), filled = new engine.CrossSection(wider.toPolygons().filter((l) => sizeOf(l) > 0)), back = filled.offset(-thick, 'Round', 2, 16), right = back.intersect([rect(0, -far, far, far)]), tidy = right.simplify(0.02);
  const out = tidy.toPolygons().filter((l) => sizeOf(l) > 0) as Flat2[][];
  for (const c of [...lots, band, wider, filled, back, right, tidy]) c.delete();
  return out;
}
const sizeOf = (l: readonly (readonly [number, number])[]): number => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]!; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);

/* The joint, measured. */

/**
 * Whether a place on a part lies against a face of another part. Only such faces are faces of a joint. A model can carry triangles
 * that are marked as made by a cut and lie against nothing: an empty pocket, or skin that an earlier clean-up made anew. Those
 * count as skin: nothing may come through them either.
 */
function against(parts: readonly Local[], trees: (i: number) => TriTree, nearMm: number): (part: number, m: Vec3, only?: number) => boolean {
  const boxes = lazily((i: number) => boxOf(parts[i]!));
  const touches = (i: number, m: Vec3): boolean => {
    const b = boxes(i);
    if ([0, 1, 2].some((k) => m[k]! < b[k]! - nearMm || m[k]! > b[k + 3]! + nearMm)) return false;
    const t = trees(i);
    return t.idx.length > 0 && t.nearest(m[0], m[1], m[2], nearMm, nearMm) < nearMm;
  };
  return (part, m, only) => (only !== undefined ? touches(only, m) : parts.some((_, i) => i !== part && touches(i, m)));
}
/** Where two parts were one: seen from the one of them whose cut face it is all of (the limb). */
interface Seam { limb: number; other: number; /** Out of the limb into the other. */ way: Vec3; centre: Vec3; /** The cut faces of the limb there, as corners. */ faces: Vec3[][]; /** Its edge, as lines and as places along them. */ edge: [Vec3, Vec3][]; points: Vec3[] }
function seamOf(parts: readonly Local[], a: number, b: number, trees: (i: number) => TriTree, nearMm: number): Seam | null {
  const lies = against(parts, trees, nearMm);
  const seen = [[a, b], [b, a]].map(([limb, other]): (Seam & { area: number }) | null => {
    const { positions: p, indices: x, source } = parts[limb!]!;
    if (!trees(other!).idx.length) return null;
    const at = (t: number): Vec3[] => [0, 1, 2].map((k) => corner(p, x[3 * t + k]!));
    const meets = (q: Vec3[], only?: number): boolean => [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]].some((f) => {
      const n = f[0]! + f[1]! + f[2]!, m = [0, 1, 2].map((k) => (f[0]! * q[0]![k]! + f[1]! * q[1]![k]! + f[2]! * q[2]![k]!) / n) as Vec3;
      return lies(limb!, m, only);
    });
    // The faces that lie against the other part, and all that hang together with them and lie against a part: a limb can sit in two.
    const edges = new Map<number, number[]>(), key = (i: number, j: number): number => (i < j ? i * 0x4000000 + j : j * 0x4000000 + i);
    source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) { const e = key(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!), had = edges.get(e); if (had) had.push(t); else edges.set(e, [t]); } });
    const mine = new Set<number>(), open: number[] = [];
    const tried = new Set<number>();
    source.forEach((s, t) => { if (s < 0 && meets(at(t), other!)) { mine.add(t); tried.add(t); open.push(t); } });
    for (let t = open.pop(); t !== undefined; t = open.pop()) for (let k = 0; k < 3; k++) for (const n of edges.get(key(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!))!) if (!tried.has(n)) { tried.add(n); if (meets(at(n))) { mine.add(n); open.push(n); } }
    let area = 0, sum: Vec3 = [0, 0, 0];
    const faces = [...mine].map(at);
    for (const [u, v, w] of faces as [Vec3, Vec3, Vec3][]) { const n = cross(along(v, u, -1), along(w, u, -1)); area += Math.hypot(...n) / 2; sum = along(sum, n, 0.5); }
    if (area < LEAST_MM2) return null;
    // Its edge: where these faces end.
    const points: Vec3[] = [], edge: [Vec3, Vec3][] = [];
    let lengthMm = 0, centre: Vec3 = [0, 0, 0];
    for (const t of mine) for (let k = 0; k < 3; k++) {
      const i = x[3 * t + k]!, j = x[3 * t + ((k + 1) % 3)]!;
      if (edges.get(key(i, j))!.filter((n) => mine.has(n)).length > 1) continue;
      const u = corner(p, i), v = corner(p, j), l = Math.hypot(...along(u, v, -1)), n = Math.max(1, Math.ceil(2 * l));
      for (let m = 0; m < n; m++) points.push(along(u, along(v, u, -1), (m + 0.5) / n));
      edge.push([u, v]);
      lengthMm += l;
      centre = along(centre, along(u, v, 1), l / 2);
    }
    return points.length ? { limb: limb!, other: other!, way: unit(sum), centre: [centre[0] / lengthMm, centre[1] / lengthMm, centre[2] / lengthMm], faces, edge, points, area } : null;
  }).filter((s) => s !== null);
  // About the same face on both: the smaller part is the one that turns.
  const size = (s: Seam): number => Math.abs(volume(parts[s.limb]!));
  return seen.length ? seen.reduce((m, s) => (s.area < 0.9 * m.area || (s.area < 1.1 * m.area && size(s) < size(m)) ? s : m)) : null;
}

type Flat = [number, number, number];
/** A place to look from: `w` is the way out of the socket. */
interface Frame { at: Vec3; u: Vec3; v: Vec3; w: Vec3 }
const frameAt = (at: Vec3, w: Vec3): Frame => { const u = unit(cross(w, Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return { at, u, v: cross(w, u), w }; };
const seenFrom = ({ at, u, v, w }: Frame, p: Vec3): Flat => { const d = along(p, at, -1); return [dot(d, u), dot(d, v), dot(d, w)]; };
const pointIn = ({ at, u, v, w }: Frame, [x, y, z]: readonly number[]): Vec3 => along(along(along(at, u, x!), v, y!), w, z!);
/** From the frame into the world, and back. */
const placed = ({ at, u, v, w }: Frame): Mat4 => [...u, 0, ...v, 0, ...w, 0, ...at, 1];
const unplaced = ({ at, u, v, w }: Frame): Mat4 => [u[0], v[0], w[0], 0, u[1], v[1], w[1], 0, u[2], v[2], w[2], 0, -dot(at, u), -dot(at, v), -dot(at, w), 1];
/** Turned about the middle of the ball by `deg` round `axis`. */
function pose({ at }: Frame, axis: Vec3, deg: number): Mat4 {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), spin = (p: Vec3): Vec3 => along(along([c * p[0], c * p[1], c * p[2]], cross(axis, p), s), axis, dot(axis, p) * (1 - c));
  const [x, y, z] = [spin([1, 0, 0]), spin([0, 1, 0]), spin([0, 0, 1])], to = along(at, spin(at), -1);
  return [...x, 0, ...y, 0, ...z, 0, ...to, 1];
}
/** The axis that tips the way out of the socket over towards the angle `a` across. */
const axisOf = ({ u, v, w }: Frame, a: number): Vec3 => cross(w, along([Math.cos(a) * u[0], Math.cos(a) * u[1], Math.cos(a) * u[2]], v, Math.sin(a)));

/** What the socket and the neck have to stay away from; `face`: where the part lies against the other of the two. */
type Kind = 'skin' | 'third' | 'hole' | 'face';
interface Block { p: [Flat, Flat, Flat]; kind: Kind }
/** The skin of a part, its faces to the other and to a third part, and the spaces to be kept off (`hole`), near the joint. */
function blocksOf(parts: readonly Local[], part: number, other: number, trees: (i: number) => TriTree, frame: Frame, reach: number, wide: number, nearMm: number, keepOff: readonly TriMesh[]): Block[] {
  // Only what lies beside the axis, as far as the widest socket can come to it.
  const out: Block[] = [], { positions: p, indices: x, source } = parts[part]!, near = (q: readonly Vec3[]): boolean => {
    if (![0, 1, 2].every((k) => Math.min(q[0]![k]!, q[1]![k]!, q[2]![k]!) < frame.at[k]! + reach && Math.max(q[0]![k]!, q[1]![k]!, q[2]![k]!) > frame.at[k]! - reach)) return false;
    const flat = q.map((c) => seenFrom(frame, c));
    return [0, 1].every((k) => Math.min(flat[0]![k]!, flat[1]![k]!, flat[2]![k]!) < wide && Math.max(flat[0]![k]!, flat[1]![k]!, flat[2]![k]!) > -wide);
  };
  const add = (q: readonly Vec3[], kind: Kind): void => { out.push({ p: q.map((c) => seenFrom(frame, c)) as [Flat, Flat, Flat], kind }); };
  const lies = against(parts, trees, nearMm);
  source.forEach((from, t) => {
    const whole = [0, 1, 2].map((k) => corner(p, x[3 * t + k]!));
    if (!near(whole)) return;
    if (from >= 0) return add(whole, 'skin');
    // A large face can lie against several parts: piece by piece.
    const open = [whole];
    for (let q = open.pop(); q; q = open.pop()) {
      const sides = [0, 1, 2].map((k) => Math.hypot(...along(q![k]!, q![(k + 1) % 3]!, -1))), k = sides.indexOf(Math.max(...sides));
      if (sides[k]! > 1.5) {
        const [a, b, c] = [q[k]!, q[(k + 1) % 3]!, q[(k + 2) % 3]!], m = along(a, along(b, a, -1), 0.5);
        for (const half of [[a, m, c], [m, b, c]]) if (near(half)) open.push(half);
      } else {
        const m = [0, 1, 2].map((i) => (q![0]![i]! + q![1]![i]! + q![2]![i]!) / 3) as Vec3;
        add(q, lies(part, m, other) ? 'face' : lies(part, m) ? 'third' : 'skin');
      }
    }
  });
  for (const m of keepOff) for (let t = 0; t < m.indices.length; t += 3) { const q = [0, 1, 2].map((k) => corner(m.positions, m.indices[t + k]!)); if (near(q)) add(q, 'hole'); }
  return out;
}
/** How far the part of a triangle between two heights is from the line at (u, v), at most `most`. As in magnets.ts, which keeps it to itself. */
function beside(p: readonly Flat[], u: number, v: number, from: number, to: number, most: number): number {
  let poly: Flat[] = [...p];
  for (const [at, sign] of [[from, 1], [to, -1]] as const) {
    const next: Flat[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]!, da = sign * (a[2] - at), db = sign * (b[2] - at);
      if (da >= 0) next.push(a);
      if (da >= 0 !== db >= 0) { const f = da / (da - db); next.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), at]); }
    });
    poly = next;
  }
  if (!poly.length) return most;
  let best = most, plus = 0, minus = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!, du = b[0] - a[0], dv = b[1] - a[1], turn = du * (v - a[1]) - dv * (u - a[0]);
    if (turn > 1e-9) plus++;
    if (turn < -1e-9) minus++;
    const f = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)));
    best = Math.min(best, Math.hypot(u - a[0] - f * du, v - a[1] - f * dv));
  });
  return poly.length > 2 && (plus === 0) !== (minus === 0) ? 0 : best;
}
/** What is nearer than `need` to the line at (u, v) between two heights, of what the joint has to stay away from. */
function room(blocks: readonly Block[], u: number, v: number, from: number, to: number, need: number): { mm: number; kind: Kind } | null {
  let least = need, kind: Kind | null = null;
  for (const b of blocks) {
    const [p, q, r] = b.p;
    if (b.kind === 'face' || Math.max(p[2], q[2], r[2]) < from || Math.min(p[2], q[2], r[2]) > to || Math.min(p[0], q[0], r[0]) > u + least || Math.max(p[0], q[0], r[0]) < u - least || Math.min(p[1], q[1], r[1]) > v + least || Math.max(p[1], q[1], r[1]) < v - least) continue;
    const d = beside(b.p, u, v, from, to, least);
    if (d < least) { least = d; kind = b.kind; }
  }
  return kind && { mm: least, kind };
}

/**
 * One of the two ways round: the ball on part `ball`, the socket in part `socket`. Heights go out of the socket into the ball's part,
 * from the middle of the seam, which rises from `low` to `high`. `limbUp`: 1 where the limb has the ball, -1 where it has the socket.
 */
interface Side { ball: number; socket: number; limbUp: 1 | -1; frame: Frame; low: number; high: number; spread: number; radius: { least: number; mean: number; most: number }; seam: Flat[]; blocks: { ball: Block[]; socket: Block[] }; /** Places found before, for the same sizes. */ places: Map<string, Place | No> }
interface No { why: NoBall; text: string }
interface Place { u: number; v: number; /** The height of the middle of the ball. */ raise: number; /** How far the cup stands out of its part into the other one. */ out: number }

const LOCKED: No = { why: 'locked', text: 'One of these parts is locked, so they stay as they are.' }, SHUT: No = { why: 'locked', text: 'A part beside this joint is locked, and the room for turning would be taken out of it.' };
const HOLE = 'A hole, a seat or another connector is in the way of a ball joint here.', THIRD = 'A third part meets these two where the ball joint would go.';
/** A cup that stands in a hollow of the other part needs room there for its lips to open when the ball goes in. */
const hollowOf = ({ outer, lip }: Shape): number => outer + lip.undercutMm;
/** How far from the axis the top of the cup comes when the part with the ball leans over it. */
const cupReach = ({ outer, top }: Pick<Shape, 'outer' | 'top'>, turnDeg: number, gapMm: number): number => gapMm + (turnDeg * RAD >= Math.atan2(top, outer) ? Math.hypot(outer, top) : outer * Math.cos(turnDeg * RAD) + top * Math.sin(turnDeg * RAD));
/** And how high above the middle of the ball. */
const cupRise = ({ outer, top }: Shape, turnDeg: number, gapMm: number): number => gapMm + top * Math.cos(turnDeg * RAD) + outer * Math.sin(turnDeg * RAD);
/**
 * Where the ball can lie for this size: its axis over the middle of the seam, or as near to it as there is room, and its middle as
 * high as the top of the cup may come (`level`), or lower where the socket would else find no hold in a recess.
 *
 * `lift`: the middle of the ball goes as far into the limb as lets the limb tip without swinging out over the seam. A limb of radius
 * e that tips by a about a point h inside it reaches e / cos a - h tan a at the seam: no further than e when h is e tan(a / 2). With
 * the ball on the limb the cup then stands out of its part, into a hollow in the limb.
 */
function placeFor(side: Side, s: Shape, turnDeg: number, level: number, lift: boolean, sizes: BallSizes, name: string): Place | No {
  const key = [s.r, s.R, s.lip.gripDeg, s.neck, turnDeg, level, lift].join(), had = side.places.get(key);
  if (had) return had;
  const got = placeAt(side, s, turnDeg, level, lift, sizes, name);
  side.places.set(key, got);
  return got;
}
function placeAt({ limbUp, low, high, seam, radius, blocks }: Side, s: Shape, turnDeg: number, level: number, lift: boolean, sizes: BallSizes, name: string): Place | No {
  const inside = lift ? radius.most * Math.tan((turnDeg * RAD) / 2) : 0, out = limbUp > 0 && inside > 0 ? inside + s.top + sizes.gapMm : 0;
  if (lift && !(out < s.deep - 2 && inside > (limbUp > 0 ? 0 : sizes.gapMm + s.top))) return { why: 'no-turn', text: `There is no room for ${name} to lie further inside the part that turns.` };
  const { wallMm, rimMm, leastMm, gapMm } = sizes, need = s.pit + besideOf(sizes, wallMm), narrow = `The part with the socket is too narrow for ${name}: ${mm(2 * need)} are needed for the socket and the wall round it.`;
  // The limb is as wide as the seam: its skin starts there. The other part goes on beyond it.
  const wide = limbUp > 0 ? Math.max(s.pit + besideOf(sizes, leastMm), cupReach(out ? { outer: hollowOf(s), top: s.top } : s, turnDeg, gapMm) + rimMm) : need;
  let first: No | null = null;
  const no = (at: { kind: Kind }, why: NoBall, text: string): void => { first ??= at.kind === 'hole' ? { why: 'cut-near', text: HOLE } : at.kind === 'third' ? { why: 'three-parts', text: THIRD } : { why, text }; };
  const spots: Flat2[] = [[0, 0]];
  // In the middle, and in three rings round it, out to a third of the way to the seam.
  const step = Math.max(1, radius.mean / 10);
  for (let d = 1; d <= 3 && d * step <= 0.3 * radius.mean; d++) for (let k = 0; k < 6 * d; k++) spots.push([d * step * Math.cos((k * Math.PI) / (3 * d)), d * step * Math.sin((k * Math.PI) / (3 * d))]);
  for (const [u, v] of spots) {
    const edge = seam.reduce((m, q) => Math.min(m, Math.hypot(q[0] - u, q[1] - v)), Infinity);
    if (edge < wide) { no({ kind: 'skin' }, 'small-face', `The face where these parts meet is too small for ${name}: it needs ${mm(2 * wide)} across, and there is ${mm(2 * edge)}.`); continue; }
    // The face of the socket's part under the cup: its foot has to stand in the part, also where that lies deep in a recess.
    let floor = Infinity;
    for (const b of blocks.socket) if (b.kind === 'face' && beside(b.p, u, v, -Infinity, Infinity, s.outer) < s.outer) floor = Math.min(floor, b.p[0][2], b.p[1][2], b.p[2][2]);
    if (floor === Infinity) { no({ kind: 'skin' }, 'small-face', `The face where these parts meet has no room for ${name} in its middle.`); continue; }
    const raise = Math.min(limbUp > 0 ? level + (out ? inside : -gapMm - s.top) : level - Math.max(inside, gapMm + s.top), floor + s.deep - 0.3), foot = raise - s.deep;
    const by = low - 1 > foot ? room(blocks.socket, u, v, foot, low - 1, need) : null;
    if (by) { no(by, 'thin-beside', narrow); continue; }
    const under = room(blocks.socket, u, v, foot - 2 * wallMm, foot, s.pit);
    if (under) { no(under, 'thin-behind', `The part with the socket is too thin for ${name}: the socket goes ${mm(Math.max(low, high) - foot + wallMm)} deep, and less than ${mm(wallMm)} would be left behind it.`); continue; }
    const root = Math.max(high, raise + cupRise(s, turnDeg, gapMm)), hold = room(blocks.ball, u, v, root, sizes.key ? raise + keyLong(s.r, keySpring(2 * s.r, s.neck, sizes.key).slitTo, root - raise, sizes.key) + wallMm : root + ROOT_MM, s.neck + wallMm);
    if (hold) { no(hold, 'thin-ball', `The part with the ball is too thin for ${name}: its neck is ${mm(2 * s.neck)} thick and needs a wall round its foot.`); continue; }
    return { u, v, raise, out: Math.max(0, raise + s.top + gapMm - level) * (out ? 1 : 0) };
  }
  return first!;
}

/* What can be chosen. */

const NAME = (ballMm: number): string => `a ball of ${+ballMm.toFixed(1)} mm`;
const APART: No = { why: 'apart', text: 'These two parts do not meet in a cut face, so there is no place for a ball joint.' }, BENT: No = { why: 'not-flat', text: 'The seam between these parts goes up and down too much for a ball joint: one part could not turn on the other.' };
const isNo = <T extends object>(q: T | No): q is No => 'why' in q;
const lyingAt = (w: Vec3, up: Vec3 | undefined): boolean => !!up && Math.abs(dot(w, unit(up))) < Math.cos(LYING_DEG * RAD);
const cutTree = (part: Local): TriTree => {
  const cut: number[] = [];
  part.source.forEach((s, t) => { if (s < 0) cut.push(part.indices[3 * t]!, part.indices[3 * t + 1]!, part.indices[3 * t + 2]!); });
  return new TriTree(part.positions, Uint32Array.from(cut));
};
/** What was found for the same parts before: choosing and then making looks at them twice. */
const FOUND = new WeakMap<readonly Local[], { key: string; sizes: BallSizes; keepOff: readonly TriMesh[] | undefined; found: { seam: Seam; sides: Side[] } | No }[]>();
function sidesOf(parts: readonly Local[], a: number, b: number, sizes: BallSizes, options: BallOptions, most: number, trees = lazily((i: number) => cutTree(parts[i]!))): { seam: Seam; sides: Side[] } | No {
  const key = [a, b, most].join(), list = FOUND.get(parts) ?? [], had = list.find((q) => q.key === key && q.sizes === sizes && q.keepOff === options.keepOff);
  if (had) return had.found;
  const found = sidesNew(parts, a, b, sizes, options, most, trees);
  FOUND.set(parts, [...list, { key, sizes, keepOff: options.keepOff, found }]);
  return found;
}
function sidesNew(parts: readonly Local[], a: number, b: number, sizes: BallSizes, options: BallOptions, most: number, trees: (i: number) => TriTree): { seam: Seam; sides: Side[] } | No {
  const [p, q] = [boxOf(parts[a]!), boxOf(parts[b]!)];
  if ([0, 1, 2].some((k) => p[k]! > q[k + 3]! + sizes.nearMm || q[k]! > p[k + 3]! + sizes.nearMm)) return APART;
  const seam = seamOf(parts, a, b, trees, sizes.nearMm);
  if (!seam) return APART;
  const sides = [seam.limb, seam.other].map((ball): Side => {
    const socket = ball === a ? b : a, frame = frameAt(seam.centre, ball === seam.limb ? back(seam.way) : seam.way), flat = seam.points.map((c) => seenFrom(frame, c)), far = flat.map((c) => Math.hypot(c[0], c[1]));
    const heights = flat.map((c) => c[2]).sort((x, y) => x - y), part = (f: number): number => heights[Math.round(f * (heights.length - 1))]!, mean = far.reduce((m, d) => m + d, 0) / far.length, reach = most * (1 + sizes.slotDeep) + 10, look = (part: number): Block[] => blocksOf(parts, part, part === ball ? socket : ball, trees, frame, reach, 0.3 * mean + most / 2 + sizes.lipMm + sizes.freeMm + sizes.wallMm + sizes.rimMm + 2, sizes.nearMm, options.keepOff ?? []);
    return { ball, socket, limbUp: ball === seam.limb ? 1 : -1, frame, low: part(0), high: part(1), spread: (part(0.98) - part(0.02)) / 2, radius: { least: Math.min(...far), mean, most: Math.max(...far) }, seam: flat, blocks: { ball: look(ball), socket: look(socket) }, places: new Map() };
  });
  if (sides[0]!.spread > sizes.flat * sides[0]!.radius.mean) return BENT;
  return { seam, sides };
}
/** How high the top of the cup may come: half way up a seam that rises and falls, so that it swings out least on both sides, or level with its lowest place. */
const levelsOf = ({ low, high }: Side): number[] => (high - low > 0.5 ? [(low + high) / 2, low] : [low]);
const lipFor = (side: Side, ballMm: number, sizes: BallSizes, options: BallOptions): { f: BallFilament; lying: boolean; lip: BallLip } => {
  const f = sizes.key ? { ...options.filament(side.socket), roomMm: 0 } : options.filament(side.socket), lying = lyingAt(side.frame.w, options.up?.(side.socket));
  return { f, lying, lip: sizes.key ? keySpring(ballMm, sizes.neck * (ballMm / 2), sizes.key) : ballLip(ballMm, f, sizes, lying) };
};
/** The sides on which this ball fits, the thicker part with the socket first; or why it fits on neither. By measuring only. */
function fitting(parts: readonly Local[], sides: readonly Side[], ballMm: number, turnDeg: number, sizes: BallSizes, options: BallOptions): Side[] | No {
  let no: No | null = null;
  const fit: Side[] = [];
  for (const side of [...sides].sort((x, y) => Math.abs(volume(parts[y.socket]!)) - Math.abs(volume(parts[x.socket]!)))) {
    const { f, lip } = lipFor(side, ballMm, sizes, options), shape = shapeOf(ballMm, lip, f.roomMm, turnDeg, sizes), places = levelsOf(side).flatMap((level) => (turnDeg > 0 ? [true, false] : [false]).map((lift) => placeFor(side, shape, turnDeg, level, lift, sizes, NAME(ballMm))));
    if (places.some((p) => !isNo(p))) fit.push(side);
    else no ??= places.filter(isNo).pop()!;
  }
  return fit.length ? fit : no ?? APART;
}
/** Whether there is room for this ball to lie so that the limb can tip: by measuring only. */
function tipping(sides: readonly Side[], ballMm: number, sizes: BallSizes, options: BallOptions): boolean {
  const turnDeg = Math.min(TIPS_DEG, Math.max(...sizes.turnsDeg));
  return turnDeg > 0 && sides.some((side) => {
    const { f, lip } = lipFor(side, ballMm, sizes, options), shape = shapeOf(ballMm, lip, f.roomMm, turnDeg, sizes);
    return shape.neck >= sizes.leastNeck * shape.r && levelsOf(side).some((level) => [true, ...(side.limbUp < 0 ? [false] : [])].some((lift) => !isNo(placeFor(side, shape, turnDeg, level, lift, sizes, NAME(ballMm)))));
  });
}
/** The sizes in the order they are tried: those with which the joint can tip first, the largest first among them. */
const inOrder = (ballsMm: readonly number[], tips: (ballMm: number) => boolean): number[] => { const all = [...ballsMm].sort((x, y) => y - x), first = all.filter(tips); return [...first, ...all.filter((d) => !first.includes(d))]; };
const check = (ballMm: number, { customMm: [from, to] }: BallSizes): void => { if (!(ballMm >= from && ballMm <= to)) throw new MeshError('bad-pick', `A ball has to be ${from} to ${to} mm across.`); };
/**
 * For the list a ball is chosen from: which of the common sizes fit between two parts, which part gets the socket, and in plain
 * words why one does not fit. `largest`: the largest that fits; `best`: the one that is taken when none is asked for, the largest
 * with which the joint can tip. By measuring; `connectWithBall` has the last word.
 */
export function ballChoices(parts: readonly Local[], a: number, b: number, sizes: BallSizes, options: BallOptions, ask: BallAsk = {}): { choices: BallChoice[]; largest: number | null; best: number | null } {
  const found = sidesOf(parts, a, b, sizes, options, Math.max(...sizes.ballsMm)), sides = isNo(found) ? [] : found.sides.filter((s) => ask.socket === undefined || s.socket === ask.socket);
  const choices = sizes.ballsMm.map((ballMm): BallChoice => {
    const fit = isNo(found) ? found : fitting(parts, sides, ballMm, 0, sizes, options);
    return isNo(fit) ? { ballMm, fits: false, tips: false, socket: null, ...fit } : { ballMm, fits: true, tips: tipping(fit, ballMm, sizes, options), socket: fit[0]!.socket, why: null, text: '' };
  });
  const fits = choices.filter((c) => c.fits), order = inOrder(fits.map((c) => c.ballMm), (d) => fits.find((c) => c.ballMm === d)!.tips);
  return { choices, largest: fits.length ? Math.max(...fits.map((c) => c.ballMm)) : null, best: order[0] ?? null };
}

/* Making it. */

/**
 * Makes the joints that are asked for (`asks`, the lower part number first), one after the other in the order of the parts. Parts
 * without one, and joints that do not work, stay as they are, and the joint says why. Pegs for the other joints come afterwards:
 * `pegParts` with `ballOver`.
 */
export function connectWithBall(engine: Engine, given: readonly Local[], sizes: BallSizes, asks: (a: number, b: number) => BallAsk | undefined, options: BallOptions): { parts: Local[]; joints: BallJoint[] } {
  let parts = given;
  const joints: BallJoint[] = [], spaces: TriMesh[] = [];
  const kept = options.kept ?? [], list = given.flatMap((_, a) => given.slice(a + 1).flatMap((__, k) => { const b = a + 1 + k, ask = asks(a, b); return ask ? [{ a, b, ask, held: kept.length ? heldAt(given, a, b, sizes, options) : undefined }] : []; }));
  for (const { a, b, ask, held } of [...list.filter((q) => q.held), ...list.filter((q) => !q.held)]) {
    if (ask.ballMm !== undefined) check(ask.ballMm, sizes);
    const made = withSolids((own) => makeOne(engine, own, parts, a, b, sizes, held?.ball ? { ...ask, ballMm: held.ball.ballMm, turnDeg: held.ball.turnDeg } : ask, spaces.length ? { ...options, keepOff: [...(options.keepOff ?? []), ...spaces] } : options, held));
    parts = made.parts;
    joints.push(made.joint);
    spaces.push(...made.joint.spaces);
  }
  return { parts: [...parts], joints: joints.sort((p, q) => p.parts[0] - q.parts[0] || p.parts[1] - q.parts[1]) };
}
/** The joint that a locked part keeps where these two meet. */
function heldAt(parts: readonly Local[], a: number, b: number, sizes: BallSizes, options: BallOptions): KeptBall | undefined {
  const found = sidesOf(parts, a, b, sizes, options, Math.max(...sizes.ballsMm));
  return isNo(found) ? undefined : keptIn(options.kept!, found.seam.centre);
}
const SAME_MM = 0.05, keptIn = (kept: readonly { balls?: readonly KeptBall[] }[], at: Vec3): KeptBall | undefined => kept.flatMap((k) => k.balls ?? []).find((q) => q.ball && Math.hypot(...along(q.at, at, -1)) < SAME_MM);
/** The choices by hand for `pegParts` afterwards: no pegs where there is a ball joint. */
export const ballOver = (joints: readonly BallJoint[], or?: (a: number, b: number) => PegOverride | undefined) => (a: number, b: number): PegOverride | undefined => (joints.some((j) => j.made && j.parts.includes(a) && j.parts.includes(b)) ? { mode: 'off' } : or?.(a, b));

interface Spot { at: Vec3; normal: Vec3; /** From the seam, up to what was asked; further off it counts as that far. */ far: number }
/**
 * The skin of a part in a round column along the joint, in small pieces, each with how far it is from the seam, up to `most`. Cut faces
 * that lie against nothing are skin as well; they are looked at in pieces twice as wide, for most of them lie against another part.
 */
function skinNear({ positions: p, indices: x, source }: Local, frame: Frame, radius: number, low: number, high: number, seam: readonly Vec3[], most: number, lies: (m: Vec3) => boolean): Spot[] {
  // The seam in boxes of that size, so that only what is near a piece is looked at.
  const cells = new Map<number, Vec3[]>(), cell = (v: number): number => Math.floor(v / most) & 0x3ff, key = (i: number, j: number, k: number): number => (i & 0x3ff) | ((j & 0x3ff) << 10) | ((k & 0x3ff) << 20);
  for (const e of seam) { const at = key(cell(e[0]), cell(e[1]), cell(e[2])), list = cells.get(at); if (list) list.push(e); else cells.set(at, [e]); }
  const fromSeam = (q: Vec3): number => {
    const x = cell(q[0]), y = cell(q[1]), z = cell(q[2]);
    let least = most ** 2;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const list = cells.get(key(x + i, y + j, z + k));
      if (list) for (const e of list) least = Math.min(least, (e[0] - q[0]) ** 2 + (e[1] - q[1]) ** 2 + (e[2] - q[2]) ** 2);
    }
    return Math.sqrt(least);
  };
  const out: Spot[] = [], far = Math.hypot(radius, Math.max(Math.abs(low), Math.abs(high))) + PIECE_MM, inside = (q: Vec3): boolean => { const [u, v, z] = seenFrom(frame, q); return z > low && z < high && Math.hypot(u, v) < radius; };
  source.forEach((s, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => corner(p, x[3 * t + k]!)) as [Vec3, Vec3, Vec3];
    if ([0, 1, 2].some((k) => Math.min(a[k]!, b[k]!, c[k]!) > frame.at[k]! + far || Math.max(a[k]!, b[k]!, c[k]!) < frame.at[k]! - far)) return;
    const u = along(b, a, -1), v = along(c, a, -1), n = Math.max(1, Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...along(u, v, -1))) / (s < 0 ? 2 * PIECE_MM : PIECE_MM))), normal = unit(cross(u, v));
    if (!dot(normal, normal)) return;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2 * (n - i) - 1; j++) {
      const over = j & 1, q = along(along(a, u, (i + (over ? 2 : 1) / 3) / n), v, ((j >> 1) + (over ? 2 : 1) / 3) / n);
      if (inside(q) && (s >= 0 || !lies(q))) out.push({ at: q, normal, far: fromSeam(q) });
    }
  });
  return out;
}
/** Something that is taken out of a part, for asking what that does to its skin. */
class Hollow {
  private readonly low: Vec3;
  private readonly high: Vec3;
  private tree: TriTree | null = null;
  constructor(readonly solid: Manifold) {
    const { min, max } = solid.boundingBox();
    this.low = [min[0], min[1], min[2]];
    this.high = [max[0], max[1], max[2]];
  }
  private near(p: Vec3, by: number): boolean { return [0, 1, 2].every((k) => p[k]! >= this.low[k]! - by && p[k]! <= this.high[k]! + by); }
  private get faces(): TriTree { return (this.tree ??= (() => { const m = meshOf(this.solid); return new TriTree(m.positions, m.indices); })()); }
  /** Which of these places lie in it. */
  holds(spots: readonly Spot[]): boolean[] {
    const out = spots.map(() => false), which = spots.map((_, i) => i).filter((i) => this.near(spots[i]!.at, 0));
    if (which.length) this.solid.windingNumber(which.map((i) => spots[i]!.at)).forEach((n, k) => { out[which[k]!] = n !== 0; });
    return out;
  }
  /** Whether it lies nearer than `reach` behind a piece of skin. */
  behind({ at, normal }: Spot, reach: number): boolean {
    if (reach <= 0.05 || !this.near(at, reach)) return false;
    let met = false;
    this.faces.ray(along(at, normal, -0.01), back(normal), (_, far) => { if (far <= reach) met = true; }, reach);
    return met;
  }
  /** Whether a place is in it, or nearer to it than `reach`. */
  nearer(p: Vec3, reach: number): boolean { return this.near(p, reach) && (this.faces.nearest(p[0], p[1], p[2], reach) < reach || this.solid.windingNumber([p])[0] !== 0); }
}

/**
 * A way to make it that passed its checks on the parts near the seam. `bowl`: the room for turning, out of all parts that stay.
 * `ballTools`, `socketTools`: all that is taken out of the two. `root`: the height of the top of the neck, from the middle of the ball.
 */
interface Plan { side: Side; ballMm: number; lying: boolean; frame: Frame; shape: Shape; turnDeg: number; out: number; /** Within this of the middle of the ball all the room for turning is there. */ near: number; bowl: Manifold; ballTools: Manifold[]; socketTools: Manifold[]; root: number; /** How far from the seam skin of the parts that stay is gone or too thin to print. */ openMm: number }

function makeOne(engine: Engine, own: Own, parts: readonly Local[], a: number, b: number, sizes: BallSizes, ask: BallAsk, options: BallOptions, held?: KeptBall): { parts: readonly Local[]; joint: BallJoint } {
  const M = engine.Manifold, groove = Math.max(0, ask.openMm ?? sizes.grooveMm);
  const none = ({ why, text }: No, ballMm = ask.ballMm ?? 0, largest?: number, at: Vec3 = [0, 0, 0]): { parts: readonly Local[]; joint: BallJoint } => ({
    parts,
    joint: { parts: [a, b], ball: null, socket: null, moves: null, ballMm, at, way: [0, 0, 1], why, text: text + (largest ? ` The largest common size that fits is ${mm(largest)}.` : ask.ballMm !== undefined && why !== 'apart' && why !== 'not-flat' ? ' None of the common sizes fits.' : ''), ...(largest && { largest }), turnDeg: 0, turns: [], twistDeg: [0, 0], grooveMm: 0, neckMm: 0, made: false, printing: [], spaces: [], takes: [] },
  });
  const kept = options.kept ?? [];
  const trees = lazily((i: number) => cutTree(parts[i]!)), found = sidesOf(parts, a, b, sizes, options, Math.max(ask.ballMm ?? 0, ...sizes.ballsMm), trees);
  if (isNo(found)) return none(found);
  if (!held && kept.some((k) => k.part === a || k.part === b)) return none(LOCKED, ask.ballMm, undefined, found.seam.centre);
  const { seam } = found, { limb } = seam, sides = found.sides.filter((s) => (ask.socket === undefined || s.socket === ask.socket) && (!held?.ball || dot(s.frame.w, held.ball.way) > 0)), bodies = lazily((i: number) => prepare(engine, parts[i]!, own)), riders = ridersOf(parts, seam, trees, sizes.nearMm);
  const most = Math.min(MOST_DEG, ask.turnDeg ?? Infinity), turns = [...(ask.turnDeg !== undefined ? [most] : []), ...sizes.turnsDeg.filter((d) => d < most || (ask.turnDeg === undefined && d <= most))];
  if (!sides.length || !turns.length) return none(APART);

  // The seam as the limb sees it: `way` out of it. What the limb sends on past the furthest place of its seam, into the other part, is only in the way of turning.
  const from = frameAt(seam.centre, seam.way), loop = seam.points.map((c) => seenFrom(from, c)), ends = [Math.min(...loop.map((q) => q[2])), Math.max(...loop.map((q) => q[2]))] as const, wide = Math.max(...loop.map((q) => Math.hypot(q[0], q[1])));
  const sunk = Math.max(0, ...seam.faces.flat().map((c) => seenFrom(from, c)[2] - ends[1])), largest = (ask.ballMm ?? Math.max(...sizes.ballsMm)) / 2, across = wide + groove + 0.3 * sides[0]!.radius.mean;
  // How far from the seam anything is made or taken away: the room for turning, the socket with its wall, the neck with its foot.
  const deepest = Math.max((wide + groove) * Math.sin(turns[0]! * RAD) + 3, largest * (2 + sizes.slotDeep) + 3 * sizes.wallMm, (LONG + 1) * largest + 4 + ROOT_MM) + ends[1] - ends[0] + sunk + 2;
  const reach = Math.hypot(across, deepest) + 4 + 0.3 * sides[0]!.radius.mean, box = own(own(M.cube([2 * reach, 2 * reach, 2 * reach], true)).translate(seam.centre));
  const whole = lazily((i: number) => { const list = bodies(i).bodies.map((q) => q.solid()); return list.length === 1 ? list[0]! : own(M.union(list)); }), crop = lazily((i: number) => own(whole(i).intersect(box)));
  const still = parts.map((_, i) => i).filter((i) => i !== limb && !riders.includes(i) && [0, 1, 2].every((k) => { const q = boxOf(parts[i]!); return q[k]! < seam.centre[k]! + reach && q[k + 3]! > seam.centre[k]! - reach; }));
  const keep = (options.keepOff ?? []).map((m) => own(new M(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }))));
  const lies = against(parts, trees, sizes.nearMm), skin = lazily((i: number) => skinNear(parts[i]!, from, across + 1.5, -deepest, deepest, seam.points, groove + 2, (m) => lies(i, m)));
  // The face the parts meet in, seen along the way of the joint.
  const face = outlineOf(engine, seam, from), post = (wider: number, low: number, high: number): Manifold => {
    const flat = new engine.CrossSection(face), more = flat.offset(wider, 'Round', 2, 32), out = own(own(own(more.extrude(high - low)).translate([0, 0, low])).transform(placed(from)));
    flat.delete();
    more.delete();
    return out;
  };
  const plug = sunk < 0.3 ? null : post(0.05, ends[1], ends[1] + sunk + 0.5), level = plug ? own(crop(limb).subtract(plug)) : crop(limb);
  const zone = post(groove, ends[0] - deepest, ends[1] + deepest);
  /** How far round a place of the seam the limb is looked at. */
  const farOf = (u: number, v: number): number => Math.hypot(wide + groove + Math.hypot(u, v), deepest) + 1.5;
  /** The outline of the limb, and of all that hangs on it, spun about the axis of the joint through a place of the seam; heights as the limb sees them. */
  const spun = lazily((key: string) => {
    const [u, v] = key.split(',').map(Number) as [number, number], frame = { ...from, at: pointIn(from, [u, v, 0]) }, far = farOf(u, v);
    const near = own(own(M.sphere(far, 64)).translate(frame.at)), mover = riders.length ? own(M.union([level, ...riders.map(crop)])) : level;
    return spunOutline(engine, own(own(mover.intersect(near)).transform(unplaced(frame))));
  });
  /** The same as a side sees it, from the middle of its ball. */
  const outlineFor = (side: Side, { u, v, raise }: Place): Flat2[][] => {
    const [x, y, z] = seenFrom(from, pointIn(side.frame, [u, v, raise])), same = dot(side.frame.w, from.w) > 0;
    return spun([x, y].map((d) => +d.toFixed(3)).join()).map((loop) => (same ? loop.map(([d, h]): Flat2 => [d, h - z]) : loop.map(([d, h]): Flat2 => [d, z - h]).reverse()));
  };

  /** Whether the limb can turn all the way round on the spot with the room there is by the seam: not so where the seam is not round or not flat, whatever the ball. */
  let spins = true;
  const { least, most: widest } = sides[0]!.radius, oval = widest - least + sizes.gapMm;
  // An oval has to open to a round of its longest side: where that is what is missing, how much is known.
  const BLUNT: No = { why: 'no-turn', text: `The seam between these parts is not round and flat enough for a ball joint: to turn on the spot, the part would need more room than a seam that is open by ${mm(groove)} gives.${oval > groove + 0.5 ? ` From its middle the seam reaches ${mm(least)} one way and ${mm(widest)} another, so it would have to be opened by about ${mm(Math.ceil(2 * oval) / 2)} where it is narrowest.` : ''}` };
  /** One size on one side, tipping by `turnDeg`, with the top of the cup at `level`: all of it made and checked on the parts near the seam. */
  const tryOne = (side: Side, ballMm: number, turnDeg: number, top: number, lift: boolean): Plan | No => {
    const { f, lying, lip } = lipFor(side, ballMm, sizes, options), shape = shapeOf(ballMm, lip, f.roomMm, turnDeg, sizes), name = NAME(ballMm), { gapMm, wallMm, rimMm, leastMm } = sizes;
    if (shape.neck < sizes.leastNeck * shape.r) return { why: 'no-turn', text: `Tipping ${turnDeg}° to every side would leave ${name} a neck of only ${mm(2 * shape.neck)}.` };
    const place = placeFor(side, shape, turnDeg, top, lift, sizes, name);
    if (isNo(place)) return place;
    const frame: Frame = { ...side.frame, at: pointIn(side.frame, [place.u, place.v, place.raise]) }, at = placed(frame), up = side.high - place.raise + 2, limbHasBall = side.limbUp > 0;
    const round = (loops: Flat2[][], gap = gapMm): Manifold => own(own(sweepSolid(engine, loops, turnDeg, gap)).transform(at));
    // What the two take out of each other: the cup where the part with the ball leans over it, and the neck where it leans in the mouth of the socket.
    const cupRoom = round([bar(place.out ? hollowOf(shape) : shape.outer, -shape.deep, shape.top)]), neckRoom = round([bar(shape.neck, 0, up)]), pit = own(own(roundSolid(engine, shape.pit, -shape.deep, up)).transform(at));
    const outline = outlineFor(side, place), mine = limbHasBall ? [bar(shape.neck, 0, up), arc(shape.r, -90, 90)] : [bar(shape.outer, -shape.deep, shape.top)];
    // All the room it needs lies where it may be taken, by the seam: then it does turn as far as this, every way.
    const more = own(round(outline, -LESS_MM).subtract(zone));
    if (still.some((i) => common(more, crop(i)) > MORE_MM3)) {
      spins &&= turnDeg > 0;
      return turnDeg > 0 ? { why: 'no-turn', text: `To tip ${turnDeg}° to every side, the seam round ${name} would have to be opened more than ${mm(groove)} wide.` } : BLUNT;
    }
    const bowl = own(round([...outline, ...mine]).intersect(zone)), hollow = new Hollow(bowl);
    // What a locked part had given up when it was locked is part of it; it gives up nothing else.
    if (still.some((i) => i !== a && i !== b && kept.some((k) => k.part === i && !keptIn([k], seam.centre)) && common(bowl, crop(i)) > 1e-3)) return SHUT;

    const ballTools = [cupRoom, ...(limbHasBall ? (plug ? [plug] : []) : [bowl])], socketTools = [pit, neckRoom, ...(limbHasBall ? [bowl] : plug ? [plug] : [])];
    if (keep.some((k) => [bowl, pit, cupRoom, neckRoom].some((t) => common(t, k) > 1e-3))) return { why: 'cut-near', text: HOLE };

    // What shows of it: skin that is gone, and skin with too little left behind it. Away from the seam there must be neither.
    const rest = limbHasBall ? side.socket : side.ball, restIs = limbHasBall ? 'socket' : 'ball', thin: No = { why: restIs === 'socket' ? 'thin-behind' : 'thin-ball', text: `The part the other one turns on is too thin for ${name} to tip ${turnDeg}°: the room for turning would come through its skin.` };
    let openMm = 0;
    for (const i of still) {
      const spots = skin(i), gone = hollow.holds(spots);
      for (let k = 0; k < spots.length; k++) {
        const s = spots[k]!;
        if (!gone[k] && !(s.far > 0.4 && hollow.behind(s, leastMm))) continue;
        // By the seam it only widens it, which is measured in the end. Never wider than was asked.
        if (s.far > groove + 0.1) return i === rest ? thin : { why: 'three-parts', text: `${THIRD.slice(0, -1)}: the room for turning would ${gone[k] ? 'come through its skin' : 'leave its skin too thin'}.` };
        if (gone[k] || hollow.behind(s, LINE_MM)) openMm = Math.max(openMm, s.far);
      }
    }
    // The two parts themselves, and what their own hollows leave of their skin.
    const hollows: [number, Manifold[], number, No][] = [
      [side.ball, [cupRoom], rimMm - 0.1, { why: 'thin-ball', text: `The part with the ball is too thin for ${name}: the hollow that the socket needs in its face would come through its skin.` }],
      [side.socket, [pit, neckRoom], besideOf(sizes, limbHasBall ? leastMm : wallMm) - 0.1, { why: 'thin-beside', text: `The part with the socket is too narrow for ${name}: the pit round the socket would come through its skin.` }],
    ];
    for (const [i, tools, least, no] of hollows) for (const tool of tools) {
      const spots = skin(i), hollow = new Hollow(tool), gone = hollow.holds(spots);
      if (spots.some((s, k) => (gone[k] && s.far > groove + 0.2) || (!gone[k] && s.far > 0.4 && hollow.behind(s, Math.min(least, s.far))))) return no;
    }
    // Other cuts in the part that stays: the room for turning keeps off them.
    if (side.blocks[restIs].some((q) => q.kind === 'hole' && hollow.nearer(pointIn(side.frame, [0, 1, 2].map((k) => (q.p[0][k]! + q.p[1][k]! + q.p[2][k]!) / 3)), leastMm))) return { why: 'cut-near', text: HOLE };

    const ballLeft = own(crop(side.ball).subtract(own(M.union(ballTools)))), socketLeft = own(crop(side.socket).subtract(own(M.union(socketTools))));
    const foot = own(own(roundSolid(engine, shape.outer, -shape.deep - wallMm, -shape.deep - 0.05)).transform(at));
    if (common(foot, socketLeft) < 0.99 * foot.volume()) return { why: 'thin-behind', text: `The part with the socket is too thin for ${name}: under the room for turning there is nothing left for the socket to stand on.` };
    const root = sizes.key ? keyRoot(engine, own, crop(side.ball), ballLeft, frame, shape, turnDeg, sizes) : rootOf(engine, own, crop(side.ball), ballLeft, frame, shape, sizes);
    if (root === null) return { why: 'thin-ball', text: `The part with the ball is too thin for ${name}: its neck finds no hold behind the hollow it needs to turn.` };
    return { side, ballMm, lying, frame, shape, turnDeg, out: place.out, near: farOf(...(seenFrom(from, frame.at).slice(0, 2) as [number, number])) - Math.abs(seenFrom(from, frame.at)[2]) - 0.5, bowl, ballTools, socketTools, root, openMm };
  };
  /**
   * The furthest it can tip, for one size on one side. More room for tipping takes more out of the parts, so what fails at one angle
   * fails at every larger one. At each angle first with the ball further inside the limb, which then swings out least.
   */
  const planFor = (side: Side, ballMm: number): Plan | No => {
    let no: No | null = null;
    for (const top of levelsOf(side)) {
      const tried = new Map<number, Plan | No>(), at = (i: number): Plan | No => {
        if (!tried.has(i)) {
          const lifted = turns[i]! > 0 ? tryOne(side, ballMm, turns[i]!, top, true) : null, got = lifted && !isNo(lifted) ? lifted : tryOne(side, ballMm, turns[i]!, top, false);
          tried.set(i, got);
        }
        return tried.get(i)!;
      };
      let bad = 0, good = turns.length - 1;
      // What does not turn on the spot does not tip either.
      if (isNo(at(good))) { no ??= at(good) as No; if (!spins) return BLUNT; continue; }
      if (!isNo(at(0))) return at(0);
      while (good - bad > 1) { const mid = (good + bad) >> 1; if (isNo(at(mid))) bad = mid; else good = mid; }
      return at(good);
    }
    return no!;
  };

  let no: No | null = null;
  // Asked for, a size is made or refused, with the largest that would fit. Not asked for, the reason given is that of the smallest.
  let said = Infinity;
  const say = (q: No, ballMm: number): void => { if (ask.ballMm === undefined ? ballMm < said : no === null) { no = q; said = ballMm; } };
  const sizesTried = ask.ballMm !== undefined ? [ask.ballMm, ...sizes.ballsMm.filter((d) => d < ask.ballMm!)] : inOrder(sizes.ballsMm, (d) => tipping(sides, d, sizes, options));
  for (const ballMm of sizesTried) {
    const fit = fitting(parts, sides, ballMm, 0, sizes, options);
    if (isNo(fit)) { say(fit, ballMm); continue; }
    for (const side of fit) {
      const plan = planFor(side, ballMm);
      if (isNo(plan)) { say(plan, ballMm); if (!spins) return none(BLUNT, ask.ballMm, undefined, seam.centre); continue; }
      // A smaller ball than was asked for is not made: it is named.
      if (ask.ballMm !== undefined && ballMm !== ask.ballMm) return none(no!, ask.ballMm, ballMm, seam.centre);
      const done = finish(engine, own, parts, bodies, whole, plan, seam, riders, still, sizes, { ...options, ...(ask.tight !== undefined && { tight: ask.tight }) }, [a, b]);
      if (!isNo(done)) return done;
      say(done, ballMm);
    }
  }
  return none(no ?? APART, ask.ballMm, undefined, seam.centre);
}

/** The face the limb meets the other part in, seen along the way of the joint: its outer edge. */
function outlineOf(engine: Engine, { faces }: Seam, frame: Frame): Flat2[][] {
  const tris = faces.map((f) => f.map((c): Flat2 => { const [u, v] = seenFrom(frame, c); return [u, v]; }) as [Flat2, Flat2, Flat2]).filter((t) => Math.abs(sizeOf(t)) > 1e-7).map((t) => (sizeOf(t) > 0 ? t : [t[0], t[2], t[1]]));
  const all = new engine.CrossSection(tris), tidy = all.simplify(0.02), loops = tidy.toPolygons().filter((l) => sizeOf(l) > 0) as Flat2[][];
  all.delete();
  tidy.delete();
  return loops;
}
/** The parts that go with the limb: those that hang on it and on nothing else. */
function ridersOf(parts: readonly Local[], { limb, other }: Seam, trees: (i: number) => TriTree, nearMm: number): number[] {
  const boxes = parts.map(boxOf), meet = lazily((n: number) => {
    const i = Math.floor(n / parts.length), j = n % parts.length, [p, q] = [boxes[i]!, boxes[j]!];
    if ([0, 1, 2].some((k) => p[k]! > q[k + 3]! + nearMm || q[k]! > p[k + 3]! + nearMm) || !trees(j).idx.length) return false;
    const { positions, indices, source } = parts[i]!, tree = trees(j);
    return source.some((s, t) => {
      if (s >= 0) return false;
      const [a, b, c] = [0, 1, 2].map((k) => corner(positions, indices[3 * t + k]!)) as [Vec3, Vec3, Vec3], m: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      return [0, 1, 2].every((k) => m[k]! > q[k]! - nearMm && m[k]! < q[k + 3]! + nearMm) && tree.nearest(m[0], m[1], m[2], nearMm) < nearMm;
    });
  });
  const from = (start: number, not: number): Set<number> => { const got = new Set([start]); for (const i of got) parts.forEach((_, j) => { if (j !== not && !got.has(j) && (meet(i * parts.length + j) || meet(j * parts.length + i))) got.add(j); }); return got; };
  const still = from(other, limb);
  return [...from(limb, other)].filter((i) => i !== limb && !still.has(i));
}
/** How high the neck goes until it has its foot all in its part, with a wall round it to the skin; null where it finds none. */
function rootOf(engine: Engine, own: Own, whole: Manifold, left: Manifold, frame: Frame, { r, neck }: Shape, { wallMm }: BallSizes): number | null {
  const at = placed(frame), post = (radius: number, z: number): Manifold => own(own(roundSolid(engine, radius, z, z + ROOT_MM)).transform(at));
  for (let z = Math.sqrt(r * r - neck * neck); z < LONG * r + 4; z += 0.5) {
    const foot = post(neck, z);
    if (common(foot, left) < foot.volume() * 0.999) continue;
    const wall = post(neck + wallMm, z);
    return common(wall, whole) >= wall.volume() * 0.995 ? z + ROOT_MM : null;
  }
  return null;
}
/** The same for the loose piece: how far its peg goes, all of it in its part, with a wall round and behind it. */
function keyRoot(engine: Engine, own: Own, whole: Manifold, left: Manifold, frame: Frame, shape: Shape, turnDeg: number, sizes: BallSizes): number | null {
  const key = sizes.key!, { r, neck } = shape, at = placed(frame), spring = keySpring(2 * r, neck, key), post = (radius: number, from: number, to: number): Manifold => own(own(roundSolid(engine, radius, from, to)).transform(at));
  for (let from = cupRise(shape, turnDeg, sizes.gapMm); from < LONG * r + 4; from += 0.5) {
    const slim = post(neck, from, from + 0.3);
    if (common(slim, left) < slim.volume() * 0.99) continue;
    const longTo = keyLong(r, spring.slitTo, from, key), wall = post(neck + key.gapMm + sizes.wallMm, from + 0.3, longTo + key.endMm + sizes.wallMm);
    return common(wall, whole) >= wall.volume() * 0.99 ? longTo : null;
  }
  return null;
}
const farFrom = ({ positions: p }: TriMesh, at: Vec3): number => { let most = 0; for (let i = 0; i < p.length; i += 3) most = Math.max(most, (p[i]! - at[0]) ** 2 + (p[i + 1]! - at[1]) ** 2 + (p[i + 2]! - at[2]) ** 2); return Math.sqrt(most); };

/** The lines between skin and cut faces. */
function bordersOf({ positions, indices, source }: Local): [Vec3, Vec3][] {
  const skin = new Set<number>(), out: [Vec3, Vec3][] = [], each = (cut: boolean, at: (i: number, j: number) => void): void => source.forEach((s, t) => { if (s < 0 === cut) for (let k = 0; k < 3; k++) at(indices[3 * t + k]!, indices[3 * t + ((k + 1) % 3)]!); });
  each(false, (i, j) => { skin.add(i * 0x4000000 + j); });
  each(true, (i, j) => { if (skin.has(j * 0x4000000 + i)) out.push([corner(positions, i), corner(positions, j)]); });
  return out;
}
/** How far the skin of a part now ends from the seam at most: borders that were there before, of other seams, do not count. */
function openedBy(before: Local, after: Local, { edge }: Seam): number {
  const key = (p: Vec3): string => p.map((v) => v.toFixed(3)).join(), had = new Set(bordersOf(before).flat().map(key));
  let most = 0;
  for (const [p] of bordersOf(after)) {
    if (had.has(key(p))) continue;
    let least = Infinity;
    for (const [u, v] of edge) { const d = along(v, u, -1), f = Math.max(0, Math.min(1, dot(along(p, u, -1), d) / (dot(d, d) || 1))); least = Math.min(least, Math.hypot(...along(along(u, d, f), p, -1))); }
    most = Math.max(most, least);
  }
  return most;
}

/** Makes the joint in the whole parts, checks them, and measures how far it turns. */
function finish(engine: Engine, own: Own, parts: readonly Local[], bodies: (i: number) => ReturnType<typeof prepare>, whole: (i: number) => Manifold, plan: Plan, seam: Seam, riders: readonly number[], still: readonly number[], sizes: BallSizes, options: BallOptions & { tight?: number }, pair: [number, number]): { parts: Local[]; joint: BallJoint } | No {
  const M = engine.Manifold, { side: { ball, socket }, ballMm, frame, shape, turnDeg, bowl, root } = plan, { limb } = seam, at = placed(frame);
  const cup = own(cupSolid(engine, own, shape, sizes, sizes.wallMm).transform(at)), key = sizes.key && keyFor(sizes, shape, root, options.tight);
  // A loose piece needs a hole in its part, and is no part of it.
  const neck = key ? null : own(own(ballSolid(engine, shape.r, shape.neck, root)).transform(at)), hole = key ? own(keyHole(engine, own, key, sizes.key!).transform(at)) : null;
  const near = (p: TriMesh, s: Manifold): boolean => { const q = boxOf(p), { min, max } = s.boundingBox(); return [0, 1, 2].every((k) => q[k]! <= max[k]! && min[k]! <= q[k + 3]!); };
  // Where the neck and the foot of the cup stand: the body of a part that they are joined to.
  const holds = { ball: own(own(roundSolid(engine, shape.neck, root - ROOT_MM, root)).transform(at)), socket: own(own(roundSolid(engine, shape.outer, -shape.deep - sizes.wallMm, -shape.deep)).transform(at)) };
  const solids = new Map<number, Manifold[]>(), made: Local[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!, take = i === ball ? (hole ? [...plan.ballTools, hole] : plan.ballTools) : i === socket ? plan.socketTools : still.includes(i) ? [bowl] : [], add = i === ball ? neck : i === socket ? cup : null;
    if (!take.length) { made.push(part); continue; }
    const { bodies: list, originalId } = bodies(i), tool = own(M.union(take)), hold = i === ball ? holds.ball : holds.socket, main = add || i === ball ? list.map((q, k) => ({ k, v: common(q.solid(), hold) })).sort((x, y) => y.v - x.v)[0]!.k : -1;
    let changed = false;
    const done: { mesh: Local; solid: Manifold }[] = [];
    for (let k = 0; k < list.length; k++) {
      const q = list[k]!;
      if (!near(q.part, tool) && main !== k) { done.push({ mesh: q.part, solid: q.solid() }); continue; }
      const cut = own(q.solid().subtract(tool)), out = main === k ? add ? own(cut.add(add)) : cut : cut;
      if (Math.abs(out.volume() - q.volume) < 1e-6) { done.push({ mesh: q.part, solid: q.solid() }); continue; }
      changed = true;
      // What comes loose inside is left out; skin must not come loose.
      const pieces = out.decompose().map((s) => own(s)).sort((x, y) => y.volume() - x.volume()), loose = pieces.slice(1).filter((s) => s.volume() > sizes.crumbMm3);
      if (!pieces.length || loose.some((s) => read(s, originalId).source.some((t) => t >= 0 && part.source[t]! >= 0))) return { why: i === socket ? 'thin-beside' : 'thin-ball', text: `A ball joint of ${mm(ballMm)} would leave a part in pieces here.` };
      done.push({ mesh: read(pieces[0]!, originalId), solid: pieces[0]! });
    }
    if (!changed) { made.push(part); continue; }
    const joined = concat(done.map((d) => d.mesh)), mesh = { ...joined, source: joined.source.map((s) => (s < 0 ? -1 : part.source[s]!)) };
    if (!checkMesh(engine, mesh, (s) => s < 0).ready) throw new MeshError('cut-failed', 'The ball joint did not pass its checks. The parts are unchanged.');
    solids.set(i, done.map((d) => d.solid));
    made.push(mesh);
  }

  // How far it really turns. Near the joint all the room it needs is there: that was the condition for making it. Further out
  // the limb, with all that hangs on it, can still meet another part: its hand, its chin. What it takes when it turns all it may
  // is made as one solid; where that meets nothing it turns all the way, and where it does, it is turned step by step.
  const movers = [limb, ...riders], rests = parts.map((_, i) => i).filter((i) => !movers.includes(i)), solidsOf = (i: number): Manifold[] => solids.get(i) ?? [whole(i)];
  const span = Math.max(...movers.map((i) => farFrom(parts[i]!, frame.at))) + 1, guard = own(own(M.sphere(plan.near, 96)).translate(frame.at)), all = movers.flatMap(solidsOf);
  const outer = own((all.length === 1 ? all[0]! : own(M.union(all))).subtract(guard)), met: Manifold[] = [];
  if (!outer.isEmpty()) {
    const taken = own(own(sweepSolid(engine, spunOutline(engine, own(outer.transform(unplaced(frame)))), turnDeg, -LESS_MM)).transform(at));
    for (const i of rests) {
      const q = boxOf(made[i]!);
      if (Math.hypot(...[0, 1, 2].map((k) => Math.max(0, q[k]! - frame.at[k]!, frame.at[k]! - q[k + 3]!))) > span) continue;
      for (const solid of solidsOf(i)) { const hit = own(solid.intersect(taken)); if (hit.volume() > HIT_MM3 / 10) met.push(hit); }
    }
  }
  const others = met.length ? own(M.union(met)) : null, mover = others ? own(outer.simplify(ROUGH_MM)) : outer;
  const hits = lazily((key: string): boolean => {
    if (!others) return false;
    const [x, y, z, deg] = key.split(',').map(Number) as [number, number, number, number], posed = mover.transform(pose(frame, [x, y, z], deg)), v = common(posed, others);
    posed.delete();
    return v > HIT_MM3;
  });
  const free = (axis: Vec3, steps: readonly number[]): number => {
    const hit = (deg: number): boolean => hits([...axis, deg].join());
    let ok = 0;
    for (const deg of steps) {
      if (!hit(deg)) { ok = deg; continue; }
      let bad = deg;
      while (bad - ok > 1) { const mid = (bad + ok) / 2; if (hit(mid)) bad = mid; else ok = mid; }
      return Math.floor(ok);
    }
    return ok;
  };
  const turns = Array.from({ length: LOOKS }, (_, i): BallTurn => { const axis = axisOf(frame, (2 * Math.PI * i) / LOOKS), over = cross(axis, frame.w); return { way: limb === ball ? over : back(over), deg: turnDeg > 0 ? free(axis, [turnDeg / 2, turnDeg]) : 0 }; });
  const twists = Array.from({ length: Math.round(180 / TWIST_DEG) }, (_, i) => (i + 1) * TWIST_DEG), twistDeg: [number, number] = [free(frame.w, twists), free(back(frame.w), twists)];
  const degs = turns.map((q) => q.deg), low = Math.min(...degs), high = Math.max(...degs), spin = Math.min(...twistDeg);
  if (high < sizes.leastTurnDeg && Math.max(...twistDeg) < sizes.leastTurnDeg) return { why: 'no-turn', text: 'A ball joint could not turn here: the two parts are in each other\'s way all round the seam.' };

    const widest = (list: readonly number[]): number => Math.max(0, ...list.filter((i) => made[i] !== parts[i]).map((i) => openedBy(parts[i]!, made[i]!, seam))), grooveMm = widest([limb]) + Math.max(plan.openMm, widest(rests));
  const joint: BallJoint = {
    parts: pair, ball, socket, moves: limb, ballMm, at: frame.at, way: frame.w, why: null, lip: shape.lip, turnDeg, turns, twistDeg, grooveMm, neckMm: 2 * shape.neck, made: true,
    text: `It ${high < 1 ? 'does not tip to the side' : `tips ${low === high ? `${low}°` : `${low}° to ${high}°`} to the side`}, and ${spin >= 180 ? 'turns all the way round' : `turns ${twistDeg[0] === twistDeg[1] ? `${spin}°` : `${twistDeg[0]}° one way and ${twistDeg[1]}° the other`} on the spot`}.${grooveMm > sizes.gapMm + 0.1 ? ` The seam is open by up to ${mm(Math.ceil(10 * grooveMm) / 10)}.` : ''}`,
    printing: key ? KEY_PRINTING : printingOf(plan, options),
    ...(key && { key, side: frame.u }),
    spaces: [meshOf(own(own(roundSolid(engine, shape.pit, -shape.deep - 2 * sizes.wallMm, root)).transform(at)))],
    takes: made.flatMap((m, i) => (m !== parts[i] && !pair.includes(i) ? [i] : [])), keep: keepOf(plan, seam, sizes, grooveMm),
  };
  return { parts: made, joint };
}

/** For a lock: the socket, the pit and the hole for the loose piece with the walls round them, and all of the seam, where the room for turning is. */
function keepOf({ frame, shape, ballMm, turnDeg, root }: Plan, seam: Seam, sizes: BallSizes, grooveMm: number): KeptBall {
  const from = frameAt(seam.centre, seam.way), loop = seam.points.map((c) => seenFrom(from, c)), heights = loop.map((q) => q[2]);
  return {
    at: seam.centre, ball: { ballMm, turnDeg, way: frame.w },
    round: [
      { at: frame.at, way: frame.w, radiusMm: shape.pit + sizes.wallMm, fromMm: -shape.deep - 2 * sizes.wallMm, toMm: root + sizes.wallMm },
      { at: seam.centre, way: seam.way, radiusMm: Math.max(...loop.map((q) => Math.hypot(q[0], q[1]))) + grooveMm + 0.1, fromMm: Math.min(...heights) - 1, toMm: Math.max(...heights) + 1 },
    ],
  };
}
/** The loose piece for a joint: which of its widths, the middle one where none was chosen. */
function keyFor({ key }: BallSizes, { r, neck }: Shape, longTo: number, tight = Math.floor(key!.tightsMm.length / 2)): BallKey {
  const k = key!;
  return { r, tightMm: k.tightsMm[tight] ?? k.tightsMm[Math.floor(k.tightsMm.length / 2)]!, neckMm: neck, flatMm: k.flat * neck, slitMm: k.slitMm, slitTo: keySpring(2 * r, neck, k).slitTo, longTo };
}
const KEY_PRINTING = ['The ball is a loose piece. It is printed lying on its flat side, with its layers along the neck, and needs no support. Print it solid: 10 walls and a filling of 100 %. PLA Tough+ bends best; do not use matte PLA, it can break.', 'Glue its peg into the part that turns, and let it dry. Then push the ball into its socket.', 'When the joint gets loose, print the next tighter piece.'];
/**
 * How to print the two. The cup prints with its mouth up or down without support (`cupSolid`). The ball prints without support only
 * when it stands on its neck: the neck is thick enough for the underside of the ball to rise at 30 degrees at least, and at 40 where
 * tipping leaves the neck its full thickness.
 */
function printingOf({ side: { ball, socket }, frame, lying }: Plan, options: BallOptions): string[] {
  const way = (part: number, out: Vec3): 'up' | 'down' | 'lying' | null => { const up = options.up?.(part); return !up ? null : lyingAt(frame.w, up) ? 'lying' : dot(out, up) > 0 ? 'up' : 'down'; };
  const opens = lying ? 'lying' : way(socket, frame.w), stands = way(ball, back(frame.w));
  return [
    opens === 'lying' ? 'Socket: this part is printed with the socket lying. Its lips are strongest so, but the roof of the hollow is printed over air: clean it and the slots before the ball goes in.'
      : opens === 'up' ? 'Socket: it is printed with its opening up and needs no support inside. Keep support out of it.'
        : opens === 'down' ? 'Socket: it is printed with its opening down. Its roof is slanted and needs no support; keep support out of it.'
          : 'Socket: print this part with the opening of the socket up, or down on the plate: then nothing in it needs support. Lying works too, but less cleanly.',
    stands === 'up' ? 'Ball: it is printed standing on its neck and needs no support. The neck is weakest so: push the ball in straight.'
      : stands === 'down' ? 'Ball: it hangs under its part as it is printed, so it needs support under it. Clean the ball well: it has to be smooth to turn.'
        : stands === 'lying' ? 'Ball: it is printed lying, which makes the neck strong, and needs support under the ball and the neck. Clean the ball well: it has to be smooth to turn.'
          : 'Ball: with the ball on top it needs no support, but the neck is weakest so. Lying the neck is strong, but the ball and the neck need support.',
    'Give the part with the ball four walls or more: with two the neck is hollow inside and breaks sooner.',
  ];
}

/** Which of the seven bars of a figure are drawn: top, upper right, lower right, bottom, lower left, upper left, middle. */
const BARS: Record<string, string> = { 0: '1111110', 1: '0110000', 2: '1101101', 3: '1111001', 4: '0110011', 5: '1011011', 6: '1011111', 7: '1110000', 8: '1111111', 9: '1111011' };
/** A number in raised bars, its middle at (x, 0) and its foot on y: figures 3 mm wide and 5 mm high, which a 0.4 mm nozzle prints clearly. */
export function numberSolids(engine: Engine, own: Own, text: string, x: number, y: number, z: number, high: number): Manifold[] {
  const bar = 0.9, wide = 3, tall = 5, gap = 0.9, mid = (tall - bar) / 2, long = mid + bar, right = wide - bar, step = (c: string): number => (c === '.' ? bar : wide) + gap;
  const boxes = [[0, tall - bar, wide, bar], [right, mid, bar, long], [right, 0, bar, long], [0, 0, wide, bar], [0, 0, bar, long], [0, mid, bar, long], [0, mid, wide, bar]] as const, out: Manifold[] = [];
  let at = x - ([...text].reduce((n, c) => n + step(c), 0) - gap) / 2;
  for (const c of text) {
    for (const [u, v, w, h] of c === '.' ? [[0, 0, bar, bar]] as const : boxes.filter((_, i) => BARS[c]![i] === '1')) out.push(own(own(engine.Manifold.cube([w, h, high])).translate([at + u, y + v, z])));
    at += step(c);
  }
  return out;
}
/**
 * A socket for each room between ball and socket, on one thin plate with the room in mm in front of it, and one ball on a foot: to be
 * printed once for a filament, to find out which room grips. `strain`: how far the lips are bent when the ball goes in.
 */
export function ballTestPiece(engine: Engine, f: BallFilament, test: { ballMm: number; roomsMm: readonly number[] }, sizes: BallSizes): { mesh: TriMesh; sockets: { roomMm: number; strain: number; at: Vec3 }[]; /** The middle of the ball. */ ball: Vec3 } {
  const floor = 1.6, r = test.ballMm / 2, wide = Math.max(15, 2 * (r + Math.max(...test.roomsMm) + sizes.lipMm) + 3), front = 8;
  return withSolids((own) => {
    const M = engine.Manifold, solids: Manifold[] = [own(M.cube([wide * test.roomsMm.length, front + wide, floor]))];
    const sockets = test.roomsMm.map((roomMm, i) => {
      const shape = shapeOf(test.ballMm, ballLip(test.ballMm, { ...f, roomMm }, sizes), roomMm, 0, sizes), at: Vec3 = [(i + 0.5) * wide, front + wide / 2, floor + shape.deep];
      solids.push(own(cupSolid(engine, own, shape, sizes, 0.5).translate(at)), ...numberSolids(engine, own, roomMm.toFixed(2), at[0], 1.8, floor - 0.2, 0.8));
      return { roomMm, strain: shape.lip.strain, at };
    });
    const foot = 2, long = 1.6 * r + 6, ball: Vec3 = [wide / 2, -r - 6, foot + long - 1], stick = own(own(own(ballSolid(engine, r, sizes.neck * r, long)).rotate([180, 0, 0])).translate(ball)), disc = own(own(M.cylinder(foot, r + 3, r + 3, SIDES)).translate([ball[0], ball[1], 0]));
    const all = [own(M.union(solids)), own(stick.add(disc))].map((s): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; });
    return { mesh: concat(all), sockets, ball };
  });
}
/** Letters and figures as lines through a square, drawn without lifting the pen where a list goes on; `M` is wider and `I` has no width. */
const LETTERS: Record<string, readonly (readonly (readonly [number, number])[])[]> = {
  0: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]], 1: [[[0, 0], [0, 1]]], 6: [[[1, 1], [0, 1], [0, 0], [1, 0], [1, 0.5], [0, 0.5]]], 8: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]], [[0, 0.5], [1, 0.5]]],
  D: [[[0, 0], [0, 1], [0.55, 1], [1, 0.75], [1, 0.25], [0.55, 0], [0, 0]]], E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.5], [0.8, 0.5]]], G: [[[1, 1], [0, 1], [0, 0], [1, 0], [1, 0.45], [0.6, 0.45]]], H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
  I: [[[0, 0], [0, 1]]], L: [[[0, 1], [0, 0], [1, 0]]], M: [[[0, 0], [0, 1], [0.5, 0.45], [1, 1], [1, 0]]], O: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]], S: [[[1, 1], [0, 1], [0, 0.5], [1, 0.5], [1, 0], [0, 0]]], T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]],
};
export interface WordSizes { wideMm: number; tallMm: number; lineMm: number; apartMm: number }
/** A short word in raised lines, its middle at (x, 0) and its foot on y. */
export function wordSolids(engine: Engine, own: Own, text: string, x: number, y: number, z: number, high: number, { wideMm, tallMm, lineMm, apartMm }: WordSizes): Manifold[] {
  const M = engine.Manifold, wide = (c: string): number => (c === ' ' ? apartMm : c === 'I' || c === '1' ? lineMm : c === 'M' ? 1.5 * wideMm : wideMm), out: Manifold[] = [];
  let at = x - ([...text].reduce((n, c) => n + wide(c) + apartMm, 0) - apartMm) / 2;
  for (const c of text) {
    const dot = ([u, v]: readonly [number, number]): Manifold => own(own(M.cube([lineMm, lineMm, high])).translate([at + u * (wide(c) - lineMm), y + v * (tallMm - lineMm), z]));
    for (const line of LETTERS[c] ?? []) line.slice(1).forEach((p, i) => out.push(own(M.hull([dot(line[i]!), dot(p)]))));
    at += wide(c) + apartMm;
  }
  return out;
}
export interface BallKeyTest {
  ballsMm: readonly number[];
  /** Which of the widths (`tightsMm`), and how many of each piece there are besides the one for its arm. */
  tights: readonly number[];
  spares: number;
  /** The arms: how long, and the least they are wide and high. */
  armMm: number;
  leastArmMm: number;
  /** The number pressed into the flat side of a peg: its width, a share of that side; its height; its lines, a share of its width but at least so wide; how deep; and the room to the line under a 6 or a 9, and at both ends. */
  /** The word on each arm, one for each of `tights`, and the size behind each socket. */
  words: readonly string[];
  word: WordSizes;
  digit: { wideShare: number; tallMm: number; lineShare: number; lineMm: number; deepMm: number; underMm: number; edgeMm: number };
}
/** `at`: the middle of its ball. `mark`: the number it bears. */
export interface BallKeyPiece { ballMm: number; tight: number; mark: number; at: Vec3 }
/** Upside down these read as each other, so they have a line under them. */
const TURNS = [6, 9];
/**
 * For joints with a loose piece, all of it lying: a block with a socket for each ball; and a row for each ball and each width: a small arm with
 * a hole for the peg, the piece that is glued into it, and its spares. Every piece has a number, since it looks like the next one: 1 for the
 * smallest and loosest, and so on. An arm and what goes into it have the same, and in front of a socket stand those that go into it. On an arm
 * stands how tight it sits, too, and behind a socket the size of its ball: a 6 is not a ball of 6 mm. `arms`:
 * where the middle of the ball is once the piece sits in the arm.
 */
export function ballKeyTestPiece(engine: Engine, test: BallKeyTest, sizes: BallSizes): { mesh: TriMesh; /** The same in two: what can be printed as usual, and the loose pieces, which have to be solid. */ base: TriMesh; loose: TriMesh; sockets: { ballMm: number; marks: number[]; at: Vec3 }[]; pieces: BallKeyPiece[]; arms: BallKeyPiece[] } {
  const k = sizes.key!, D = test.digit, W = test.word, many = test.tights.length, front = 9, behind = W.tallMm + 2, gap = 3, side = Math.max(...test.ballsMm) + 2 * sizes.lipMm + 4;
  const shapes = test.ballsMm.map((ballMm) => shapeOf(ballMm, keySpring(ballMm, (sizes.neck * ballMm) / 2, k), 0, 0, sizes)), high = Math.max(...shapes.map((s) => s.deep + s.top)) + 1.2;
  return withSolids((own) => {
    const M = engine.Manifold, solids: Manifold[] = [], keys: Manifold[] = [], sockets: { ballMm: number; marks: number[]; at: Vec3 }[] = [], pieces: BallKeyPiece[] = [], arms: BallKeyPiece[] = [];
    /** Raised, 5 mm high from y on, with its line under it. */
    const raised = (mark: number, x: number, y: number, z: number): Manifold[] => [...numberSolids(engine, own, String(mark), x, y, z, 0.8), ...(TURNS.includes(mark) ? [own(own(M.cube([3, 0.9, 0.8])).translate([x - 1.5, y - 1.5, z]))] : [])];
    let block = own(M.cube([side * shapes.length, front + side + behind, high]));
    shapes.forEach((s, i) => {
      const at: Vec3 = [(i + 0.5) * side, front + side / 2, high - s.top], pit = own(own(roundSolid(engine, s.pit, -s.deep, s.top + 1)).translate(at));
      block = own(own(block.subtract(pit)).add(own(cupSolid(engine, own, s, sizes, 0.5).translate(at))));
      const marks = test.tights.map((_, n) => i * many + n + 1);
      block = own(M.union([block, ...marks.flatMap((mark, n) => raised(mark, at[0] + ((n + 0.5) / many - 0.5) * (side - 1), 2.4, high - 0.2)), ...wordSolids(engine, own, `${test.ballsMm[i]} MM`, at[0], front + side, high - 0.2, 0.8, W)]));
      sockets.push({ ballMm: test.ballsMm[i]!, marks, at });
    });
    solids.push(block);
    let y = front + side + behind + 2 * gap;
    shapes.forEach((s, i) => {
      const ballMm = test.ballsMm[i]!, { slitTo } = keySpring(2 * s.r, s.neck, k), face = slitTo + 0.5, flat = k.flat * s.neck, digit = D.wideShare * 2 * Math.sqrt(s.neck ** 2 - flat ** 2), line = Math.max(D.lineMm, D.lineShare * digit), row = 2 * D.edgeMm + D.tallMm + D.underMm + line;
      for (const [n, tight] of test.tights.entries()) {
        const mark = i * many + n + 1;
        const key = keyFor(sizes, s, Math.max(keyLong(s.r, slitTo, face, k), face + row), tight), wall = 2 * (sizes.wallMm + k.gapMm), across = Math.max(test.leastArmMm, 2 * key.neckMm + wall), thick = Math.max(0.7 * test.leastArmMm, 2 * key.flatMm + wall), wide = Math.max(across, keyBox(key).across), mid = y + wide / 2;
        // Its flat sides lie level, in the arm as on the plate.
        const lying = (m: Manifold, x: number, z: number): Manifold => own(m.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x, mid, z, 1]));
        // Pressed in, its head toward the ball: `x` is where its head is.
        const pressed = (x: number): Manifold[] => [...strokes(String(mark), { wideMm: digit, tallMm: D.tallMm, lineMm: line, apartMm: line, deepMm: D.deepMm }).map(([u, v, w, t]) => [x + D.tallMm / 2 - v - t, u, t, w] as const), ...(TURNS.includes(mark) ? [[x + D.tallMm + D.underMm, -digit / 2, line, digit] as const] : [])]
          .map(([from, side, long, wide]) => own(own(M.cube([long, wide, D.deepMm + 1])).translate([from, mid + side, 2 * key.flatMm - D.deepMm])));
        const arm = own(own(own(M.cube([test.armMm, across, thick])).translate([0, mid - across / 2, 0])).subtract(lying(keyHole(engine, own, key, k), -face, thick / 2)));
        solids.push(own(M.union([arm, ...raised(mark, test.armMm - 2.5, mid - (TURNS.includes(mark) ? 1.75 : 2.5), thick - 0.2), ...wordSolids(engine, own, test.words[n] ?? '', (test.armMm - 4) / 2 - 0.3, mid - W.tallMm / 2, thick - 0.2, 0.8, W)])));
        arms.push({ ballMm, tight, mark, at: [-face, mid, thick / 2] });
        const { long } = keyBox(key);
        for (let spare = 0; spare <= test.spares; spare++) {
          const x = test.armMm + 2 * gap + spare * (long + gap) + key.r + key.tightMm;
          keys.push(own(lying(keySolid(engine, own, key), x, key.flatMm).subtract(own(M.union(pressed(x + face + D.edgeMm))))));
          pieces.push({ ballMm, tight, mark, at: [x, mid, key.flatMm] });
        }
        y += wide + gap;
      }
    });
    const all = (list: Manifold[]): Local => concat(list.map((s): Local => { const m = meshOf(s); return { ...m, source: new Int32Array(m.indices.length / 3).fill(-1) }; })), base = all(solids), loose = all(keys);
    return { mesh: concat([base, loose]), base, loose, sockets, pieces, arms };
  });
}

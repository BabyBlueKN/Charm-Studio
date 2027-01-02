/**
 * A cut along a closed loop drawn on the skin that does not lie in one plane, such as round an arm where it enters a shell.
 *
 * The piece inside the loop comes off with a plug of the body under it. Behind the loop the cut runs inward and down, no flatter than a
 * wall that prints without support, to one flat floor a little below the lowest point of the loop. So the seam on the skin is the loop
 * as it was drawn, the face in between is smooth, and the piece stands on its flat floor with nothing under its walls.
 *
 * The wall is what a cone with its point on the loop, opening downward, sweeps out as it goes round the loop: every point of it then
 * lies under the loop at that slope, whatever outline the loop has, and where the cones do not reach the floor is left.
 * How wide each cone is, is evened out along the loop, so that the cone under a high point of the loop does not stand out of the wall
 * beside it as a round bite. An evened wall is more upright where the loop climbs; where the skin under the loop leans in further
 * than that, the piece does not come free, and the cut is made again with every cone as wide as its own point allows.
 *
 * The tool that cuts is a closed solid: the floor, the wall up to the loop, a low collar straight up from the loop so that the tool
 * comes out of the skin, and a lid that rises inward from the collar. Floor and wall divide the part; collar and lid only close the
 * tool, so what they cut is put together again. What then hangs on the body around the floor is the rest; all else is the piece,
 * however the limb goes on beyond the lid.
 *
 * The rim of a shell is a loop round a whole side of the part, in a groove between a round bead and a body that leans out over it,
 * and what is left of a limb can be joined to both sides across it (the root of a tail under the rim of a turtle's shell, with the
 * groove going through under it): a collar straight up from the loop then cuts into one side or the other, and nothing cuts what is
 * joined across. For such a loop the tool has no collar and no lid (`groove`): it is all that lies over the wall inside the loop,
 * and outside the loop all that lies over a sheet that goes outward from the loop the way the groove opens there. The sheet lies in
 * the air of the groove, and cuts what is joined across it. Nothing of such a tool hangs over anything else of it, so the piece
 * comes off straight along the way.
 *
 * The recess that is left in the rest is always deeper than the plug that goes into it (owner, 2026-12-21; the parts are glued): its
 * floor lies the end gap under the floor of the piece, and its wall stands back from the wall of the piece by the gap, square to it.
 * So the first layer of the piece, which spreads on the plate, has room under it and beside it. Only in a strip under the loop the
 * two walls touch, as the edge of a tapered seat does (`seatOf`), so the seam on the skin stays where it was drawn and shows no gap.
 * The piece is not changed by this, and the cut is checked as the two fit exactly, before the recess is made wider.
 *
 * A limb can go on under what it comes out of, beyond the loop and deeper than the floor (the root of a tail that runs on under the
 * rim of a shell and ends there): no one flat floor lies behind a loop round all of it. With `foot`, points round that root, what
 * the rest has inside what they span (their hull) and joined to the piece comes off with the piece as well: the piece has its plug
 * with the flat floor, and a foot beside it. The rest has room round the foot, `footGapMm` all round: more than the gaps of the plug,
 * so that the foot only hangs in its pocket and the plug alone seats the piece, with the peg in its floor (pegs are looked for no
 * further across than the plug's gaps). A foot that would not come free the way the piece comes off is not taken.
 */
import type { Manifold } from 'manifold-3d';
import { findBodies } from './bodies';
import { checkMesh } from './check';
import { concat, prepare, read, type Local, type Own, type Plane } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { checkCut, refusal, type GateReport } from './gates';
import { planeOf } from './seam';
import { connect, edges, volume } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface CurveCutSizes {
  /**
   * Skin that was repainted, simplified or repaired (`madeLike`) counts as skin, not as the face of an earlier cut. Without it, as
   * before CX-61, a rim is not found on such a model: the way its groove opens is read from the skin. Only cuts saved without it leave it out.
   */
  madeIsSkin?: boolean;
  /** The flat floor lies this far below the lowest point of the loop, mm. */
  marginMm: number;
  /** The wall from the loop to the floor leans this far from upright, degrees: 45 prints without support. Steeper where the floor would else be too small. */
  wallDeg: number;
  /** The wall goes in no further than this share of the way to the middle of the widest place, so that a floor is left. */
  mostIn: number;
  /** How far the tool reaches up out of the skin at the loop, mm. */
  collarMm: number;
  /** The seam may lie this far from the loop as drawn, mm; further, and the piece does not come free along the loop. */
  nearMm: number;
  /** The floor is at least this large, mm2. */
  leastFloorMm2: number;
  /** The tool follows the loop in steps of this length, mm, and in no more than `mostSteps`: a drawn line that zigzags along small triangles is evened out to it. */
  stepMm: number;
  mostSteps: number;
  /**
   * How far in the wall reaches at the floor may change along the loop, mm per mm: under 1, and the smaller, the more evenly the edge
   * of the floor runs. At 1 the cone under a high point of the loop is so much wider than the one beside it that it stands out of the
   * wall as a round bite.
   */
  evenIn: number;
  /**
   * Under a point of the loop the wall comes no nearer to any lower point of the loop than this share of how far the two lie apart,
   * seen along the cut: under 1. At 1 the wall under a point where the loop climbs touches the loop below it; the smaller, the more
   * upright the wall there, and the nearer it runs to the skin the loop climbs.
   */
  clearIn: number;
  /** The slope of the wall is evened out over this length along the loop, mm. */
  evenMm: number;
  /** Room between the wall of the piece and the wall of the recess it leaves, square to the wall, mm. */
  gapMm: number;
  /** The floor of the recess lies this far under the floor of the piece, mm; never less than the gap. */
  endGapMm: number;
  /** The floor of the recess lies this far under the floor of the piece, also where that is less than the gap beside the wall: a taper with its flat faces nearly on each other (`cutTaper`). Missing: `endGapMm`. */
  flatGapMm?: number;
  /** Under the loop the two walls touch for this far in, seen along the cut, mm: no gap shows on the skin. */
  ledgeMm: number;
  /** Room all round the foot of a piece in the rest, mm: more than the gaps of the plug and what pegs are looked for across (see `foot`). */
  footGapMm: number;
  /**
   * What the rest has within so far of the loop goes with the piece (cleanup 13). The wall starts at the loop, and beside it goes out of the
   * skin and in again: a hair of skin stayed on the rest along the seam, and a slit in the piece. Missing: they stay.
   */
  beadMm?: number;
  /** With `beadMm`: the side of the tool goes up from the loop itself, not a hair (`OUT_MM`) beside it, and the bead is part of the tool. For a seat whose skin leans as the wall does. */
  tight?: boolean;
}

/**
 * A cut that goes on outward from the loop, through the groove the loop lies in, in place of the collar and the lid: for a loop that
 * goes round a whole side of the part, such as the rim of a shell, where the skin on either side of the groove leans every way.
 */
export interface GrooveSizes {
  /** The cut goes on this far outward from the loop, mm: further than the groove is deep, so that it ends in the air. */
  reachMm: number;
  /** Which way the groove opens at a point of the loop is read from the skin within this far of it, mm. */
  bandMm: number;
  /** It rises outward by no more than this, and falls by no more than `fallDeg`, degrees from flat across the way the piece comes off. */
  riseDeg: number;
  fallDeg: number;
  /** The way it opens is evened out over this length along the loop, mm. */
  evenMm: number;
  /**
   * No more than this share of the seam may lie further from the loop than `nearMm`: where something else is joined to both sides
   * across the groove (what is left of a tail that goes through under the rim of a shell), the cut goes through it beside the loop.
   */
  farShare: number;
  /**
   * Where the flat floor lies so near under the loop that the wall would go in less than `inMm` before it meets it, the wall goes in that far, leaning
   * `mostDeg` from upright at most (cleanup 31). It ran on close under the skin of the rim there, and left the rim of a shell as thin as a leaf beside a neck.
   * Missing: as steep as everywhere else.
   */
  shallow?: { inMm: number; mostDeg: number };
  /** The sheet turned, at each point of the loop, to where it goes through least material (cleanup 14, `clearest`). Missing: only the way the groove opens. */
  clear?: ClearSizes;
}

/** How the sheet of a groove cut is turned out of the material beside it. A straight sheet the way the groove opens can graze the round side of it, and what lies over it there stayed on the other part as a flake. */
export interface ClearSizes {
  /** The ways looked at lie so many degrees apart. */
  stepDeg: number;
  /** What a turn of 10 degrees from one point of the loop to the next weighs, in mm of material gone through at one point. */
  turnMm: number;
  /** What each degree away from the way the groove opens weighs, in the same measure: it only decides between ways that are as clear. */
  awayMm: number;
  /**
   * A line that lies on the side of the groove, not at its bottom, goes on inward to where the wall goes into the rest: across no more air than
   * this, mm. The strip beside it hung on nothing but its ends, a thread along the seam. 0: the line stays.
   */
  foldMm: number;
}

/** A foot comes free when, moved these mm the way the piece comes off, it goes into less of the rest than this share of (the move times its own face). */
const FOOT_STEPS_MM = [0.5, 2], FOOT_CATCH = 0.02;
/** What a foot cuts loose of the rest beside it goes with it, when it is no more than this share of the foot. */
const FOOT_SLIVERS = 0.02;
/** A foot may take this much of the flat floor at most: at least this share of it is left. */
const FOOT_FLOOR = 0.35;
/** The ways a point of a foot is moved to make its pocket wider: along the axes and between them, 26 ways; between two of them the pocket is wider by this share of the move at least. */
const FOOT_WAYS: Vec3[] = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => [-1, 0, 1].flatMap((k): Vec3[] => (i || j || k ? [[i / Math.hypot(i, j, k), j / Math.hypot(i, j, k), k / Math.hypot(i, j, k)]] : [])))), FOOT_ROUND = 0.88;
/** The corners of a bead round a point of the loop, its size 1: round seen along the way, and under it a point so low that it hangs over no more than a wall that prints without support. */
const BEAD_LOW = 1.3, BEAD: Vec3[] = [[0, 0, 1], [0, 0, -BEAD_LOW], ...Array.from({ length: 8 }, (_, k): Vec3 => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4), 0])];
/**
 * How far a bead reaches from its line at most, in its own size: to its lowest point. It is laid only where the piece lies within twice its size
 * of the line (`beadBeside`), so with it a piece reaches at most `2 + BEAD_REACH` times the bead further than without: 0.33 mm for 0.1 mm.
 */
export const BEAD_REACH = BEAD_LOW;
export const CURVE_CUT_SIZES: CurveCutSizes = { marginMm: 1, wallDeg: 45, mostIn: 0.6, collarMm: 0.5, nearMm: 1.5, leastFloorMm2: 4, stepMm: 1, mostSteps: 240, evenIn: 0.3, clearIn: 0.5, evenMm: 3, gapMm: 0.15, endGapMm: 0.4, ledgeMm: 0.2, footGapMm: 0.5 };

export interface CurveCutPart {
  mesh: TriMesh & { source: Int32Array };
  volumeMm3: number;
  /** 1: the piece that came off, on the side the plane's normal points to; -1: the rest. */
  side: 1 | -1;
}

export interface CurveCut {
  fallbacks?: string[];
  /** The piece that came off, then the rest. */
  parts: [CurveCutPart, CurveCutPart];
  /** The flat floor: its normal points into the piece, so the piece stands with the other way down. */
  plane: Plane;
  /** What points down to the plate when the piece stands on its floor. */
  down: Vec3;
  /** The flat floor of the piece: with a foot, what is left of it beside the foot. */
  floorMm2: number;
  /** The edge of that floor as the tool of the cut has it, one point after the other: with a foot, the floor before the foot went from it. */
  floor: Vec3[];
  /**
   * How much of the lid over the loop the piece still shows, mm2. Next to nothing on a piece that came off whole. About as much as the loop
   * goes round on one that is only the layer between the floor and the lid, with what lies beyond the lid left on the rest: on a thin
   * fin, where the lid is nowhere far from the loop, the cut does not refuse that by itself.
   */
  lidMm2: number;
  /** How far the floor lies below the highest point of the loop, mm. */
  depthMm: number;
  /** The face of the cut between the loop and the floor, mm2. */
  wallMm2: number;
  /** How far the seam on the skin lies from the loop as drawn, at most, mm. */
  seamOffMm: number;
  /** How much of the seam lies further from the loop than `nearMm`, 0 to 1: more than 0 only for a cut that goes on outward through the groove. */
  seamFarShare: number;
  /** The wall was evened out along the loop; false: the piece only came free with the wall as steep as each point of the loop allows, and the face may have bites where the loop climbs. */
  even: boolean;
  /** How far the floor of the recess in the rest lies under the floor of the piece, mm. */
  floorGapMm: number;
  /** Of the two as they fit exactly, before the recess was made deeper and wider than the piece. */
  gates: GateReport;
  /** What came off with the piece as its foot, mm3; 0 when no foot was asked for, or none could be taken. */
  footMm3: number;
}

/** The tool is this much wider than the loop all round, so that it takes in the skin just inside the loop and its side stands in the air, mm. */
const OUT_MM = 0.1;
/** The wall begins this far above the loop, so that it never lies in the side of the tool, mm. */
const HAIR_MM = 0.01;
/** A cone is never narrower than this, as the tangent of how far its side leans: a needle cuts nothing. */
const STEEPEST = 0.02;
/** A loop is followed in at least this many steps: then a round one bulges out between two points by far less than `OUT_MM`. */
const LEAST_STEPS = 64;
/** With `flatGapMm`: shares of the gap beside the wall that are tried where the whole of it has no room. */
const LESS_GAP = [0.75, 0.5, 0.25];
const endGap = ({ endGapMm, gapMm, flatGapMm }: CurveCutSizes): number => Math.max(0, flatGapMm ?? Math.max(endGapMm, gapMm));
/** What is left over smaller than this is no part, mm3. */
const CRUMB_MM3 = 1e-3;
/**
 * A speck of the rest that hangs on nothing once the recess is made deeper and wider: smaller than a printer can lay down, it is left
 * away. (One figure's left arm was cut flat for one of 0.0014 mm3.) A cut with a larger speck was refused, never kept, so none is made otherwise.
 */
const SPECK_MM3 = 0.05;
/** Of the flat floor, the share that may differ from that of the tool: none but for rounding. */
const FLOOR_OFF = 1e-3;
/**
 * The same for the rim of a shell, tried only when the cut cannot be made with a whole floor: a part cut off before it may have left a small
 * hole there (the pocket round the root of a tail, 0.2 % of the floor of one figure's shell). Such a cut was refused before, never kept.
 */
const RIM_FLOOR_OFF = 0.01;
/** Corners round a cone. */
const ROUND = 48;
/** The room of the recess reaches this far into where the piece is, so that no face of it lies in a face of the cut, mm. */
const INTO_MM = 0.02;
/** Corners round the strip under the loop where the two walls touch. */
const STRIP_ROUND = 12;
const FLOOR = 0, WALL = 1, LID = 2, SHEET = 3;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, f: number, b: Vec3): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

interface Tool {
  solid: Manifold;
  id: number;
  /** Per triangle of the tool: floor, lid, or wall: all that does not look up, the low collar over the loop too. */
  kind: Uint8Array;
  floorMm2: number;
  wallMm2: number;
  depthMm: number;
  floorAt: Vec3;
  /** What the rest loses besides, so that its recess is deeper and wider than the piece: null when no room is asked for. */
  room: (/** Of the gap beside the wall only so much, 0 to 1. */ share?: number) => Manifold | null;
}

/** Whether a point lies inside a flat outline. */
function insideOutline(b: readonly [number, number][], [x, y]: [number, number]): boolean {
  let inside = false;
  for (let i = 0, n = b.length; i < n; i++) {
    const p = b[i]!, q = b[(i + 1) % n]!;
    if (p[1] > y !== q[1] > y && x < p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])) inside = !inside;
  }
  return inside;
}

/** How far the point of a flat outline that lies furthest inside it is from its edge. */
export function roomIn(b: readonly [number, number][]): number {
  const n = b.length, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const q of b) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k]!, q[k]!); hi[k] = Math.max(hi[k]!, q[k]!); }
  let most = 0;
  const N = 40;
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const x = lo[0]! + ((gx + 0.5) / N) * (hi[0]! - lo[0]!), y = lo[1]! + ((gy + 0.5) / N) * (hi[1]! - lo[1]!);
    let inside = false, least = Infinity;
    for (let i = 0; i < n; i++) {
      const p = b[i]!, q = b[(i + 1) % n]!;
      if (p[1] > y !== q[1] > y && x < p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])) inside = !inside;
      const dx = q[0] - p[0], dy = q[1] - p[1], f = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
      least = Math.min(least, Math.hypot(x - p[0] - f * dx, y - p[1] - f * dy));
    }
    if (inside && least > most) most = least;
  }
  return most;
}

/** A bead so many mm thick to all sides along a loop, `up` the way the piece comes off, `u` and `v` across it. `has`: only between points that both are true. */
function beadAlong(engine: Engine, own: Own, loop: readonly Vec3[], u: Vec3, v: Vec3, up: Vec3, mm: number, has?: readonly boolean[]): Manifold {
  const round = loop.map((q) => BEAD.map((w) => along(along(along(q, mm * w[0], u), mm * w[1], v), mm * w[2], up)));
  return own(engine.Manifold.union(round.flatMap((q, i) => (!has || (has[i] && has[(i + 1) % round.length]) ? [own(engine.Manifold.hull([...q, ...round[(i + 1) % round.length]!]))] : []))));
}

/**
 * The bead along a loop, `way` the side that comes off, only where the piece lies beside it. Where the wall was evened out past a sharp turn
 * of the loop, the piece stops short of it: a bead there would give it a tongue as thin as a hair, out over the rest. `shown`: the skin
 * of the part that was cut. A hair is skin: where the loop goes over the face of an earlier cut (the hollow a limb sat in, the flat face
 * a head came off), there is none, and a bead there would only give the piece a rail as thin as itself along that face.
 * `on`: only between points that both have it (a line moved to the bottom of a groove has no skin beside it to take, `intoFold`).
 * As for the piece, skin within twice the bead of a point counts: the lines worked out for limbs lie up to a tenth of a mm off the skin.
 */
export function beadBeside(engine: Engine, own: Own, loop: readonly Vec3[], piece: TriMesh, way: Vec3, mm: number, shown: TriTree | null = null, on: readonly boolean[] | null = null): Manifold {
  const skin = new TriTree(piece.positions, piece.indices), u = unit(cross(way, Math.abs(way[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  return beadAlong(engine, own, loop, u, cross(way, u), way, mm, loop.map((q, i) => (!on || on[i]!) && skin.nearest(...q, 2 * mm) < 2 * mm && (!shown || shown.nearest(...q, 2 * mm) < 2 * mm)));
}

/**
 * Which of the `ways` (angles, rising) the sheet of a groove cut takes at each point of a closed loop: where it goes through least material
 * (`met`: mm at each point and way), turning little from one point to the next, and near the way the groove opens (`opens`) where several are
 * clear. A way counts with the two beside it, so that the sheet keeps off the sides of the groove. The best of all lines round the loop, step
 * by step; it is closed by going round three times and keeping the round in the middle.
 */
export function clearest(met: readonly (readonly number[])[], ways: readonly number[], opens: readonly number[], { turnMm, awayMm }: ClearSizes): number[] {
  const n = met.length, m = ways.length, deg = 180 / Math.PI, turn = (a: number, b: number): number => turnMm * (((ways[a]! - ways[b]!) * deg) / 10) ** 2;
  const cost = met.map((row, i) => row.map((w, k) => (row[Math.max(0, k - 1)]! + 2 * w + row[Math.min(m - 1, k + 1)]!) / 4 + awayMm * Math.abs(ways[k]! - opens[i]!) * deg));
  let sum = cost[0]!.slice();
  const from: Int32Array[] = [];
  for (let s = 1; s < 3 * n; s++) {
    const back = new Int32Array(m), next = cost[s % n]!.map((own, k) => {
      let least = Infinity;
      for (let j = 0; j < m; j++) { const all = sum[j]! + turn(j, k); if (all < least) { least = all; back[k] = j; } }
      return least + own;
    });
    from.push(back);
    sum = next;
  }
  const line = new Array<number>(n).fill(0);
  let k = sum.indexOf(Math.min(...sum));
  for (let s = 3 * n - 1; s >= n; s--) { if (s < 2 * n) line[s - n] = ways[k]!; k = from[s - 1]![k]!; }
  return line;
}

/**
 * The cutting tool for a loop, `way` pointing to the side that comes off. Throws when the loop, seen along `way`, crosses itself, or
 * leaves no floor.
 */
function toolFor(engine: Engine, own: Own, drawn: readonly Vec3[], way: Vec3, sizes: CurveCutSizes, even: boolean, groove: { opens: readonly Vec3[]; sizes: GrooveSizes; topMm: number; through: (from: Vec3, way: Vec3, reach: number) => number } | null = null): Tool {
  const c: Vec3 = [0, 0, 0];
  for (const q of drawn) for (let k = 0; k < 3; k++) c[k]! += q[k]! / drawn.length;
  const e: Vec3 = Math.abs(way[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(way, e)), v = cross(way, u);
  // Across, across and up, from the middle of the loop; anticlockwise seen from the side that comes off.
  let at = drawn.map((q): Vec3 => { const r = sub(q, c); return [dot(r, u), dot(r, v), dot(r, way)]; });
  const turn = (): number => at.reduce((s, q, i) => s + (q[0] * at[(i + 1) % at.length]![1] - q[1] * at[(i + 1) % at.length]![0]) / 2, 0);
  let opens = groove?.opens.map((q): Vec3 => [dot(q, u), dot(q, v), dot(q, way)]) ?? [];
  if (turn() < 0) { at = at.reverse(); opens = opens.reverse(); }
  const n = at.length, flat = at.map((q): [number, number] => [q[0], q[1]]), drawnOutline = new engine.CrossSection([flat]), area = turn();
  const simple = drawnOutline.numContour() === 1 && Math.abs(drawnOutline.area() - area) <= 0.02 * area;
  // A hair wider than the loop all round, so that the skin between two of its points never lies outside the tool.
  const bead = sizes.tight ? (sizes.beadMm ?? 0) : 0, outline = drawnOutline.offset(bead || groove?.sizes.clear ? 0 : OUT_MM, 'Miter');
  drawnOutline.delete();
  const floor = Math.min(...at.map((q) => q[2])) - sizes.marginMm, high = Math.max(...at.map((q) => q[2])), top = high + 2 * sizes.collarMm, room = roomIn(flat), lean = Math.tan((sizes.wallDeg * Math.PI) / 180);
  // A cone with its point at a point of the loop: downward to under the floor for the wall, upward to over the top for the lid.
  const cone = (q: Vec3, from: number, to: number, slope: number): Vec3[] => {
    const r = Math.abs(to - from) * slope, ring: Vec3[] = [[q[0], q[1], from]];
    for (let k = 0; k < ROUND; k++) ring.push([q[0] + r * Math.cos((2 * Math.PI * k) / ROUND), q[1] + r * Math.sin((2 * Math.PI * k) / ROUND), to]);
    return ring;
  };
  // Where the loop climbs straight up the skin, the skin beside it is the piece's as high as the loop goes there: the lid starts over the
  // highest point of the loop nearby, not over each point's own height.
  const away = (i: number, j: number): number => Math.hypot(at[j]![0] - at[i]![0], at[j]![1] - at[i]![1]);
  const lift = at.map((q, i) => at.reduce((h, r, j) => (away(i, j) <= sizes.collarMm ? Math.max(h, r[2]) : h), q[2]) + sizes.collarMm);
  // Where the loop climbs more steeply than a cone leans, the cone at one point would take in the next: there it is made as steep as the loop.
  const fits = (i: number, from: number, sign: 1 | -1): number => {
    let most = Infinity;
    for (let j = 0; j < n; j++) {
      const rise = sign * (at[j]![2] - from);
      if (rise > 0) most = Math.min(most, away(i, j) / rise);
    }
    return most;
  };
  // The wall, as steep as each point of the loop allows on its own. At any height its outline is then the loop's less a disc round
  // every point of the loop above that height, as wide as the cone there is, and where the loop climbs the discs differ by as much as
  // their points lie apart: the larger one reaches the smaller one's point, and the face has a round bite there, down to the loop.
  const deep = at.map((q) => q[2] + HAIR_MM - floor), shallow = groove?.sizes.shallow, leans = deep.map((mm) => (shallow ? Math.max(lean, Math.min(shallow.inMm / mm, Math.tan((shallow.mostDeg * Math.PI) / 180))) : lean));
  const plain = at.map((q, i) => Math.max(STEEPEST, Math.min(leans[i]!, (sizes.mostIn * room) / deep[i]!, fits(i, q[2], -1))));
  // Evened out: a disc stays `clearIn` of the way short of every lower point of the loop at that point's height, which makes a cone
  // steeper, and at the floor two discs differ by `evenIn` of how far they lie apart at most, which takes the reach of a cone back to
  // that of its neighbours. And from one cone to the next the slope changes little by little: each takes the steepest slope within
  // `evenMm` along the loop, and then the mean of those within the same length, half of it at a time. That has no corner in it, which
  // would stand in the wall as a crease from the loop to the floor. A cone only gets steeper by any of this, so the wall still prints.
  const evened = (): number[] => {
    const share = (q: number): number => Math.min(1, Math.max(0, q)), arc = [0];
    for (let i = 0; i < n; i++) arc.push(arc[i]! + away(i, (i + 1) % n));
    const most = at.map((q, i) => Math.max(STEEPEST, Math.min(plain[i]!, share(sizes.clearIn) * fits(i, q[2], -1))) * deep[i]!);
    const reach = most.map((r, i) => most.reduce((m, t, j) => Math.min(m, t + share(sizes.evenIn) * away(i, j)), r));
    const within = (i: number, j: number, mm: number): boolean => { const d = Math.abs(arc[i]! - arc[j]!); return Math.min(d, arc[n]! - d) <= mm; };
    const over = (of: number[], mm: number, how: (near: number[]) => number): number[] => of.map((_, i) => how(of.filter((__, j) => within(i, j, mm))));
    const mean = (near: number[]): number => near.reduce((a, b) => a + b, 0) / near.length, half = Math.max(0, sizes.evenMm) / 2;
    return over(over(over(reach.map((r, i) => r / deep[i]!), 2 * half, (near) => Math.min(...near)), half, mean), half, mean).map((q) => Math.max(STEEPEST, q));
  };
  const down = even ? evened() : plain, up = at.map((_, i) => Math.max(STEEPEST, Math.min(1, fits(i, lift[i]! - sizes.collarMm, 1))));
  // From one point of the loop to the next both cones lean alike, the steeper way: what they sweep out between them is then no wider than either.
  // The cones of an evened wall are steep where the loop climbs, and a steep cone leaves a sheet thinner than a hair standing between
  // itself and the side of the tool, which is that hair wider than the loop. So an evened wall is taken straight down outside the tool
  // as well, from as far under the loop as it lies outside it: what is left of the sheet is a strip that leans like any wall.
  const outside = at.map((q, i): [number, number] => {
    const a = at[(i - 1 + n) % n]!, b = at[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] + (2 * OUT_MM * (b[1] - a[1])) / l, q[1] - (2 * OUT_MM * (b[0] - a[0])) / l];
  });
  const curtain = (i: number, from: number, to: number): Vec3[] => [[...outside[i]!, from - 2 * OUT_MM], [...outside[i]!, to]];
  const swept = (from: number[], to: number, slope: number[], closed: boolean): Manifold => own(engine.Manifold.union(at.map((q, i) => {
    const j = (i + 1) % n, s = Math.min(slope[i]!, slope[j]!);
    return own(engine.Manifold.hull([...cone(q, from[i]!, to, s), ...cone(at[j]!, from[j]!, to, s), ...(closed ? [...curtain(i, from[i]!, to), ...curtain(j, from[j]!, to)] : [])]));
  })));
  let prism: Manifold;
  try {
    if (!simple) throw new MeshError('bad-pick', 'Seen straight on, this loop crosses itself. Draw it once round the part, without loops in it.');
    prism = own(outline.extrude((groove ? Math.max(groove.topMm, top + groove.sizes.reachMm) + 1 : top) - floor));
  } finally {
    outline.delete();
  }
  const wall = swept(at.map((q) => q[2] + HAIR_MM), floor - 1, down, even);
  let local: Manifold;
  if (groove) {
    // All that lies over the wall inside the loop, and outside it all that lies over a sheet that goes outward from the loop the way
    // the groove opens there: nothing of the tool hangs over anything else of it, so what it takes comes off straight along the way.
    const g = groove.sizes, rise = (g.riseDeg * Math.PI) / 180, fall = (-g.fallDeg * Math.PI) / 180;
    let tilt = at.map((q, i) => {
      const a = at[(i - 1 + n) % n]!, b = at[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = opens[i]!;
      // Outward seen along the way, and up: flat outward where the skin says nothing.
      const out = (o[0] * (b[1] - a[1]) - o[1] * (b[0] - a[0])) / l;
      return Math.hypot(out, o[2]) > 1e-9 ? Math.max(fall, Math.min(rise, Math.atan2(o[2], out))) : 0;
    });
    const arc = [0];
    for (let i = 0; i < n; i++) arc.push(arc[i]! + away(i, (i + 1) % n));
    const reach = Math.max(0, Math.round(g.evenMm / 2 / (arc[n]! / n)));
    for (let round = 0; round < 2 && reach > 0; round++) tilt = tilt.map((_, i) => { let s = 0; for (let j = -reach; j <= reach; j++) s += tilt[(i + j + n * (reach + 1)) % n]!; return s / (2 * reach + 1); });
    if (g.clear) {
      const step = (g.clear.stepDeg * Math.PI) / 180, ways = Array.from({ length: Math.floor((rise - fall) / step + 1e-6) + 1 }, (_, k) => fall + k * step), side = at.map((q, i): [number, number] => [(outside[i]![0] - q[0]) / (2 * OUT_MM), (outside[i]![1] - q[1]) / (2 * OUT_MM)]);
      const inWorld = (q: Vec3): Vec3 => along(along([q[0] * u[0], q[0] * u[1], q[0] * u[2]], q[1], v), q[2], way);
      const met = at.map((q, i) => ways.map((w) => groove.through(along(c, 1, inWorld(q)), inWorld([side[i]![0] * Math.cos(w), side[i]![1] * Math.cos(w), Math.sin(w)]), g.reachMm)));
      tilt = clearest(met, ways, tilt, g.clear);
      tilt = tilt.map((w, i) => (tilt[(i - 1 + n) % n]! + 2 * w + tilt[(i + 1) % n]!) / 4);
    }
    const far = at.map((q, i): Vec3 => [outside[i]![0] + ((outside[i]![0] - q[0]) / (2 * OUT_MM)) * g.reachMm * Math.cos(tilt[i]!), outside[i]![1] + ((outside[i]![1] - q[1]) / (2 * OUT_MM)) * g.reachMm * Math.cos(tilt[i]!), q[2] + g.reachMm * Math.sin(tilt[i]!)]);
    const roof = Math.max(groove.topMm, top + g.reachMm) + 1, over = (q: Vec3): Vec3 => [q[0], q[1], roof];
    const sheet = own(engine.Manifold.union(at.map((q, i) => { const j = (i + 1) % n; return own(engine.Manifold.hull([q, at[j]!, far[i]!, far[j]!, over(q), over(at[j]!), over(far[i]!), over(far[j]!)])); })));
    local = own(engine.Manifold.union([own(engine.Manifold.difference([own(prism.translate([0, 0, floor])), wall])), sheet]));
  } else local = own(engine.Manifold.difference([own(prism.translate([0, 0, floor])), wall, swept(lift, top + 1, up, false)]));
  if (bead) local = own(engine.Manifold.union([local, beadAlong(engine, own, at, [1, 0, 0], [0, 1, 0], [0, 0, 1], bead)]));
  const world = [...u, 0, ...v, 0, ...way, 0, ...c, 1] as Parameters<Manifold['transform']>[0];
  // The room between the piece and its recess: all that lies between the wall as it was cut and the same wall moved into the rest by
  // the gap, square to it, and between the floor and a floor that lies the end gap under it. A cone moved square to its side is the
  // same cone with its point lower. What lies under the wall within the ledge of the loop, seen along the cut, stays: there the
  // two touch. Only what lies under the wall and the floor is taken: all that the rest has over them is left as it is.
  const recess = (share = 1): Manifold | null => {
    const gap = share * Math.max(0, sizes.gapMm), end = endGap(sizes);
    if (!(end > 0)) return null;
    const under = floor - end, roof = high + 1, strip = Math.max(sizes.ledgeMm, 2 * OUT_MM);
    const moved = (by: number, to: number): Manifold | null => {
      const pieces: Manifold[] = [];
      at.forEach((q, i) => {
        const j = (i + 1) % n, s = Math.min(down[i]!, down[j]!), lower = (by * Math.hypot(1, s)) / s, a = q[2] + HAIR_MM - lower, b = at[j]![2] + HAIR_MM - lower;
        // A cone whose point comes to lie under where it ends is gone: its wall was nearer to the loop than the gap.
        const points = [...(a > to ? [...cone(q, a, to, s), ...(even ? curtain(i, a, to) : [])] : []), ...(b > to ? [...cone(at[j]!, b, to, s), ...(even ? curtain(j, b, to) : [])] : [])];
        if (!points.length) return;
        try {
          const piece = own(engine.Manifold.hull(points));
          if (piece.volume() > 0) pieces.push(piece);
        } catch (e) {
          if (isFatal(e)) throw e;
          /* two cones at one place */
        }
      });
      return pieces.length ? own(engine.Manifold.union(pieces)) : null;
    };
    const disc = (q: Vec3, z: number): Vec3[] => Array.from({ length: STRIP_ROUND }, (_, k): Vec3 => [q[0] + strip * Math.cos((2 * Math.PI * k) / STRIP_ROUND), q[1] + strip * Math.sin((2 * Math.PI * k) / STRIP_ROUND), z]);
    const tube = own(engine.Manifold.union(at.map((q, i) => { const o = at[(i + 1) % n]!; return own(engine.Manifold.hull([...disc(q, under - 1), ...disc(q, roof), ...disc(o, under - 1), ...disc(o, roof)])); })));
    const drawnAgain = new engine.CrossSection([flat]), wider = drawnAgain.offset(OUT_MM, 'Miter');
    drawnAgain.delete();
    try {
      const back = moved(gap, under - 1), piece = moved(-INTO_MM, floor - 1);
      const inside = own(own(wider.extrude(roof - floor - INTO_MM)).translate([0, 0, floor + INTO_MM])), within = piece ? own(inside.subtract(piece)) : inside;
      const all = own(own(wider.extrude(roof - under)).translate([0, 0, under]));
      const taken = own(engine.Manifold.difference([all, ...(back ? [back] : []), ...(piece ? [own(piece.intersect(tube))] : []), within]));
      return taken.isEmpty() ? null : own(taken.transform(world));
    } finally {
      wider.delete();
    }
  };
  const shape = own(local.transform(world)), m = shape.getMesh64(), p = m.vertProperties, x = m.triVerts, kind = new Uint8Array(x.length / 3), floorAt: Vec3 = [0, 0, 0];
  if (m.numProp !== 3 || !(shape.volume() > 0) || shape.decompose().map(own).length !== 1) throw new MeshError('cut-failed', 'The cut along this loop could not be built. Draw the loop a little differently.');
  let floorMm2 = 0, wallMm2 = 0;
  for (let t = 0; t < kind.length; t++) {
    const q = [0, 1, 2].map((i): Vec3 => { const o = 3 * x[3 * t + i]!; return [p[o]!, p[o + 1]!, p[o + 2]!]; }) as [Vec3, Vec3, Vec3];
    const w = cross(sub(q[1], q[0]), sub(q[2], q[0])), size = Math.hypot(...w), faces = dot(w, way) / (size || 1), low = q.every((r) => Math.abs(dot(sub(r, c), way) - floor) < 1e-6);
    // Of a tool that goes on outward through the groove: what lies outside the loop, seen along the way, is the sheet.
    const mid = sub(along(along(q[0], 1, q[1]), 1, q[2]).map((r) => r / 3) as Vec3, c), sheet = !!groove && !low && !insideOutline(flat, [dot(mid, u), dot(mid, v)]);
    kind[t] = low ? FLOOR : faces > 0.02 ? LID : sheet ? SHEET : WALL;
    if (low) {
      floorMm2 += size / 2;
      for (let k = 0; k < 3; k++) floorAt[k]! += ((size / 2) * (q[0][k]! + q[1][k]! + q[2][k]!)) / 3;
    } else if (kind[t] === WALL) wallMm2 += size / 2;
  }
  if (!(floorMm2 >= sizes.leastFloorMm2)) throw new MeshError('bad-pick', 'This loop is too small to leave a flat face to stand on.');
  // The same shape again, with every triangle known by its number.
  const id = engine.Manifold.reserveIDs(1);
  const solid = own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: p, triVerts: x, runIndex: new Uint32Array([0, x.length]), runOriginalID: new Uint32Array([id]), faceID: Uint32Array.from(kind, (_, t) => t) })));
  return { solid, id, kind, floorMm2, wallMm2, depthMm: high - floor, floorAt: floorAt.map((q) => q / floorMm2) as Vec3, room: recess };
}

/** Air narrower than this under a point of the loop is no groove, mm. */
const FOLD_LEAST = 0.05;
/** Skin over the line of up to this much, mm, does not make it a line in the material (`intoFold`): a line lies as far off the skin as that. */
const FOLD_SKIN = 0.15;
/** How steeply the bottom of the groove is looked for, as shares of the slope of the wall: the wall's own first. */
const FOLD_WAYS = [1, 0.6, 0.25, 0];
/**
 * The loop of a groove moved to the bottom of it: from each point inward and down as the wall goes, to where that comes into material again,
 * when it goes through air first, and through no more than `mostMm` of it. Points with material right behind them stay, and so do those
 * over a wide hollow. `crossed`: where a line from a point goes into (-1) and out of (1) material, by distance.
 */
function intoFold(loop: readonly Vec3[], way: Vec3, slope: number, mostMm: number, crossed: Crossed): Vec3[] {
  return behind(loop, way, slope, mostMm, crossed).map((f, i) => (f ? along(loop[i]!, f.mm, f.to) : loop[i]!));
}
type Crossed = (from: Vec3, to: Vec3, reach: number) => [number, number][];
/** For each point of a loop, where the wall goes into material behind it: how far, through air, and which way. Null with material right behind it, or none within `mostMm`. */
function behind(loop: readonly Vec3[], way: Vec3, slope: number, mostMm: number, crossed: Crossed, skinMm = FOLD_SKIN): ({ mm: number; to: Vec3 } | null)[] {
  const n = loop.length, middle: Vec3 = [0, 0, 0], around: Vec3 = [0, 0, 0];
  for (const q of loop) for (let k = 0; k < 3; k++) middle[k]! += q[k]! / n;
  loop.forEach((q, i) => { const w = cross(sub(q, middle), sub(loop[(i + 1) % n]!, middle)); for (let k = 0; k < 3; k++) around[k]! += w[k]!; });
  const turn = Math.sign(dot(around, way)) || 1;
  return loop.map((q, i) => {
    const out = unit(cross(sub(loop[(i + 1) % n]!, loop[(i - 1 + n) % n]!), way));
    // Down as the wall goes; where that runs along in the side of the groove, flatter.
    for (const flat of FOLD_WAYS) {
      const to = unit(along(out.map((v) => -turn * v) as Vec3, -flat / slope, way));
      let at = 0, skin = 0;
      for (const [mm, side] of crossed(q, to, mostMm + skinMm)) {
        if (side > 0) skin += mm - at;
        else if (mm - at > FOLD_LEAST && skin <= skinMm) return { mm, to };
        if (skin > skinMm) break;
        at = mm;
      }
    }
    return null;
  });
}
/** Of what stands in front of the groove the wall may go through this much before it comes to the air behind, mm. */
const HANG_SKIN = 1;
/**
 * Which points of the loop of a groove hang in front of it: the wall goes through more air than `foldMm` behind them, so the cut leaves the line where it
 * is and comes out beyond the groove; and through no more than `mostMm`, else it is a wide hollow and no groove. Also those that the cut follows into the
 * groove by itself, but by more than `leastMm`: the seam comes out that far beside them.
 */
export function hangs(tree: TriTree, loop: readonly Vec3[], way: Vec3, wallDeg: number, foldMm: number, leastMm: number, mostMm: number): boolean[] {
  // As the cut itself looks (`cutAlongLoop`): a ray also tells what lies a little beyond its reach, and the cut follows its line there too.
  const crossed: Crossed = (from, to, reach) => { const met: [number, number][] = []; tree.ray(from, to, (_, mm, side) => { met.push([mm, side]); }, reach); return met.sort((a, b) => a[0] - b[0]); };
  const up = unit(way), slope = Math.tan((wallDeg * Math.PI) / 180), near = behind(loop, up, slope, foldMm, crossed), far = behind(loop, up, slope, mostMm, crossed, HANG_SKIN);
  return far.map((f, i) => (near[i]?.mm ?? (f ? Infinity : 0)) > leastMm);
}

/** The way out of the skin at each point of the loop, evened out along it. */
function waysOut(body: TriMesh, loop: readonly Vec3[]): Vec3[] {
  const { positions: p, indices: x } = body, tree = new TriTree(p, x);
  let out = loop.map((q): Vec3 => {
    const t = tree.nearestTriangle(q[0], q[1], q[2]);
    if (t < 0) return [0, 0, 0];
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    return unit(cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!]));
  });
  const n = out.length;
  for (let r = 0; r < 6; r++) out = out.map((m, i) => unit([0, 1, 2].map((k) => out[(i - 1 + n) % n]![k]! + 2 * m[k]! + out[(i + 1) % n]![k]!) as Vec3));
  return out;
}

/**
 * Which way the groove opens at each point of the loop: the way the skin within `mm` of it faces, taken together, so in a groove
 * between two sides the way out between them. Where the loop has no skin near it, across the face of an earlier cut, it opens as at
 * the nearest points that have.
 */
export function opensAt(body: Local, loop: readonly Vec3[], mm: number, shown: (triangle: number) => boolean): Vec3[] {
  const { positions: p, indices: x, source } = body, tree = new TriTree(p, x), n = loop.length;
  const out = loop.map((q): Vec3 | null => {
    const sum: Vec3 = [0, 0, 0];
    tree.query(q[0] - mm, q[1] - mm, q[2] - mm, q[0] + mm, q[1] + mm, q[2] + mm, (t) => {
      if (!shown(source[t]!)) return;
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
      if (Math.hypot((p[a]! + p[b]! + p[c]!) / 3 - q[0], (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3 - q[1], (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3 - q[2]) > mm) return;
      const w = cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!]);
      for (let k = 0; k < 3; k++) sum[k]! += w[k]!;
    });
    return Math.hypot(...sum) > 1e-9 ? unit(sum) : null;
  });
  if (out.every((q) => !q)) return loop.map((): Vec3 => [0, 0, 0]);
  return out.map((q, i): Vec3 => {
    if (q) return q;
    let before = 1, after = 1;
    while (!out[(i - before + n * before) % n]) before++;
    while (!out[(i + after) % n]) after++;
    const a = out[(i - before + n * before) % n]!, b = out[(i + after) % n]!;
    return unit([0, 1, 2].map((k) => after * a[k]! + before * b[k]!) as Vec3);
  });
}

/** What the tool left on a solid: how much floor, mm2, how far from the loop the lid still shows, mm; 0 when it does not; and how much of it shows, mm2. */
function left(solid: Manifold, tool: Tool, loop: readonly Vec3[] | null = null): { floorMm2: number; lidFarMm: number; lidMm2: number } {
  const m = solid.getMesh64(), p = m.vertProperties, x = m.triVerts, s = m.numProp;
  let floorMm2 = 0, lidFarMm = 0, lidMm2 = 0;
  for (let r = 0; r < m.runOriginalID.length; r++) {
    if (m.runOriginalID[r] !== tool.id) continue;
    for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) {
      const kind = tool.kind[m.faceID[t]!]!;
      if (kind === WALL || kind === SHEET || (kind === LID && !loop)) continue;
      const q = [0, 1, 2].map((i): Vec3 => { const o = s * x[3 * t + i]!; return [p[o]!, p[o + 1]!, p[o + 2]!]; }) as [Vec3, Vec3, Vec3];
      if (kind === FLOOR) floorMm2 += Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) / 2;
      // Its middle too: a flat lid has corners only at its edge, near the loop, however far it reaches.
      else {
        for (const c of [...q, along(along(q[0], 1, q[1]), 1, q[2]).map((r) => r / 3) as Vec3]) lidFarMm = Math.max(lidFarMm, awayFrom(loop!, c));
        lidMm2 += Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) / 2;
      }
    }
  }
  return { floorMm2, lidFarMm, lidMm2 };
}

/** How far a point lies from the loop. */
function awayFrom(loop: readonly Vec3[], q: Vec3): number {
  let least = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!, d = sub(loop[(i + 1) % loop.length]!, a), f = Math.max(0, Math.min(1, dot(sub(q, a), d) / (dot(d, d) || 1)));
    least = Math.min(least, Math.hypot(...sub(q, along(a, f, d))));
  }
  return least;
}

/**
 * How far the seam of a part, where its cut face meets its skin, lies from the loop at most, mm. `shown`: whether a triangle of the
 * model is skin that is seen; the face of an earlier cut is not, and where this cut meets it no seam shows.
 */
function seamOff({ positions: p, indices: x, source }: Local, loop: readonly Vec3[], shown: (triangle: number) => boolean, nearMm = Infinity): { most: number; farShare: number } {
  const skin = new Uint8Array(p.length / 3), seen = new Uint8Array(p.length / 3);
  for (let t = 0; t < source.length; t++) if (source[t]! >= 0 && shown(source[t]!)) for (let k = 0; k < 3; k++) skin[x[3 * t + k]!] = 1;
  let most = 0, all = 0, far = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! >= 0) continue;
    for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      if (!skin[v] || seen[v]) continue;
      seen[v] = 1;
      const d = awayFrom(loop, [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]);
      most = Math.max(most, d);
      all++;
      if (d > nearMm) far++;
    }
  }
  return { most, farShare: all ? far / all : 0 };
}

/** The loop in even steps of about `stepMm`, between `LEAST_STEPS` and `most` of them; from each of its `corners` to the next, so that those stay. */
function betweenCorners(loop: readonly Vec3[], corners: readonly number[], stepMm: number, most: number): Vec3[] {
  const n = loop.length, points: Vec3[] = [], runs = corners.map((c, k) => { const count = ((corners[(k + 1) % corners.length]! - c + n - 1) % n) + 1; return Array.from({ length: count + 1 }, (_, i) => loop[(c + i) % n]!); });
  const long = runs.map((r) => r.reduce((s, q, i) => (i ? s + Math.hypot(...sub(q, r[i - 1]!)) : 0), 0)), all = long.reduce((s, l) => s + l, 0), count = Math.min(Math.max(LEAST_STEPS, most), Math.max(LEAST_STEPS, Math.round(all / stepMm)));
  runs.forEach((r, k) => {
    const steps = Math.max(1, Math.round((count * long[k]!) / all));
    for (let s = 0, i = 1, past = 0; s < steps; s++) {
      const to = (s * long[k]!) / steps;
      let l = Math.hypot(...sub(r[i]!, r[i - 1]!));
      while (i < r.length - 1 && past + l < to) { past += l; i++; l = Math.hypot(...sub(r[i]!, r[i - 1]!)); }
      points.push(along(r[i - 1]!, (to - past) / (l || 1), sub(r[i]!, r[i - 1]!)));
    }
  });
  return points;
}

/** The loop in even steps of about `stepMm`, between `LEAST_STEPS` and `most` of them. */
export function evenly(loop: readonly Vec3[], stepMm: number, most: number): Vec3[] {
  const n = loop.length, at = [0];
  for (let i = 0; i < n; i++) at.push(at[i]! + Math.hypot(...sub(loop[(i + 1) % n]!, loop[i]!)));
  const all = at[n]!, count = Math.min(Math.max(LEAST_STEPS, most), Math.max(LEAST_STEPS, Math.round(all / stepMm))), points: Vec3[] = [];
  for (let k = 0, i = 0; k < count; k++) {
    const s = (k * all) / count;
    while (at[i + 1]! < s) i++;
    points.push(along(loop[i]!, (s - at[i]!) / (at[i + 1]! - at[i]! || 1), sub(loop[(i + 1) % n]!, loop[i]!)));
  }
  return points;
}

/** The edge of the flat floor of a tool, one point after the other: the sides of its floor triangles that only one of them has. */
function floorRing(tool: Tool): Vec3[] {
  const m = tool.solid.getMesh64(), p = m.vertProperties, x = m.triVerts, n = m.numProp, next = new Map<number, number>(), sides = new Set<string>();
  for (let t = 0; t < x.length / 3; t++) if (tool.kind[m.faceID[t]!] === FLOOR) for (let k = 0; k < 3; k++) sides.add(`${x[3 * t + k]!} ${x[3 * t + ((k + 1) % 3)]!}`);
  for (const side of sides) { const [from, to] = side.split(' ').map(Number) as [number, number]; if (!sides.has(`${to} ${from}`)) next.set(from, to); }
  let ring: number[] = [];
  const seen = new Set<number>();
  for (const first of next.keys()) {
    const round: number[] = [];
    for (let at: number | undefined = first; at !== undefined && !seen.has(at); at = next.get(at)) { seen.add(at); round.push(at); }
    if (round.length > ring.length) ring = round;
  }
  return ring.map((i): Vec3 => [p[n * i]!, p[n * i + 1]!, p[n * i + 2]!]);
}

interface Tried { piece: Local; taken: Manifold; rest: Manifold; tool: Tool; way: Vec3; seamOffMm: number; seamFarShare: number; even: boolean }

/** Without its shells that have no thickness. */
function withoutFilms(m: Local): Local {
  const all = edges(m.indices), flat = new Set(findBodies(m, all).flat), keep = flat.size ? Array.from(m.source.keys()).filter((t) => !flat.has(all.shell[t]!)) : null;
  return keep ? { ...m, indices: Uint32Array.from(keep.flatMap((t) => [m.indices[3 * t]!, m.indices[3 * t + 1]!, m.indices[3 * t + 2]!])), source: Int32Array.from(keep, (t) => m.source[t]!) } : m;
}

/**
 * Cuts `mesh` along the closed `loop`, which lies on its skin. The side that comes off is the one `toward` points to; without it, the
 * side the skin at the loop faces, or the smaller one when either would do. The floor lies across the plane the loop is nearest to;
 * with `exact` it lies across `toward` itself, so that a piece can be made to stand another way. Throws instead of giving parts that
 * fail a check. Where the loop goes across the face of an earlier cut (triangles of `mesh` whose `source` is negative), it need not lie
 * on it: how far the seam lies from the loop is only measured on the skin. With `groove` the cut goes on outward from the loop through
 * the groove it lies in, in place of the collar and the lid: for the rim of a shell. With `foot`, points round a root of
 * the piece that lies beyond the loop, what the rest has inside their hull and joined to the piece comes off with the piece (see
 * above); where that is nothing, or more than the piece itself, or would leave too little of the flat floor, or would not come free, or would leave
 * the rest in pieces, the cut is made without it (`footMm3` 0). `footStop`: a plane the foot's pocket ends at, on the side its
 * normal points to. `byHand`: of a loop drawn by hand, which of its points are corners, that the cut keeps, and the way across it, for
 * the floor (missing: across the plane the loop is nearest to); without it the cut follows the loop in even steps all round, where a corner may fall between two, and the floor lies across
 * the plane the loop is nearest to.
 */
export function cutAlongLoop(engine: Engine, mesh: TriMesh, loop: readonly Vec3[], sizes: CurveCutSizes = CURVE_CUT_SIZES, toward?: Vec3, exact = false, groove: GrooveSizes | null = null, foot: readonly Vec3[] | null = null, footStop: Plane | null = null, byHand: { corners: readonly number[]; across?: Vec3 } | null = null): CurveCut {
  const drawn = loop.filter((q, i) => Math.hypot(...sub(q, loop[(i + 1) % loop.length]!)) > 1e-6);
  if (drawn.length < 3 || !drawn.every((q) => q.every(Number.isFinite))) throw new MeshError('bad-pick', 'Draw a closed loop with more dots first.');
  // Of a line of only a few points each is a corner: a square was refused here, and dots added to it were taken out again before they came here (2027-01-01).
  const kept = byHand || drawn.length >= 6 ? (byHand?.corners ?? []).map((c) => drawn.indexOf(loop[c]!)).filter((c) => c >= 0) : drawn.map((_, i) => i), stepped = kept.length ? betweenCorners(drawn, kept, sizes.stepMm, sizes.mostSteps) : evenly(drawn, sizes.stepMm, sizes.mostSteps);
  if (toward && !(Math.hypot(...toward) > 0)) throw new MeshError('bad-pick', 'The way the piece comes off has no direction.');
  // The face of an earlier cut is no skin: a loop may go across it (the hollow a limb sat in, on the rim of a shell), and no seam is seen there.
  const model = connect(mesh), shown = (triangle: number): boolean => (sizes.madeIsSkin ? model.source[triangle] !== -1 : model.source[triangle]! >= 0), normal = toward && exact ? unit(toward) : unit(byHand?.across ?? planeOf(stepped).plane.normal);
  let points = stepped;
  return withSolids((own) => {
    const { originalId, bodies } = prepare(engine, model, own);
    // The body the loop lies on: the one whose skin is nearest to it.
    const near = new TriTree(model.positions, model.indices).nearestTriangle(...points[0]!), home = bodies.find((b) => b.part.source.includes(near)) ?? bodies[0]!;
    if (!(home.volume > 0)) throw new MeshError('bad-pick', 'This loop lies on a hollow space, not on the part.');
    let around: TriTree | null = null;
    // Where a straight line goes into (-1) and out of (1) material, by distance.
    const crossed = (from: Vec3, to: Vec3, reach: number): [number, number][] => {
      const met: [number, number][] = [];
      (around ??= new TriTree(home.part.positions, home.part.indices)).ray(from, to, (_, mm, side) => { met.push([mm, side]); }, reach);
      return met.sort((a, b) => a[0] - b[0]);
    };
    if (groove?.clear && toward) points = intoFold(points, dot(toward, normal) >= 0 ? normal : (normal.map((q) => -q) as Vec3), Math.tan((sizes.wallDeg * Math.PI) / 180), groove.clear.foldMm, crossed);
    const out = waysOut(home.part, points), faces = out.reduce((s, m) => s + dot(m, normal), 0) / out.length;
    const first: Vec3 = (toward ? dot(toward, normal) : faces) >= 0 ? normal : (normal.map((q) => -q) as Vec3);
    // Every crumb is kept: its skin has to end up on one of the two parts.
    const pieces = (m: Manifold): Manifold[] => m.decompose().map(own);
    const why: { first: MeshError | null } = { first: null };
    // For a cut that goes on outward through the groove: which way the groove opens, and how far the part reaches along a way.
    const opens = groove ? opensAt(home.part, points, groove.bandMm, shown) : [], middle: Vec3 = [0, 0, 0];
    for (const q of points) for (let k = 0; k < 3; k++) middle[k]! += q[k]! / points.length;
    const topOf = (way: Vec3): number => { const p = home.part.positions; let most = -Infinity; for (let i = 0; i < p.length; i += 3) most = Math.max(most, (p[i]! - middle[0]) * way[0] + (p[i + 1]! - middle[1]) * way[1] + (p[i + 2]! - middle[2]) * way[2]); return most; };
    // How much material a straight line of so many mm goes through.
    const through = (from: Vec3, to: Vec3, reach: number): number => {
      const met = crossed(from, to, reach);
      let mm = 0, at = 0;
      // Out of material: what lies behind was it. In material at the end: what is left is.
      for (const [d, side] of met) { if (side > 0) mm += d - at; at = d; }
      return met.length && met[met.length - 1]![1] < 0 ? mm + reach - at : mm;
    };
    const attemptAs = (way: Vec3, even: boolean, floorOff = FLOOR_OFF): Tried | null => {
      // What a try made is given back as soon as it fails: four in a row kept it all, and the engine ran out of memory on a figure of 1.1 million triangles (2027-01-01).
      const mine: Manifold[] = [];
      let good = false;
      // The room of a good cut is only made later, with the same `hold`: from then on all goes where the rest of the cut is given back from.
      const hold = <S extends Manifold>(solid: S): S => { if (good) return own(solid); mine.push(solid); return solid; };
      try {
        const tried = tryAs(way, even, floorOff, hold);
        good = true;
        mine.forEach(own);
        return tried;
      } catch (e) {
        if (!(e instanceof MeshError) || isFatal(e)) throw e;
        if (!even) why.first ??= e;
        return null;
      } finally {
        if (!good) for (const solid of mine) solid.delete();
      }
    };
    const tryAs = (way: Vec3, even: boolean, floorOff: number, own: <S extends Manifold>(solid: S) => S): Tried => {
      const pieces = (m: Manifold): Manifold[] => m.decompose().map(own);
      const tool = toolFor(engine, own, points, way, sizes, even, groove && { opens, sizes: groove, topMm: topOf(way), through }), floored = (m: Manifold): boolean => left(m, tool).floorMm2 > 0;
      const [inside, outside] = home.solid().split(tool.solid).map(own) as [Manifold, Manifold];
      const within = pieces(inside), beside = pieces(outside), plug = within.filter(floored), body = beside.filter(floored);
      // The tool can enter the part while its floor lies entirely beyond the opposite skin.
      if (!plug.length && within.some((s) => s.volume() > 0)) throw new MeshError('too-deep', 'A side that slides in has no room here because the part is too thin behind this line. Make it less deep, put it on the other side, or choose another connector.');
      if (!plug.length) throw new MeshError('misses-model', 'This loop does not go round any material.');
      const thin = new MeshError('cut-failed', 'The part is too thin behind this loop for a flat face: the cut would come out on the other side.');
      if (plug.length !== 1 || body.length > 1) throw thin;
      if (!body.length) throw new MeshError('cut-failed', 'Nothing is left of the part behind this loop. Draw it round a smaller piece.');
      // The floor and the wall divide; the collar and the lid do not. So where they cut something else off as well, or left crumbs, all
      // but the plug is put together again: what then hangs on the body is the rest, and what does not, the limb beyond the lid, comes
      // off with the plug.
      const apart = [...within.filter((s) => s !== plug[0]), ...beside], again = within.length === 1 && beside.length <= 2 ? apart : pieces(own(engine.Manifold.union(apart)));
      const rests = again.filter(floored), limb = again.filter((s) => !rests.includes(s));
      if (rests.length !== 1) throw thin;
      const rest = rests[0]!, joined = limb.length ? pieces(own(engine.Manifold.union([plug[0]!, ...limb]))).sort((a, b) => b.volume() - a.volume()) : plug;
      if (joined.some((s, i) => i > 0 && s.volume() > CRUMB_MM3)) throw new MeshError('cut-failed', 'Something else lies so near this loop that it would come off as well. Draw the loop further from it.');
      const taken = joined[0]!, joint = new MeshError('cut-failed', 'The piece inside this loop does not come free along it: it is joined to the part beside the loop as well. Draw the loop in the groove where the two meet.');
      // On both the floor is whole, and nothing of the lid is left but where it cut the skin at the loop.
      for (const s of [taken, rest]) {
        const l = left(s, tool, points);
        if (!(Math.abs(l.floorMm2 - tool.floorMm2) <= floorOff * tool.floorMm2)) throw thin;
        if (l.lidFarMm > sizes.nearMm) throw joint;
      }
      // The seam is the loop that was drawn.
      const piece = read(taken, originalId), { most: seamOffMm, farShare: seamFarShare } = seamOff(piece, points, shown, sizes.nearMm);
      if (groove ? !(seamFarShare <= groove.farShare) : !(seamOffMm <= sizes.nearMm)) throw new MeshError('cut-failed', `The cut cannot follow this loop: it would meet the skin ${seamOffMm.toFixed(1)} mm beside it. Draw the loop along the groove where the piece meets the part, or where the part is thicker.`);
      return { piece, taken, rest, tool, way, seamOffMm, seamFarShare, even };
    };
    // With the wall evened out; and where the piece does not come free like that, because the skin under the loop leans in further than
    // an evened wall, with the wall as steep as each point allows.
    const attempt = (way: Vec3): Tried | null => attemptAs(way, true) ?? attemptAs(way, false);
    let best = attempt(first);
    // The other side, when this one would not come off, or is the larger and nobody asked for it.
    if (!toward && (!best || volume(best.piece) > 0.5 * home.volume)) {
      const other = attempt(first.map((q) => -q) as Vec3);
      if (other && (!best || volume(other.piece) < volume(best.piece))) best = other;
    }
    // The steeper wall first: it reaches less far, so it opens less of the floor.
    const relaxed = !best && groove;
    if (!best && groove) best = attemptAs(first, false, RIM_FLOOR_OFF) ?? attemptAs(first, true, RIM_FLOOR_OFF);
    if (!best) throw why.first ?? new MeshError('cut-failed', 'This loop could not be cut.');

    if (sizes.beadMm && !sizes.tight) {
      const { taken, rest } = best, skin = new TriTree(model.positions, model.indices.filter((_, i) => shown(Math.floor(i / 3)))), [hairs, beside] = rest.split(beadBeside(engine, own, points, best.piece, best.way, sizes.beadMm, skin, groove?.clear ? points.map((q, i) => q === stepped[i]) : null)).map(own) as [Manifold, Manifold];
      // What the bead cuts loose of the rest goes with the piece as well: specks only, smaller than a printer lays down. Where more would come
      // loose (a flap of the rest that hangs on it along the line only), or more than a crumb would be left by itself, the cut stays as it was.
      const [stays, ...loose] = pieces(beside).sort((a, b) => b.volume() - a.volume()), [all, ...crumbs] = pieces(own(engine.Manifold.union([taken, hairs, ...loose]))).sort((a, b) => b.volume() - a.volume());
      if (stays && all && !loose.some((q) => q.volume() > SPECK_MM3) && !crumbs.some((q) => q.volume() > CRUMB_MM3)) best = { ...best, taken: all, rest: stays, piece: read(all, originalId) };
    }

    // The foot: what the rest has inside the hull of its points that is joined to the piece. Only when the piece is one piece with it
    // and the larger of the two, the foot comes free the way the piece does, and the rest stays whole; else the cut is as without it.
    let footMm3 = 0, pocket: Manifold | null = null;
    const cur: Tried = best;
    if (foot && foot.length >= 4) {
      try {
        const hull = own(engine.Manifold.hull(foot.map((q) => [...q] as Vec3))), inside = pieces(own(cur.rest.intersect(hull))).filter((q) => q.volume() > CRUMB_MM3);
        const mine = inside.filter((q) => pieces(own(engine.Manifold.union([cur.taken, q]))).filter((r) => r.volume() > CRUMB_MM3).length === 1), all = mine.reduce((v, q) => v + q.volume(), 0);
        if (mine.length && all < cur.taken.volume()) {
          // What the foot cuts loose of the rest beside it, slivers at its edge, goes with it.
          const loose = pieces(own(cur.rest.subtract(own(engine.Manifold.union(mine))))).sort((a, b) => b.volume() - a.volume()), slivers = loose.slice(1).filter((q) => q.volume() > CRUMB_MM3);
          if (slivers.reduce((v, q) => v + q.volume(), 0) > FOOT_SLIVERS * all) throw new MeshError('cut-failed', 'The foot would leave the rest in pieces.');
          const took = own(engine.Manifold.union([...mine, ...slivers])), whole = pieces(own(engine.Manifold.union([cur.taken, took]))).sort((a, b) => b.volume() - a.volume());
          const one = (list: Manifold[]): boolean => list.length > 0 && !list.some((q, i) => i > 0 && q.volume() > CRUMB_MM3);
          // Its pocket: the hull, wider all round by the foot's gap. (Each point moved every way; between those ways a little less far.)
          const gap = Math.max(sizes.footGapMm, 0) / FOOT_ROUND, widened = gap > 0 ? own(engine.Manifold.hull(foot.flatMap((q) => FOOT_WAYS.map((w): Vec3 => [q[0] + gap * w[0], q[1] + gap * w[1], q[2] + gap * w[2]])))) : null;
          // The pocket ends at the plane it is told to stop at (the flat floor of a part that is cut after this one has to stay whole).
          const stopAt = footStop && Math.hypot(...footStop.normal) > 0 ? unit(footStop.normal) : null, wide = widened && stopAt ? own(widened.trimByPlane(stopAt, dot(stopAt, footStop!.point))) : widened;
          const stays = wide ? pieces(own(own(cur.rest.subtract(took)).subtract(wide))).sort((a, b) => b.volume() - a.volume()) : loose.slice(0, 1);
          // Where the foot is joined to the plug through its floor, enough of the flat floor is left on both, beside the foot and its
          // pocket: it seats the piece and carries the peg.
          const floored = (m: Manifold): boolean => left(m, cur.tool).floorMm2 >= Math.max(FOOT_FLOOR * cur.tool.floorMm2, sizes.leastFloorMm2);
          // Moved a little the way the piece comes off, the foot goes into nothing of the rest.
          const free = one(whole) && one(stays) && floored(whole[0]!) && floored(stays[0]!) && FOOT_STEPS_MM.every((d) => own(own(took.translate(cur.way.map((w) => w * d) as Vec3)).intersect(stays[0]!)).volume() <= FOOT_CATCH * d * Math.cbrt(all) ** 2);
          if (free) {
            best = { ...cur, taken: whole[0]!, rest: own(cur.rest.subtract(took)), piece: read(whole[0]!, originalId) };
            footMm3 = all;
            pocket = wide;
          }
        }
      } catch (e) {
        if (isFatal(e)) throw e;
        /* no foot */
      }
    }
    const others = bodies.filter((b) => b !== home).map((b) => b.part);
    // First as the two fit exactly, which is checked like any cut; then the recess is made deeper and wider than the piece.
    const finish = (tried: Tried, share = 1): { gates: GateReport; recess: Local | null; room: boolean } => {
      let after = read(tried.rest, originalId), gates = checkCut(model, [tried.piece, concat([after, ...others])], null, false);
      // Along the edges of the model itself the rounding of its points can close a few triangles in on themselves: shells without thickness, loose from all else
      // (found 2027-01-01, a click on a thin top). They are taken away, and all is checked again.
      const films = !gates.passed && gates.flatShells > 0 && gates.failed.length === 1;
      if (films) {
        tried.piece = withoutFilms(tried.piece);
        after = withoutFilms(after);
        gates = checkCut(model, [tried.piece, concat([after, ...others])], null, false);
      }
      if (!gates.passed) return { gates, recess: null, room: false };
      const plug = tried.tool.room(share), room = tried !== cur && pocket ? (plug ? own(engine.Manifold.union([plug, pocket])) : pocket) : plug, kept = room ? pieces(own(tried.rest.subtract(room))).sort((a, b) => b.volume() - a.volume()) : [tried.rest];
      const made = kept.length && !kept.some((s, i) => i > 0 && s.volume() > SPECK_MM3) ? read(kept[0]!, originalId) : null, recess = made && films ? withoutFilms(made) : made;
      return { gates, recess: recess && (!room || checkMesh(engine, recess).ready) ? recess : null, room: !!room };
    };
    let done = finish(best);
    // Where the skin leans in nearly as the wall does, the edge of the recess is so thin that the whole gap would cut it loose: less gap there, not no cut.
    if (sizes.flatGapMm !== undefined) for (const share of LESS_GAP) if (done.gates.passed && !done.recess) done = finish(best, share);
    // With a foot that spoils the cut or its recess, the cut is made without it.
    if (footMm3 > 0 && !done.recess) {
      best = cur;
      footMm3 = 0;
      done = finish(best);
    }
    const { gates, recess, room } = done, piece = best.piece;
    if (!gates.passed) throw refusal(model, [piece, concat([read(best.rest, originalId), ...others])], gates, 'Draw the loop a little differently and try again.');
    if (!recess) throw new MeshError('cut-failed', 'The recess for the piece inside this loop could not be made deeper than the piece. Draw the loop a little differently and try again.');
    const rest = concat([recess, ...others]);
    const part = (m: Local, side: 1 | -1): CurveCutPart => ({ mesh: { ...m, source: m.source.map((s) => (s < 0 ? -1 : model.source[s]!)) }, volumeMm3: volume(m), side });
    const { tool, way } = best;
    return { parts: [part(piece, 1), part(rest, -1)], plane: { normal: way, point: tool.floorAt }, down: way.map((q) => -q) as Vec3, floorMm2: footMm3 > 0 ? left(best.taken, tool).floorMm2 : tool.floorMm2, floor: floorRing(tool), lidMm2: left(best.taken, tool, points).lidMm2, depthMm: tool.depthMm, wallMm2: tool.wallMm2, seamOffMm: best.seamOffMm, seamFarShare: best.seamFarShare, even: best.even, fallbacks: [...(best.even ? [] : ['The even wall would catch. A plain wall was used.']), ...(relaxed ? ['The groove needed more room at the floor.'] : [])], floorGapMm: room ? endGap(sizes) : 0, gates, footMm3 };
  });
}

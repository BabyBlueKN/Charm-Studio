/**
 * A part cut off along any closed loop on its skin, with a plug that has the outline of the cut (CX-56b; the idea of a plug that
 * follows the cut is from the split tools of other programs, none of their code or wording).
 *
 * The two parts share one smooth face across the loop. Where the loop lies near one plane, the face is that plane and its edge is where
 * the plane meets the skin. Otherwise it is the smoothest face through the loop as seen along the way the part comes off: over every
 * point inside the loop it has one height, so it cannot fold over itself, it is as even as a soap film between the heights of the loop,
 * and where that would bring it out of the part or under its skin by less than a margin, it is held inside.
 *
 * The plug stands on that face, on one of the two parts, and goes into a hole in the other: the outline of the cut moved inward and
 * its corners rounded (an outline that is nearly a circle gets a flat, so that it cannot turn), narrowing by the taper to a flat end.
 * The hole is wider than the plug by the gap, square to its wall, and deeper by the end gap; all round it the two parts touch on the
 * face, so the seam on the skin stays closed. Plug, hole and face have one height over every point, so the part goes on straight
 * along the way; that the skin of the two does not catch on the way is looked at on the triangles before the cut, and with the cut
 * parts themselves after it.
 *
 * `loopPlan` works out what depends on the loop alone, `plugPreview` the face and the plug as triangles for sizes that follow a
 * slider, without cutting, and `cutLoopPlug` cuts with exactly those. None of them throws for a loop that a person can draw: what
 * cannot be done comes back as a reason with the stretch of the loop that is in the way.
 */
import earcut from 'earcut';
import type { Manifold } from 'manifold-3d';
import { concat, prepare, read, type Local, type Own, type Plane } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { checkCut, refusal, type GateReport } from './gates';
import { thinnest } from './limbs';
import { outlines } from './outline';
import { neighboursOf } from './regions';
import { connect, distance, edges, volume } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import { supportOf, type WayUp } from './wayUp';

/** The plug as it is asked for; the sliders of the tool. */
export interface PlugShape {
  /** How far the plug stands out of the face where it is lowest, mm. */
  heightMm: number;
  /** Its wall leans in by this from the way it goes in, degrees; 0 is straight. */
  taperDeg: number;
  /** How much of the cut face the plug covers, as a share of its area, 0 to 1. */
  coverShare: number;
  /** Room between the wall of the plug and the wall of its hole, square to the wall, mm. */
  gapMm: number;
}

export interface LoopPlugSizes extends PlugShape {
  /** The floor of the hole lies this far beyond the end of the plug, mm. */
  endGapMm: number;
  /** Material that stays round the hole and behind it, mm. */
  wallMm: number;
  /** The corners of the plug are rounded with this radius at least, mm; and a plug is at least `leastMm` wide. */
  roundMm: number;
  leastMm: number;
  /** An outline whose radius changes by less than this round its middle could turn, mm: it gets a flat at `flatAt` of its radius. */
  turnMm: number;
  flatAt: number;
  /** A loop is flat when it lies no farther than this from its plane, mm, or this share of its width, whichever is more. */
  flatMm: number;
  flatShare: number;
  /** A loop with more points than this is followed in even steps. */
  mostPoints: number;
  /** About how many points the face has between the points of the loop. */
  nodes: number;
  /** A face that is not flat stays this far under the skin, mm, and may lie outside the part over this share of itself at most. */
  insideMm: number;
  leaveShare: number;
  /** A loop round less than this is round nothing, mm2. */
  leastMm2: number;
  /** The tool that cuts reaches this far beyond the face, mm. */
  slabMm: number;
  /** The seam may lie this far from the loop, mm. */
  nearMm: number;
  /** The way has to be clear for the height of the plug and this much more, mm, and never further than `clearMostMm`. */
  clearMm: number;
  clearMostMm: number;
  /** As much of the part as this share of the cut face may catch on the way. */
  clearShare: number;
  /** Rings in a line that crosses itself are taken out as long as all of them together are no longer than this, mm, or this share of the line, whichever is more. Missing in cuts kept from before 2026-12-28: none is, and no way is tried below. */
  tidyMm?: number;
  tidyShare?: number;
  /** Else ways leaning from the one straight off the face by these angles are tried, along which the line does not cross itself. */
  untangleDeg?: readonly number[];
  /** Where the way straight off the face is not clear, ways leaning from it by these angles are tried, to `ways` sides. */
  tiltsDeg: readonly number[];
  ways: number;
  /** A surface leaning over more than this, from upright, needs support: as for Way up. */
  overhangDeg: number;
}

export type LoopPlugCode =
  | 'few-points' // not a loop yet
  | 'crosses-itself' // seen along the way, the loop crosses itself
  | 'nothing-inside' // the loop goes round no material
  | 'leaves-part' // the face would come out of the part, or meet the skin a second time
  | 'still-joined' // what is inside the loop is joined to the rest somewhere else as well
  | 'thin-wall' // the wall round the hole would be too thin; `fits` is the largest plug that would do
  | 'no-clear-way' // the part cannot be put on along any straight way
  | 'not-closed' // the model has holes
  | 'cut-failed'; // the parts did not pass their checks

export interface LoopPlugWhy {
  code: LoopPlugCode;
  message: string;
  /** Which points of the loop are in the way: from the first to the last, going round (the last may be the smaller number). Null: all of it. */
  stretch: { from: number; to: number } | null;
  /** For a wall that is too thin: the largest plug that fits, or null when none does. */
  fits?: { coverShare: number; heightMm: number } | null;
}
export interface LoopPlugFailed { ok: false; why: LoopPlugWhy }

/** How one part prints with the plug on one side: what points down, and the support it needs, an estimate (`supportOf`). */
export interface PlugSide {
  /** Null: no plug fits on this side, and `why` says so. */
  part: WayUp | null;
  /** Of the body only what lies over and under the joint. */
  body: WayUp | null;
  costMm3: number;
  why: LoopPlugWhy | null;
}

export interface LoopPlan {
  ok: true;
  /** The way the part comes off, and the way the plug goes in. */
  way: Vec3;
  /** The loop lies near one plane, and the face is that plane. */
  flat: boolean;
  /** The plane the loop lies nearest to, its normal pointing to the part that comes off, and how far the loop lies from it at most. */
  plane: Plane;
  unevenMm: number;
  /** The seam the cut will have on the skin: the loop, or where the plane meets the skin. */
  seam: Vec3[];
  /** The cut face, seen along the way, mm2. */
  areaMm2: number;
  /** About how large the part is that comes off, mm3; and whether the skin says it is joined to the rest elsewhere as well. Both from the triangles, before any cut. */
  partMm3: number;
  joined: boolean;
  /** Small rings were taken out of the loop: `seam` is the loop without them. */
  tidied: boolean;
  /** For this file only. */
  readonly work: object;
}

export interface PlugPreview {
  ok: true;
  /** The cut face as it will be: with a plug, without the foot of the plug. It faces the part that comes off. */
  face: TriMesh;
  /** The wall and the end of the plug, and of its hole; null without a plug. */
  plug: TriMesh | null;
  hole: TriMesh | null;
  /** Which of the two has the plug: the part that comes off, or the body. Null without a plug. */
  on: 'part' | 'body' | null;
  way: Vec3;
  /** The plug: how far its end lies from the face at most, how wide it is, and what share of the face it covers. */
  plugMm: number;
  widthMm: number;
  coverShare: number;
  /** How each side would print; without a plug both are the same. `best` is the one that was taken unless the caller chose. */
  sides: { part: PlugSide; body: PlugSide; best: 'part' | 'body' };
  readonly work: object;
}

export interface LoopPlugPart {
  mesh: TriMesh & { source: Int32Array };
  volumeMm3: number;
  /** 1: the part that came off; -1: the body. */
  side: 1 | -1;
}
export interface LoopPlugCut {
  ok: true;
  /** The part that came off, then the body. */
  parts: [LoopPlugPart, LoopPlugPart];
  way: Vec3;
  on: 'part' | 'body' | null;
  flat: boolean;
  /** The face, and what points down when the part stands on it, or on the end of its plug. */
  plane: Plane;
  down: Vec3;
  /** How far the seam lies from the loop at most, mm. */
  seamOffMm: number;
  /**
   * How far the tool reached beyond the seam, mm: `OUT_MM` unless the seam turns back on itself as seen along the way. Null for a flat
   * cut, whose tool is a slice of the part itself and needs no edge.
   */
  rimMm: number | null;
  /**
   * How much of what the cut made is not the face but a step beside it, on both parts together, mm2, and how far from the seam it
   * reaches, mm. A step is left where the skin of the rest rises right beside the seam, as at a line drawn across a slope: the wall
   * that the cut has to make there stands `rimMm` beside the seam and is no higher than the tool (`slabMm`). 0 where the seam lies in
   * a groove, and on a flat cut.
   */
  stepMm2: number; stepMm: number;
  /** What the room round the plug took, mm3: the two parts together have this much less than the model. */
  roomMm3: number;
  /** Of the two as they fit exactly, before the plug. The parts handed back passed the same checks but for the volume, which is less by the room. */
  gates: GateReport;
  preview: PlugPreview;
}

type P2 = [number, number];
interface Skin { model: Local; tree: TriTree; near: Int32Array }
/** Points between the points of the outlines: a grid, each point moved a little so that no three lie in one line. */
interface Lattice { g: number; a0: number; b0: number; nx: number; ny: number; a: Float64Array; b: Float64Array }
/** Triangles between outlines: the points of the outlines first, in order, then points of the lattice (`node`: which, or -1). */
interface Mesh2 { a: number[]; b: number[]; node: number[]; tris: number[] }

/** The tool is this much wider than the loop all round, so that the skin between two points of the loop lies inside it, mm. */
const OUT_MM = 0.1;
/** A plug reaches this far into the part it stands on, so that the two are one, mm. */
const INTO_MM = 0.05;
/** Points nearer than this are one, mm; seen along the way, points of the loop nearer than `SAME_2D_MM`. */
const SAME_MM = 1e-6, SAME_2D_MM = 0.02;
/** Skin within this of the seam belongs to it when the two sides are told apart, mm. */
const BAND_MM = 0.08;
/** The points of the face keep this far from the outlines, in steps of the lattice; each is moved by up to `JITTER` of a step. */
const KEEP = 0.6, JITTER = 0.15;
/** Steps of the lattice, mm. */
const STEP_MM: [number, number] = [0.25, 1];
/** What is left over smaller than this is no part, mm3; a speck the hole cuts loose that is smaller than a printer lays down. */
const CRUMB_MM3 = 1e-3, SPECK_MM3 = 0.05;
/** How the outline of a plug is followed, mm, and in how many points at most. */
const OUTLINE_MM = 0.5, OUTLINE_MOST = 240;
/** Samples of the skin for the way: this many at most from each part. */
const WAY_SAMPLES = 4000;
const FACE = 0, LID = 1, SIDE = 2;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (a: Vec3, f: number, b: Vec3): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Stop extends Error {
  constructor(readonly why: LoopPlugWhy) { super(why.message); }
}
const stop = (code: LoopPlugCode, message: string, stretch: LoopPlugWhy['stretch'] = null): Stop => new Stop({ code, message, stretch });
/** What went wrong as a reason; what is no fault of the shape is thrown on. */
function failed(e: unknown): LoopPlugFailed {
  if (e instanceof Stop) return { ok: false, why: e.why };
  if (e instanceof MeshError && !isFatal(e)) return { ok: false, why: { code: e.code === 'not-closed' ? 'not-closed' : 'cut-failed', message: e.message, stretch: null } };
  throw e;
}

/** The smallest stretch of a loop of `n` points that has all of `hit`. */
function stretchOf(hit: readonly number[], n: number): { from: number; to: number } | null {
  const at = [...new Set(hit.filter((i) => i >= 0 && i < n))].sort((a, b) => a - b);
  if (!at.length) return null;
  let gap = at[0]! + n - at[at.length - 1]!, from = at[0]!, to = at[at.length - 1]!;
  for (let i = 1; i < at.length; i++) if (at[i]! - at[i - 1]! > gap) [gap, from, to] = [at[i]! - at[i - 1]!, at[i]!, at[i - 1]!];
  return { from, to };
}

// ---- flat outlines ----

/** How far outside the seam the edge of the tool is tried, mm: the first that lies outside it all round is taken. */
const RIMS_MM = [OUT_MM, OUT_MM / 3, OUT_MM / 10, OUT_MM / 30, OUT_MM / 100];
/**
 * The edge of the tool round a seam, seen along the way. Where the seam runs steeply along the way and turns back, as at an armpit,
 * only a very small one lies outside all round. Null: none does.
 */
function rimOf(P: readonly P2[]): { rim: P2[]; byMm: number } | null {
  const nP = P.length, turn = (a: P2, b: P2, e: P2): number => (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]);
  const edgeOf = (by: number): P2[] => P.map((q, i): P2 => {
    // Midway between the ways out of the two sides that meet there: at a sharp corner too that is outside both.
    const a = P[(i + nP - 1) % nP]!, b = P[(i + 1) % nP]!, m = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, n = Math.hypot(b[0] - q[0], b[1] - q[1]) || 1, x = (q[1] - a[1]) / m + (b[1] - q[1]) / n, y = (a[0] - q[0]) / m + (q[0] - b[0]) / n, l = Math.hypot(x, y) || 1;
    return [q[0] + (by * x) / l, q[1] + (by * y) / l];
  });
  const sound = (rim: P2[]): boolean => !crossing(rim) && rim.every((q, i) => { const j = (i + 1) % nP; return turn(P[i]!, q, P[j]!) > 0 && turn(q, rim[j]!, P[j]!) > 0; });
  for (const byMm of RIMS_MM) { const rim = edgeOf(byMm); if (sound(rim)) return { rim, byMm }; }
  return null;
}

/** Signed: more than 0 for an outline that goes round anticlockwise. */
function areaOf(p: readonly P2[]): number {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i++) { const q = p[i]!, r = p[(i + 1) % n]!; s += q[0] * r[1] - r[0] * q[1]; }
  return s / 2;
}
function insideOf(p: readonly P2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[i]!, r = p[(i + 1) % n]!;
    if (q[1] > y !== r[1] > y && x < q[0] + ((y - q[1]) / (r[1] - q[1])) * (r[0] - q[0])) inside = !inside;
  }
  return inside;
}
/** How far a point lies from an outline, after which of its points the nearest place lies, and how far on from it, 0 to 1. */
function nearOutline(p: readonly P2[], x: number, y: number): { far: number; at: number; f: number } {
  let far = Infinity, at = 0, f = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[i]!, r = p[(i + 1) % n]!, dx = r[0] - q[0], dy = r[1] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (y - q[1]) * dy) / (dx * dx + dy * dy || 1))), l = Math.hypot(x - q[0] - t * dx, y - q[1] - t * dy);
    if (l < far) [far, at, f] = [l, i, t];
  }
  return { far, at, f };
}
/** Two sides of an outline that cross or touch, though they are not neighbours; null for an outline that is simple. */
function crossing(p: readonly P2[]): [number, number] | null {
  const n = p.length, turn = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const apart = (a: P2, b: P2, c: P2): number => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(c[0] - a[0] - t * dx, c[1] - a[1] - t * dy); };
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = p[i]!, b = p[i + 1]!, c = p[j]!, e = p[(j + 1) % n]!;
    if (Math.max(a[0], b[0]) < Math.min(c[0], e[0]) - 1e-4 || Math.max(c[0], e[0]) < Math.min(a[0], b[0]) - 1e-4 || Math.max(a[1], b[1]) < Math.min(c[1], e[1]) - 1e-4 || Math.max(c[1], e[1]) < Math.min(a[1], b[1]) - 1e-4) continue;
    if ((turn(a, b, c) > 0 !== turn(a, b, e) > 0 && turn(c, e, a) > 0 !== turn(c, e, b) > 0) || Math.min(apart(a, b, c), apart(a, b, e), apart(c, e, a), apart(c, e, b)) < 1e-4) return [i, j];
  }
  return null;
}
/**
 * Takes the small rings out of an outline: where dots lie almost on each other, or the line runs back a little, it goes round a hair's breadth
 * twice, and that is no fault of the loop. `c`: how high each point lies, `origin`: which point of the loop it was. A ring is only taken out
 * where it is short, with those before it, and its two strands lie close together in height too. What still crosses is handed back, null when nothing does.
 */
function untangle(P: P2[], c: number[], origin: number[], sizes: Pick<LoopPlugSizes, 'tidyMm' | 'tidyShare'>): [number, number] | null {
  const step = (i: number): number => { const a = P[i % P.length]!, b = P[(i + 1) % P.length]!; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  const { tidyMm = 0, tidyShare = 0 } = sizes;
  for (let all = 0, out = 0;;) {
    const hit = crossing(P);
    if (!hit) return null;
    if (!tidyMm) return hit;
    const n = P.length, [i, j] = hit, whole = P.reduce((s, _, k) => s + step(k), 0), a = P[i]!, b = P[i + 1]!, q = P[j]!, e = P[(j + 1) % n]!;
    all ||= whole;
    const det = (b[0] - a[0]) * (e[1] - q[1]) - (b[1] - a[1]) * (e[0] - q[0]), held = (t: number): number => Math.max(0, Math.min(1, t));
    // How far along each of the two sides they meet; sides that only touch meet at their middles.
    const s = det ? held(((q[0] - a[0]) * (e[1] - q[1]) - (q[1] - a[1]) * (e[0] - q[0])) / det) : 0.5, t = det ? held(((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / det) : 0.5;
    const one = c[i]! + s * (c[i + 1]! - c[i]!), two = c[j]! + t * (c[(j + 1) % n]! - c[j]!);
    let ring = (1 - s) * step(i) + t * step(j);
    for (let k = i + 1; k < j; k++) ring += step(k);
    const inner = ring <= whole - ring, short = Math.min(ring, whole - ring);
    if (out + short > Math.max(tidyMm, tidyShare * all) || Math.abs(one - two) > tidyMm) return hit;
    out += short;
    const at: P2 = [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])], high = (one + two) / 2, from = origin[inner ? i : j]!;
    // The ring lies between the two sides, or it is everything but that.
    const put = <T,>(list: T[], here: T): void => { if (inner) list.splice(i + 1, j - i, here); else { list.splice(j + 1); list.splice(0, i + 1, here); } };
    put(P, at); put(c, high); put(origin, from);
    // The new point must not lie on the one before or after it.
    for (let k = P.length - 1; k >= 0 && P.length > 3; k--) if (step(k) < SAME_2D_MM) { const gone = (k + 1) % P.length; P.splice(gone, 1); c.splice(gone, 1); origin.splice(gone, 1); }
    if (P.length <= 3) return crossing(P);
  }
}
/** An outline in `count` even steps. */
function evenly(p: readonly P2[], count: number): P2[] {
  const n = p.length, at = [0];
  for (let i = 0; i < n; i++) at.push(at[i]! + Math.hypot(p[(i + 1) % n]![0] - p[i]![0], p[(i + 1) % n]![1] - p[i]![1]));
  const out: P2[] = [];
  for (let k = 0, i = 0; k < count; k++) {
    const s = (k * at[n]!) / count;
    while (at[i + 1]! < s) i++;
    const f = (s - at[i]!) / (at[i + 1]! - at[i]! || 1), q = p[i]!, r = p[(i + 1) % n]!;
    out.push([q[0] + f * (r[0] - q[0]), q[1] + f * (r[1] - q[1])]);
  }
  return out;
}

// ---- the lattice, and outlines read from it ----

/** A whole number for a point of the lattice, the same everywhere: -0.5 to 0.5. */
function scatter(i: number, j: number, k: number): number {
  let h = Math.imul(i + 7919, 73856093) ^ Math.imul(j + 104729, 19349663) ^ Math.imul(k + 1, 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x45d9f3b);
  h ^= h >>> 13;
  return ((h >>> 0) % 100003) / 100003 - 0.5;
}
function latticeFor(p: readonly P2[], g: number): Lattice {
  let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
  for (const [x, y] of p) { a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
  a0 -= 2.37 * g; b0 -= 2.41 * g;
  const nx = Math.ceil((a1 - a0) / g + 2.5) + 1, ny = Math.ceil((b1 - b0) / g + 2.5) + 1, a = new Float64Array(nx * ny), b = new Float64Array(nx * ny);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    a[iy * nx + ix] = a0 + g * (ix + 2 * JITTER * scatter(ix, iy, 0));
    b[iy * nx + ix] = b0 + g * (iy + 2 * JITTER * scatter(ix, iy, 1));
  }
  return { g, a0, b0, nx, ny, a, b };
}
/** For each point of the lattice how far it lies from an outline: more than 0 inside it. */
function fieldOf(lat: Lattice, p: readonly P2[]): Float64Array {
  const n = p.length, out = new Float64Array(lat.a.length), px = Float64Array.from(p, (q) => q[0]), py = Float64Array.from(p, (q) => q[1]);
  for (let k = 0; k < out.length; k++) {
    const x = lat.a[k]!, y = lat.b[k]!;
    let least = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const qx = px[j]!, qy = py[j]!, dx = px[i]! - qx, dy = py[i]! - qy, t = Math.max(0, Math.min(1, ((x - qx) * dx + (y - qy) * dy) / (dx * dx + dy * dy || 1))), ex = x - qx - t * dx, ey = y - qy - t * dy, l = ex * ex + ey * ey;
      if (l < least) least = l;
      if (qy > y !== py[i]! > y && x < qx + ((y - qy) / (py[i]! - qy)) * dx) inside = !inside;
    }
    out[k] = inside ? Math.sqrt(least) : -Math.sqrt(least);
  }
  return out;
}
/** The outlines of where `f` is 0 or more, each anticlockwise round such a place; the edges of holes in them are left out. */
function contours(lat: Lattice, f: Float64Array): P2[][] {
  const { nx, ny, a, b } = lat, next = new Map<number, number>(), at = new Map<number, P2>();
  const cut = (i: number, j: number, key: number): number => {
    if (!at.has(key)) { const t = f[i]! / (f[i]! - f[j]!); at.set(key, [a[i]! + t * (a[j]! - a[i]!), b[i]! + t * (b[j]! - b[i]!)]); }
    return key;
  };
  for (let iy = 0; iy < ny - 1; iy++) for (let ix = 0; ix < nx - 1; ix++) {
    const n0 = iy * nx + ix, ns = [n0, n0 + 1, n0 + nx + 1, n0 + nx], keys = [2 * n0, 2 * (n0 + 1) + 1, 2 * (n0 + nx), 2 * n0 + 1], ins = ns.map((v) => f[v]! >= 0);
    if (ins.every((q) => q === ins[0])) continue;
    // Going round the cell anticlockwise: a line leaves where the cell's edge goes from inside to outside, and comes in where it goes back.
    const outs: [number, number][] = [], inAt = [-1, -1, -1, -1];
    for (let k = 0; k < 4; k++) {
      if (ins[k] === ins[(k + 1) % 4]) continue;
      const key = cut(ns[k]!, ns[(k + 1) % 4]!, keys[k]!);
      if (ins[k]) outs.push([k, key]);
      else inAt[k] = key;
    }
    if (outs.length === 1) next.set(outs[0]![1], inAt.find((q) => q >= 0)!);
    else {
      // Two corners inside, opposite each other: one place when the middle is inside, two when it is not.
      const joined = f[ns[0]!]! + f[ns[1]!]! + f[ns[2]!]! + f[ns[3]!]! >= 0;
      for (const [k, key] of outs) next.set(key, inAt[(k + (joined ? 1 : 3)) % 4]!);
    }
  }
  const loops: P2[][] = [];
  for (const from of [...next.keys()]) {
    if (!next.has(from)) continue;
    const loop: P2[] = [];
    for (let v: number | undefined = from; v !== undefined && next.has(v);) { loop.push(at.get(v)!); const to: number = next.get(v)!; next.delete(v); v = to; }
    if (loop.length >= 3 && areaOf(loop) > 0) loops.push(loop);
  }
  return loops.sort((p, q) => areaOf(q) - areaOf(p));
}

// ---- triangles between outlines ----

/**
 * Triangles that fill what lies inside `outer` and outside every one of `holes`, with all their points as corners and, with a lattice,
 * those of its points for which `ok` says so: whole cells of the lattice, and between those and the outlines whatever fits. Every
 * triangle goes round anticlockwise. Null when they do not fill it exactly.
 */
function meshBetween(outer: readonly P2[], holes: readonly (readonly P2[])[], lat: Lattice | null, ok: Uint8Array | null): Mesh2 | null {
  const m: Mesh2 = { a: [], b: [], node: [], tris: [] }, ids = (list: readonly P2[]): number[] => list.map(([x, y]) => { m.a.push(x); m.b.push(y); m.node.push(-1); return m.a.length - 1; });
  const outerIds = ids(outer), holeIds = holes.map(ids), areaAt = (i: number, j: number, k: number): number => ((m.a[j]! - m.a[i]!) * (m.b[k]! - m.b[i]!) - (m.a[k]! - m.a[i]!) * (m.b[j]! - m.b[i]!)) / 2;
  let filled = 0, sound = true;
  const add = (i: number, j: number, k: number): void => {
    const s = areaAt(i, j, k);
    if (!(Math.abs(s) > 1e-12)) { sound = false; return; }
    filled += Math.abs(s);
    if (s > 0) m.tris.push(i, j, k);
    else m.tris.push(i, k, j);
  };
  const between = (round: readonly number[], inner: readonly (readonly number[])[]): void => {
    const all = [round, ...inner], flat: number[] = [], starts: number[] = [], list = all.flat();
    for (const [i, loop] of all.entries()) { if (i) starts.push(flat.length / 2); for (const v of loop) flat.push(m.a[v]!, m.b[v]!); }
    const found = earcut(flat, starts);
    for (let t = 0; t < found.length; t += 3) add(list[found[t]!]!, list[found[t + 1]!]!, list[found[t + 2]!]!);
  };
  const holesArea = holes.reduce((s, h) => s + Math.abs(areaOf(h)), 0), whole = Math.abs(areaOf(outer)) - holesArea;
  if (!lat || !ok) between(outerIds, holeIds);
  else {
    const { nx, ny } = lat, cx = nx - 1, cy = ny - 1, cell = new Uint8Array(cx * cy), has = (ix: number, iy: number): boolean => ix >= 0 && iy >= 0 && ix < cx && iy < cy && cell[iy * cx + ix] === 1;
    for (let iy = 0; iy < cy; iy++) for (let ix = 0; ix < cx; ix++) { const n0 = iy * nx + ix; if (ok[n0] && ok[n0 + 1] && ok[n0 + nx] && ok[n0 + nx + 1]) cell[iy * cx + ix] = 1; }
    // Two cells that only meet at a corner would give an edge that goes through one point twice: one of them goes.
    for (let again = true; again;) {
      again = false;
      for (let iy = 1; iy < cy; iy++) for (let ix = 1; ix < cx; ix++) {
        const c00 = has(ix - 1, iy - 1), c10 = has(ix, iy - 1), c01 = has(ix - 1, iy), c11 = has(ix, iy);
        if (c00 && c11 && !c10 && !c01) { cell[iy * cx + ix] = 0; again = true; }
        else if (c10 && c01 && !c00 && !c11) { cell[(iy - 1) * cx + ix] = 0; again = true; }
      }
    }
    const idOf = new Map<number, number>(), vOf = (node: number): number => {
      let v = idOf.get(node);
      if (v === undefined) { m.a.push(lat.a[node]!); m.b.push(lat.b[node]!); m.node.push(node); idOf.set(node, (v = m.a.length - 1)); }
      return v;
    };
    const next = new Map<number, number>();
    for (let iy = 0; iy < cy; iy++) for (let ix = 0; ix < cx; ix++) {
      if (!cell[iy * cx + ix]) continue;
      const n00 = iy * nx + ix, n10 = n00 + 1, n01 = n00 + nx, n11 = n01 + 1;
      // Divided one way and the other by turns: all one way, a face between heights would lean to that way.
      if ((ix + iy) % 2) { add(vOf(n00), vOf(n10), vOf(n11)); add(vOf(n00), vOf(n11), vOf(n01)); }
      else { add(vOf(n00), vOf(n10), vOf(n01)); add(vOf(n10), vOf(n11), vOf(n01)); }
      // The edge of the cells, with them on its left.
      if (!has(ix, iy - 1)) next.set(n00, n10);
      if (!has(ix + 1, iy)) next.set(n10, n11);
      if (!has(ix, iy + 1)) next.set(n11, n01);
      if (!has(ix - 1, iy)) next.set(n01, n00);
    }
    interface Room { round: number[]; inner: number[][]; outline: P2[]; size: number }
    const rooms: Room[] = [{ round: outerIds, inner: [], outline: [...outer], size: Infinity }], islands: number[][] = [];
    for (const from of [...next.keys()]) {
      if (!next.has(from)) continue;
      const loop: number[] = [];
      for (let v = from; next.has(v);) { loop.push(v); const to = next.get(v)!; next.delete(v); v = to; }
      const outline = loop.map((v): P2 => [lat.a[v]!, lat.b[v]!]), size = areaOf(outline), verts = loop.map(vOf);
      if (size > 0) islands.push(verts);
      else rooms.push({ round: verts.reverse(), inner: [], outline, size: -size });
    }
    // Each edge of the cells, and each hole, lies in the smallest room around it.
    const roomOf = (v: number): Room => rooms.slice(1).filter((r) => insideOf(r.outline, m.a[v]!, m.b[v]!)).sort((p, q) => p.size - q.size)[0] ?? rooms[0]!;
    for (const island of islands) roomOf(island[0]!).inner.push(island);
    for (const hole of holeIds) roomOf(hole[0]!).inner.push(hole);
    for (const r of rooms) between(r.round, r.inner);
  }
  return sound && Math.abs(filled - whole) <= 1e-7 * Math.max(1, Math.abs(whole)) ? m : null;
}

/**
 * Heights for the points of a mesh that are not `fixed`, as even as a soap film between those that are: each the mean of its
 * neighbours, weighed so that a plane stays a plane. With `lo` and `hi` each stays between its two.
 */
function relax(m: Mesh2, h: Float64Array, fixed: Uint8Array, lo: Float64Array | null = null, hi: Float64Array | null = null): void {
  const n = m.a.length, weights: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  for (let t = 0; t < m.tris.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = m.tris[t + k]!, j = m.tris[t + ((k + 1) % 3)]!, l = m.tris[t + ((k + 2) % 3)]!;
    if (fixed[i]) continue;
    const ux = m.a[j]! - m.a[i]!, uy = m.b[j]! - m.b[i]!, vx = m.a[l]! - m.a[i]!, vy = m.b[l]! - m.b[i]!, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    // The tangent of half the angle at this corner.
    const half = Math.abs(ux * vy - uy * vx) / (lu * lv + ux * vx + uy * vy || 1e-12), w = weights[i]!;
    w.set(j, (w.get(j) ?? 0) + half / lu);
    w.set(l, (w.get(l) ?? 0) + half / lv);
  }
  const free: number[] = [], start: number[] = [0], to: number[] = [], by: number[] = [];
  for (let i = 0; i < n; i++) {
    if (fixed[i] || !weights[i]!.size) continue;
    let sum = 0;
    for (const w of weights[i]!.values()) sum += w;
    for (const [j, w] of weights[i]!) { to.push(j); by.push(w / sum); }
    free.push(i);
    start.push(to.length);
  }
  // Each step takes the mean itself and no more: that always settles, whatever the triangles are; a longer step does not.
  for (let round = 0; round < 6000; round++) {
    let most = 0;
    for (let k = 0; k < free.length; k++) {
      const i = free[k]!;
      let mean = 0;
      for (let e = start[k]!; e < start[k + 1]!; e++) mean += by[e]! * h[to[e]!]!;
      let now = mean;
      if (lo && now < lo[i]!) now = lo[i]!;
      if (hi && now > hi[i]!) now = hi[i]!;
      most = Math.max(most, Math.abs(now - h[i]!));
      h[i] = now;
    }
    if (most < 1e-6) break;
  }
}

// ---- what depends on the loop alone ----

interface Work {
  skin: Skin;
  sizes: LoopPlugSizes;
  /** How many points the loop was given with. */
  count: number;
  /** A point on the face, two ways across the way, and the way. */
  o: Vec3; u: Vec3; v: Vec3; d: Vec3;
  /** The seam seen along the way, anticlockwise; how high each of its points lies; which point of the loop each is nearest to. */
  P: P2[]; c: number[]; origin: number[];
  /** The seam is where a plane meets the skin, and the face is that plane: its height is `plane[0]` * a + `plane[1]` * b. */
  plane: [number, number] | null;
  /** The edge of the tool for a face that is no plane, outside the seam all round, and how far outside, mm. */
  rim: P2[] | null; rimMm: number;
  lat: Lattice;
  /** For each point of the lattice how far inside the seam it lies; its height on the face (NaN outside); and between which heights the part is solid there (NaN: not at all). */
  dP: Float64Array; h: Float64Array; lo: Float64Array; hi: Float64Array;
  /** The whole face without a plug, when it is not a plane, with the height of each of its points. */
  disc: Mesh2 | null; discH: Float64Array | null; bins: Map<number, number[]> | null;
  areaMm2: number;
  /** The skin of the part that comes off, and of the body what lies over and under the joint with a point at the lowest place of the model. */
  part: TriMesh | null; body: TriMesh | null; bodyDown: Vec3;
  tidied: boolean; joined: boolean; partMm3: number;
  /** Where the part would catch on the body as it goes on: after how many mm, how much of it, and near which point of the seam. */
  catches: { afterMm: number; mm2: number; at: number }[];
}

const skins = new WeakMap<TriMesh, Skin>();
/** What is the same for every loop on one part. It is kept with the mesh, so the first loop on a part takes longer than the next. */
function skinOf(mesh: TriMesh): Skin {
  let s = skins.get(mesh);
  if (!s) {
    const model = connect(mesh);
    skins.set(mesh, (s = { model, tree: new TriTree(model.positions, model.indices), near: neighboursOf(model.indices, model.positions.length / 3) }));
  }
  return s;
}
/** Builds that ahead of the first loop, while nobody waits for it. */
export const readyForLoops = (mesh: TriMesh): void => void skinOf(mesh);

/** The plane across what a loop goes round (as `planeOf` of a seam), and how much it goes round. */
function planeAcross(points: readonly Vec3[]): { normal: Vec3; point: Vec3; unevenMm: number; widthMm: number; roundMm2: number } {
  const c: Vec3 = [0, 0, 0], s = [0, 0, 0, 0, 0, 0];
  for (const q of points) for (let k = 0; k < 3; k++) c[k]! += q[k]! / points.length;
  let area: Vec3 = [0, 0, 0], widthMm = 0;
  points.forEach((q, i) => {
    const e = sub(q, c);
    s[0]! += e[0] * e[0]; s[1]! += e[0] * e[1]; s[2]! += e[0] * e[2]; s[3]! += e[1] * e[1]; s[4]! += e[1] * e[2]; s[5]! += e[2] * e[2];
    area = along(area, 0.5, cross(e, sub(points[(i + 1) % points.length]!, c)));
    widthMm = Math.max(widthMm, 2 * Math.hypot(...e));
  });
  const near = thinnest(s), round = unit(area), roundMm2 = Math.hypot(...area);
  // A loop drawn like an arch over a thin thing lies nearest to the plane of that thing: it goes round it, across it.
  const normal = roundMm2 < 0.01 * widthMm ** 2 || Math.abs(dot(round, near)) >= Math.SQRT1_2 ? (dot(round, near) < 0 ? (near.map((q) => -q) as Vec3) : near) : round;
  return { normal, point: c, unevenMm: Math.max(...points.map((q) => Math.abs(dot(sub(q, c), normal)))), widthMm, roundMm2 };
}

/** Two ways across `d`, in no line with the axes: a model drawn along them then has no three points of an outline in one line. */
function across(d: Vec3): [Vec3, Vec3] {
  const e: Vec3 = Math.abs(dot(d, unit([0.3711, 0.6017, 0.7068]))) < 0.9 ? unit([0.3711, 0.6017, 0.7068]) : unit([0.8018, -0.2673, 0.5345]), u = unit(cross(d, e));
  return [u, cross(d, u)];
}

/** How high the face lies over a point, NaN outside the seam. */
function heightAt(w: Work, a: number, b: number): number {
  if (w.plane) return w.plane[0] * a + w.plane[1] * b;
  const m = w.disc!, h = w.discH!, { lat } = w, ix = Math.floor((a - lat.a0) / lat.g), iy = Math.floor((b - lat.b0) / lat.g);
  let best = NaN, least = -Infinity;
  for (let dy = 0; dy <= 1 && !(least >= -1e-9); dy++) for (const jy of dy ? [iy - 1, iy + 1] : [iy]) for (const jx of dy ? [ix - 1, ix, ix + 1] : [ix, ix - 1, ix + 1]) {
    for (const t of w.bins!.get(jy * lat.nx + jx) ?? []) {
      const i = m.tris[t]!, j = m.tris[t + 1]!, k = m.tris[t + 2]!, ux = m.a[j]! - m.a[i]!, uy = m.b[j]! - m.b[i]!, vx = m.a[k]! - m.a[i]!, vy = m.b[k]! - m.b[i]!, det = ux * vy - uy * vx;
      const g = ((a - m.a[i]!) * vy - (b - m.b[i]!) * vx) / det, f = (ux * (b - m.b[i]!) - uy * (a - m.a[i]!)) / det, low = Math.min(g, f, 1 - g - f);
      if (low <= least) continue;
      // Just outside the nearest triangle: its height at the nearest place of it.
      const G = Math.max(0, g), F = Math.max(0, f), S = Math.max(1, G + F);
      [least, best] = [low, h[i]! + (G / S) * (h[j]! - h[i]!) + (F / S) * (h[k]! - h[i]!)];
      if (least >= -1e-9) break;
    }
  }
  return least > -0.5 ? best : NaN;
}

/** Between which heights the part is solid over a point, around height `h`, or within `within` of it: [NaN, NaN] when it is not solid there. */
function solidAt(w: Work, a: number, b: number, h: number, low: number, within = 1e-3): [number, number] {
  const { o, u, v, d, skin } = w, from: Vec3 = [o[0] + a * u[0] + b * v[0] + low * d[0], o[1] + a * u[1] + b * v[1] + low * d[1], o[2] + a * u[2] + b * v[2] + low * d[2]], hits: [number, number][] = [];
  skin.tree.ray(from, d, (_, s, side) => { hits.push([s + low, side]); });
  hits.sort((p, q) => p[0] - q[0]);
  let deep = 0, start = 0, best: [number, number] = [NaN, NaN], least = within;
  for (const [s, side] of hits) {
    if (side < 0) { if (deep++ === 0) start = s; continue; }
    if (--deep !== 0) continue;
    const off = Math.max(start - h, h - s, 0);
    if (off <= least) [least, best] = [off, [start, s]];
  }
  return best;
}

/** Everything about one loop and one way. Throws `Stop`. */
function workFor(skin: Skin, sizes: LoopPlugSizes, count: number, seam: readonly Vec3[], seamOrigin: readonly number[], d: Vec3, face: Vec3 | null, bodyDown: Vec3): Work {
  const { model, tree, near } = skin, { positions: p, indices: x } = model, o: Vec3 = [0, 0, 0];
  for (const q of seam) for (let k = 0; k < 3; k++) o[k]! += q[k]! / seam.length;
  const [u, v] = across(d);
  // The seam seen along the way: points that fall together there count once, and so do three in one line.
  let P: P2[] = [], c: number[] = [], origin: number[] = [];
  seam.forEach((q, i) => {
    const e = sub(q, o), at: P2 = [dot(e, u), dot(e, v)], last = P[P.length - 1];
    if (last && Math.hypot(at[0] - last[0], at[1] - last[1]) < SAME_2D_MM) return;
    P.push(at); c.push(dot(e, d)); origin.push(seamOrigin[i]!);
  });
  while (P.length > 3 && Math.hypot(P[0]![0] - P[P.length - 1]![0], P[0]![1] - P[P.length - 1]![1]) < SAME_2D_MM) { P.pop(); c.pop(); origin.pop(); }
  for (let i = 0; P.length > 3 && i < P.length;) {
    const a = P[(i + P.length - 1) % P.length]!, b = P[i]!, e = P[(i + 1) % P.length]!, l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1;
    if (Math.abs((b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0])) / l < 1e-7 && (b[0] - a[0]) * (e[0] - b[0]) + (b[1] - a[1]) * (e[1] - b[1]) > 0) { P.splice(i, 1); c.splice(i, 1); origin.splice(i, 1); }
    else i++;
  }
  if (P.length < 3) throw stop('nothing-inside', 'Seen the way the part comes off, this loop goes round nothing.');
  const all = P.length, crossed = untangle(P, c, origin, sizes);
  if (crossed) throw stop('crosses-itself', 'This loop crosses itself. Draw it once round the part, without loops in it.', stretchOf([crossed[0], crossed[0] + 1, crossed[1], (crossed[1] + 1) % P.length].map((i) => origin[i]!), count));
  if (areaOf(P) < 0) { P = P.reverse(); c = c.reverse(); origin = origin.reverse(); }
  const areaMm2 = areaOf(P), tidied = P.length < all;
  if (!(areaMm2 >= sizes.leastMm2)) throw stop('nothing-inside', 'This loop goes round too little to cut off.');

  const g = Math.max(STEP_MM[0], Math.min(STEP_MM[1], sizes.leastMm / 3, Math.sqrt(areaMm2 / Math.max(50, sizes.nodes)))), lat = latticeFor(P, g), dP = fieldOf(lat, P), nodes = dP.length;
  const w: Work = { skin, sizes, count, o, u, v, d, P, c, origin, plane: null, rim: null, rimMm: 0, lat, dP, h: new Float64Array(nodes).fill(NaN), lo: new Float64Array(nodes).fill(NaN), hi: new Float64Array(nodes).fill(NaN), disc: null, discH: null, bins: null, areaMm2, part: null, body: null, bodyDown, tidied, joined: false, partMm3: 0, catches: [] };
  const inner = Uint8Array.from(dP, (q) => Number(q >= KEEP * g));
  let low = Infinity;
  for (let i = 0; i < p.length; i += 3) low = Math.min(low, (p[i]! - o[0]) * d[0] + (p[i + 1]! - o[1]) * d[1] + (p[i + 2]! - o[2]) * d[2]);
  low -= 1;
  const solid = (k: number): void => { [w.lo[k], w.hi[k]] = solidAt(w, lat.a[k]!, lat.b[k]!, w.h[k]!, low); };
  if (face) {
    // The plane as heights over the way: it leans by what the way leans from it.
    const along2 = dot(face, d);
    w.plane = [-dot(face, u) / along2, -dot(face, v) / along2];
    w.c = c = P.map(([a, b]) => w.plane![0] * a + w.plane![1] * b);
    for (let k = 0; k < nodes; k++) if (inner[k]) { w.h[k] = w.plane[0] * lat.a[k]! + w.plane[1] * lat.b[k]!; solid(k); }
  } else {
    // The tool needs an edge outside the seam: known before anything is cut.
    const edge = rimOf(P);
    if (!edge) throw stop('cut-failed', 'The cut along this loop could not be built: the loop turns back on itself too sharply. Draw the loop a little differently.');
    [w.rim, w.rimMm] = [edge.rim, edge.byMm];
    const disc = meshBetween(P, [], lat, inner);
    if (!disc) throw stop('cut-failed', 'The face through this loop could not be built. Draw the loop a little differently.');
    const h = new Float64Array(disc.a.length), fixed = new Uint8Array(disc.a.length);
    for (let i = 0; i < P.length; i++) { h[i] = c[i]!; fixed[i] = 1; }
    // To begin with, each point between takes after the points of the seam by how near they are.
    for (let i = P.length; i < h.length; i++) {
      let sum = 0, all = 0;
      for (let j = 0; j < P.length; j++) { const l = 1 / ((disc.a[i]! - P[j]![0]) ** 2 + (disc.b[i]! - P[j]![1]) ** 2 + 1e-9); sum += l * c[j]!; all += l; }
      h[i] = sum / all;
    }
    relax(disc, h, fixed);
    w.disc = disc; w.discH = h;
    const read = (): void => { for (let i = P.length; i < h.length; i++) w.h[disc.node[i]!] = h[i]!; };
    read();
    // Where the face would come out of the part, or lie right under its skin, it is held inside and made even again.
    const lo = new Float64Array(h.length).fill(-Infinity), hi = new Float64Array(h.length).fill(Infinity);
    let held = false;
    for (let i = P.length; i < h.length; i++) {
      const k = disc.node[i]!, keep = Math.min(sizes.insideMm, 0.5 * dP[k]!);
      solid(k);
      if (Number.isNaN(w.lo[k]!)) {
        // Outside the part: into the nearest of it, when that is not far.
        const best = solidAt(w, lat.a[k]!, lat.b[k]!, w.h[k]!, low, 5 * sizes.insideMm);
        if (Number.isNaN(best[0])) continue;
        const room = Math.min(keep, (best[1] - best[0]) / 2);
        [lo[i], hi[i], held] = [best[0] + room, best[1] - room, true];
      } else if (w.hi[k]! - w.lo[k]! > 2 * keep) {
        [lo[i], hi[i]] = [w.lo[k]! + keep, w.hi[k]! - keep];
        if (h[i]! < lo[i]! || h[i]! > hi[i]!) held = true;
      }
    }
    if (held) {
      for (let i = P.length; i < h.length; i++) h[i] = Math.max(lo[i]!, Math.min(hi[i]!, h[i]!));
      relax(disc, h, fixed, lo, hi);
      read();
      for (let i = P.length; i < h.length; i++) solid(disc.node[i]!);
    }
    const bins = (w.bins = new Map<number, number[]>());
    for (let t = 0; t < disc.tris.length; t += 3) {
      const [i, j, k] = [disc.tris[t]!, disc.tris[t + 1]!, disc.tris[t + 2]!], x0 = Math.floor((Math.min(disc.a[i]!, disc.a[j]!, disc.a[k]!) - lat.a0) / g), x1 = Math.floor((Math.max(disc.a[i]!, disc.a[j]!, disc.a[k]!) - lat.a0) / g), y0 = Math.floor((Math.min(disc.b[i]!, disc.b[j]!, disc.b[k]!) - lat.b0) / g), y1 = Math.floor((Math.max(disc.b[i]!, disc.b[j]!, disc.b[k]!) - lat.b0) / g);
      for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) { const key = iy * lat.nx + ix, list = bins.get(key); if (list) list.push(t); else bins.set(key, [t]); }
    }
    // What of it still lies outside the part.
    const out: number[] = [];
    let all = 0;
    for (let i = P.length; i < h.length; i++) { all++; if (Number.isNaN(w.lo[disc.node[i]!]!)) out.push(origin[nearOutline(P, disc.a[i]!, disc.b[i]!).at]!); }
    if (all && out.length === all) throw stop('nothing-inside', 'This loop does not go round any material.');
    if (out.length > sizes.leaveShare * all) throw stop('leaves-part', 'The face across this loop would come out of the part. Draw the loop where the part is solid all the way across.', stretchOf(out, count));
  }

  // Which skin comes off: what lies over the face inside the seam, and all that is joined to it without crossing the seam.
  const tris = x.length / 3, strip = new Uint8Array(tris), seam3 = P.map(([a, b], i): Vec3 => [o[0] + a * u[0] + b * v[0] + c[i]! * d[0], o[1] + a * u[1] + b * v[1] + c[i]! * d[1], o[2] + a * u[2] + b * v[2] + c[i]! * d[2]]);
  const mid = (t: number): Vec3 => { const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!; return [(p[i]! + p[j]! + p[k]!) / 3, (p[i + 1]! + p[j + 1]! + p[k + 1]!) / 3, (p[i + 2]! + p[j + 2]! + p[k + 2]!) / 3]; };
  /**
   * Whether a place on triangle `t` near the seam is on the side of the part. The seam goes round anticlockwise as seen from the part,
   * so on the skin the part is always to its left, however the skin leans there.
   */
  const isOver = (t: number, q: Vec3): boolean => {
    const n = seam3.length, i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!, out = cross([p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!], [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!]);
    let least = Infinity, off: Vec3 = [0, 0, 0], on: Vec3 = [0, 0, 0];
    for (let s = 0; s < n; s++) {
      const a = seam3[s]!, e = sub(seam3[(s + 1) % n]!, a), f = Math.max(0, Math.min(1, dot(sub(q, a), e) / (dot(e, e) || 1))), to = sub(q, along(a, f, e)), l = Math.hypot(...to);
      if (l >= least) continue;
      [least, off] = [l, to];
      // At a corner of the seam it goes on between the two ways that meet there.
      on = f > 0 && f < 1 ? e : along(unit(sub(a, seam3[(s + n - 1) % n]!)), 1, unit(e));
      if (f === 1) on = along(unit(e), 1, unit(sub(seam3[(s + 2) % n]!, seam3[(s + 1) % n]!)));
    }
    return dot(off, cross(out, on)) > 0;
  };
  /** Whether triangle `t` lies on that side, seen from triangle `from` of the strip next to it: at the middle of the edge they share. */
  const next = (from: number, t: number): boolean => {
    const k = [0, 1, 2].find((e) => near[3 * from + e] === t) ?? 0, a = 3 * x[3 * from + k]!, b = 3 * x[3 * from + ((k + 1) % 3)]!;
    return isOver(from, [0, 1, 2].map((i) => (p[a + i]! + p[b + i]!) / 2) as Vec3);
  };
  // The skin the seam goes through, with a hair to both sides: a closed strip between the two.
  seam3.forEach((q, i) => {
    const to = sub(seam3[(i + 1) % seam3.length]!, q), steps = Math.max(1, Math.ceil(Math.hypot(...to) / BAND_MM));
    for (let s = 0; s < steps; s++) {
      // Between two of its points the seam may lie a little off the skin: as far as that, and a hair more.
      const at = along(q, s / steps, to), t = tree.nearestTriangle(at[0], at[1], at[2], 2);
      if (t < 0) continue;
      const reach = distance(at, 0, p, x, t) + BAND_MM;
      tree.query(at[0] - reach, at[1] - reach, at[2] - reach, at[0] + reach, at[1] + reach, at[2] + reach, (e) => { if (!strip[e] && distance(at, 0, p, x, e) <= reach) strip[e] = 1; });
    }
  });
  // Each stretch of skin between is on the side that most of its edge along the strip says; one with much of both goes round behind the seam.
  const side = new Uint8Array(tris), seen = new Uint8Array(tris);
  for (let first = 0; first < tris; first++) {
    if (seen[first] || strip[first]) continue;
    const list = [first], votes = [0, 0];
    seen[first] = 1;
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const t = list[i]!, to = near[3 * t + k]!;
      if (to < 0) continue;
      if (strip[to]) { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; votes[next(to, t) ? 0 : 1]! += Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); }
      else if (!seen[to]) { seen[to] = 1; list.push(to); }
    }
    const mine = votes[0]! > votes[1]! ? 1 : 2;
    for (const t of list) side[t] = mine;
    if (Math.min(votes[0]!, votes[1]!) > 0.25 * (votes[0]! + votes[1]!) && votes[0]! + votes[1]! > Math.sqrt(areaMm2)) w.joined = true;
  }
  for (let t = 0; t < tris; t++) if (strip[t]) side[t] = isOver(t, mid(t)) ? 1 : 2;
  let whole = 0;
  for (let t = 0; t < tris; t++) {
    const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!, A = sub([p[i]!, p[i + 1]!, p[i + 2]!], o), B = sub([p[j]!, p[j + 1]!, p[j + 2]!], o), C = sub([p[k]!, p[k + 1]!, p[k + 2]!], o), vol = dot(A, cross(B, C)) / 6;
    whole += vol;
    if (side[t] === 1) w.partMm3 += vol;
  }
  if (w.joined) w.partMm3 = whole;
  else {
    const pick = (keep: (t: number) => boolean, more: Vec3 | null): TriMesh => {
      const map = new Map<number, number>(), pos: number[] = [], idx: number[] = [];
      for (let t = 0; t < tris; t++) if (keep(t)) for (let k = 0; k < 3; k++) {
        const vtx = x[3 * t + k]!;
        let at = map.get(vtx);
        if (at === undefined) { map.set(vtx, (at = pos.length / 3)); pos.push(p[3 * vtx]!, p[3 * vtx + 1]!, p[3 * vtx + 2]!); }
        idx.push(at);
      }
      if (more) pos.push(...more);
      return { positions: Float32Array.from(pos), indices: Uint32Array.from(idx) };
    };
    w.part = pick((t) => side[t] === 1, null);
    // Of the body: what stands over and under the joint as the body stands, and its lowest point, which is on the plate.
    const [e1, e2] = across(bodyDown), box = [Infinity, Infinity, -Infinity, -Infinity], room = 3;
    for (const q of seam3) { const a = dot(q, e1), b = dot(q, e2); box[0] = Math.min(box[0]!, a - room); box[1] = Math.min(box[1]!, b - room); box[2] = Math.max(box[2]!, a + room); box[3] = Math.max(box[3]!, b + room); }
    let lowest: Vec3 = [p[0]!, p[1]!, p[2]!];
    for (let i = 0; i < p.length; i += 3) if (dot([p[i]!, p[i + 1]!, p[i + 2]!], bodyDown) > dot(lowest, bodyDown)) lowest = [p[i]!, p[i + 1]!, p[i + 2]!];
    w.body = pick((t) => { if (side[t] === 1) return false; const q = mid(t), a = dot(q, e1), b = dot(q, e2); return a >= box[0]! && a <= box[2]! && b >= box[1]! && b <= box[3]!; }, lowest);
    // Where the part would catch on the body as it goes on along the way: looked at from places on the skin of both.
    const reach = sizes.clearMostMm, own = [0, 0], lo3: Vec3 = [Infinity, Infinity, Infinity], hi3: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < tris; t++) if (side[t] === 1) { own[0]!++; const q = mid(t); for (let k = 0; k < 3; k++) { lo3[k] = Math.min(lo3[k]!, q[k]! - reach); hi3[k] = Math.max(hi3[k]!, q[k]! + reach); } }
    const close = (t: number): boolean => { const q = mid(t); return q.every((e, k) => e >= lo3[k]! && e <= hi3[k]!); };
    for (let t = 0; t < tris; t++) if (side[t] !== 1 && close(t)) own[1]!++;
    for (const mine of [1, 2] as const) {
      const every = Math.max(1, Math.ceil(own[mine - 1]! / WAY_SAMPLES), 1), way = mine === 1 ? d : (d.map((q) => -q) as Vec3);
      for (let t = 0, n = 0; t < tris; t++) {
        if ((side[t] === 1) !== (mine === 1) || strip[t] || (mine === 2 && !close(t)) || n++ % every) continue;
        const q = mid(t);
        let first = Infinity;
        tree.ray(q, way, (hit, s) => { if (s > 0.02 && s < first && !strip[hit] && (side[hit] === 1) !== (mine === 1)) first = s; }, reach);
        if (first === Infinity) continue;
        const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!, facing = cross([p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!], [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!]);
        const e = sub(q, o);
        w.catches.push({ afterMm: first, mm2: (every * Math.abs(dot(facing, d))) / 2, at: nearOutline(P, dot(e, u), dot(e, v)).at });
      }
    }
  }
  return w;
}

/** How much of the part would catch on the body within `reachMm` along the way, mm2, and where. */
function caught(w: Work, reachMm: number): { mm2: number; at: number[] } {
  const hit = w.catches.filter((q) => q.afterMm <= reachMm);
  return { mm2: hit.reduce((s, q) => s + q.mm2, 0), at: hit.map((q) => w.origin[q.at]!) };
}

/**
 * What a cut along `loop` needs that does not depend on the plug: the way the part comes off, the face, and which skin goes with the
 * part. `loop`: the points of a closed seam on the skin of `mesh`, in order, about a millimetre apart, without repeating the first.
 * The part that comes off is the smaller one, or the one `toward` points to. `bodyDown`: what points down as the body stands.
 */
export function loopPlan(mesh: TriMesh, loop: readonly Vec3[], sizes: LoopPlugSizes, more: { toward?: Vec3; bodyDown?: Vec3 } = {}): LoopPlan | LoopPlugFailed {
  try {
    const index = loop.map((_, i) => i).filter((i) => loop[i]!.every(Number.isFinite) && Math.hypot(...sub(loop[i]!, loop[(i + 1) % loop.length]!)) > SAME_MM);
    if (index.length < 3) throw stop('few-points', 'Draw a closed loop round the part first: it needs at least three dots.');
    const skin = skinOf(mesh);
    if (!skin.model.indices.length) throw stop('not-closed', 'This part is empty.');
    let points = index.map((i) => loop[i]!), origin = index;
    if (points.length > sizes.mostPoints) {
      // In even steps along it; each step knows the point of the loop before it.
      const at = [0];
      for (let i = 0; i < points.length; i++) at.push(at[i]! + Math.hypot(...sub(points[(i + 1) % points.length]!, points[i]!)));
      const even: Vec3[] = [], from: number[] = [];
      for (let k = 0, i = 0; k < sizes.mostPoints; k++) {
        const s = (k * at[points.length]!) / sizes.mostPoints;
        while (at[i + 1]! < s) i++;
        even.push(along(points[i]!, (s - at[i]!) / (at[i + 1]! - at[i]! || 1), sub(points[(i + 1) % points.length]!, points[i]!)));
        from.push(index[i]!);
      }
      [points, origin] = [even, from];
    }
    const across0 = planeAcross(points);
    // An eight goes round as much one way as the other.
    const [e1, e2] = across(across0.normal), eight = crossing(points.map((q): P2 => [dot(q, e1), dot(q, e2)]));
    if (eight && across0.roundMm2 < sizes.leastMm2 && across0.widthMm ** 2 > 4 * sizes.leastMm2) throw stop('crosses-itself', 'This loop crosses itself. Draw it once round the part, without loops in it.', stretchOf([eight[0], eight[0] + 1, eight[1], (eight[1] + 1) % points.length].map((i) => origin[i]!), loop.length));
    if (!(across0.roundMm2 >= sizes.leastMm2)) throw stop('nothing-inside', 'This loop goes round too little to cut off.');
    const flat = across0.unevenMm <= Math.max(sizes.flatMm, sizes.flatShare * across0.widthMm), bodyDown = unit(more.bodyDown ?? [0, 0, -1]);
    // A flat loop is cut along its plane: the seam is where that plane meets the skin, when that runs along the loop.
    let seam = points, seamOrigin = origin, face: Vec3 | null = null;
    if (flat) {
      const { positions: p, indices: x } = skin.model, n = across0.normal;
      // Not where the skin under the loop lies in the plane itself: there the plane meets it nowhere, or everywhere.
      let level = 0;
      for (const q of points) {
        const t = skin.tree.nearestTriangle(q[0], q[1], q[2]);
        if (t < 0) continue;
        const i = 3 * x[3 * t]!, j = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!, m = unit(cross([p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!], [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!]));
        if (Math.abs(dot(m, n)) > 0.9) level++;
      }
      if (level <= 0.25 * points.length) {
        const reach = Math.max(sizes.nearMm, 2 * across0.unevenMm) + 0.5;
        let best: Vec3[] | null = null, least = reach;
        for (const { face: f, rim } of outlines(skin.model, n, dot(n, across0.point))) {
          const ring = Array.from({ length: rim }, (_, i): Vec3 => [f.positions[3 * i]!, f.positions[3 * i + 1]!, f.positions[3 * i + 2]!]);
          let far = 0;
          for (const q of points) {
            let near = Infinity;
            for (let i = 0; i < ring.length && near > 0; i++) { const a = ring[i]!, e = sub(ring[(i + 1) % ring.length]!, a), s = Math.max(0, Math.min(1, dot(sub(q, a), e) / (dot(e, e) || 1))); near = Math.min(near, Math.hypot(...sub(q, along(a, s, e)))); }
            far = Math.max(far, near);
            if (far >= least) break;
          }
          if (far < least) [least, best] = [far, ring];
        }
        if (best) {
          // Its points where the skin's edges are, thinned to what keeps it within a hundredth of a millimetre.
          const kept = thinned(best, 0.01, sizes.mostPoints);
          seam = kept;
          seamOrigin = kept.map((q) => { let at = 0, least2 = Infinity; points.forEach((r, i) => { const l = Math.hypot(...sub(q, r)); if (l < least2) [least2, at] = [l, i]; }); return origin[at]!; });
          face = n;
        }
      }
    }
    const attempt = (way: Vec3): Work => workFor(skin, sizes, loop.length, seam, seamOrigin, way, face && (dot(face, way) < 0 ? (face.map((q) => -q) as Vec3) : face), bodyDown);
    const n = across0.normal, back = n.map((q) => -q) as Vec3;
    // A way that leans from another one to one of `ways` sides.
    const leaning = (from: Vec3, tilt: number, k: number): Vec3 => {
      const [t1, t2] = across(from), t = (tilt * Math.PI) / 180, f = (2 * Math.PI * k) / sizes.ways;
      return unit(along(along(from.map((q) => q * Math.cos(t)) as Vec3, Math.sin(t) * Math.cos(f), t1), Math.sin(t) * Math.sin(f), t2));
    };
    // A line that winds round an edge can cross itself seen straight on, and not when seen from a little aside: the part comes off that way then.
    const straightOr = (way: Vec3): Work => {
      try { return attempt(way); } catch (e) {
        if (!(e instanceof Stop) || e.why.code !== 'crosses-itself' || face) throw e;
        const reach = Math.min(sizes.clearMostMm, sizes.heightMm + sizes.clearMm);
        let best: Work | null = null, least = Infinity;
        for (const tilt of sizes.untangleDeg ?? []) {
          for (let k = 0; k < sizes.ways; k++) {
            try {
              const other = attempt(leaning(way, tilt, k)), mm2 = other.joined ? Infinity : caught(other, reach).mm2 / other.areaMm2;
              if (mm2 < least) [best, least] = [other, mm2];
            } catch (no) { if (!(no instanceof Stop)) throw no; }
          }
          if (least <= sizes.clearShare) break;
        }
        if (!best) throw e;
        return best;
      }
    };
    let w: Work;
    if (more.toward && Math.hypot(...more.toward) > 0) w = straightOr(dot(more.toward, n) >= 0 ? n : back);
    else {
      w = straightOr(n);
      // The smaller of the two comes off.
      if (!w.joined && w.partMm3 > 0.5 * volume(skin.model)) w = straightOr(back);
    }
    // Where the part would catch going on straight off the face, a way that leans from it is taken: the nearest one that is clear.
    const limit = sizes.clearShare * w.areaMm2, reach = Math.min(sizes.clearMostMm, sizes.heightMm + sizes.clearMm);
    if (!w.joined && caught(w, reach).mm2 > limit) {
      const from = w.d;
      search: for (const tilt of sizes.tiltsDeg) for (let k = 0; k < sizes.ways; k++) {
        try {
          const other = attempt(leaning(from, tilt, k));
          if (!other.joined && caught(other, reach).mm2 <= limit) { w = other; break search; }
        } catch (e) {
          if (!(e instanceof Stop)) throw e;
        }
      }
    }
    const { o, u, v, d } = w, normal = dot(n, d) < 0 ? back : n;
    return { ok: true, way: d, flat: !!w.plane, plane: { normal: w.plane ? normal : d, point: w.plane ? o : across0.point }, unevenMm: across0.unevenMm, seam: w.P.map(([a, b], i): Vec3 => [o[0] + a * u[0] + b * v[0] + w.c[i]! * d[0], o[1] + a * u[1] + b * v[1] + w.c[i]! * d[1], o[2] + a * u[2] + b * v[2] + w.c[i]! * d[2]]), areaMm2: w.areaMm2, partMm3: w.partMm3, joined: w.joined, tidied: w.tidied, work: w };
  } catch (e) {
    return failed(e);
  }
}

/** A closed line with the points left out that it does not need to stay within `offMm` of itself, and more of them while it has more than `most`. */
function thinned(ring: readonly Vec3[], offMm: number, most: number): Vec3[] {
  const n = ring.length;
  if (n <= 8) return [...ring];
  const far = (q: Vec3, a: Vec3, b: Vec3): number => { const e = sub(b, a), f = Math.max(0, Math.min(1, dot(sub(q, a), e) / (dot(e, e) || 1))); return Math.hypot(...sub(q, along(a, f, e))); };
  for (let off = offMm; ; off *= 2) {
    const keep = new Uint8Array(n), half = Math.floor(n / 2);
    const part = (from: number, to: number): void => {
      let most2 = off, at = -1;
      for (let i = from + 1; i < to; i++) { const l = far(ring[i % n]!, ring[from % n]!, ring[to % n]!); if (l > most2) [most2, at] = [l, i]; }
      if (at < 0) return;
      keep[at % n] = 1;
      part(from, at);
      part(at, to);
    };
    keep[0] = keep[half] = 1;
    part(0, half);
    part(half, n);
    const out = ring.filter((_, i) => keep[i]);
    if (out.length <= most || off > 0.05) return out.length >= 3 ? out : [...ring];
  }
}

// ---- the plug ----

/** The foot of a plug on the face: its outline, the way in at each point of it, and for each point of the lattice how far outside it that lies. */
interface Foot { B: P2[]; into: P2[]; off: Float64Array; insetMm: number; widthMm: number; areaMm2: number }
/** A plug on one side: where its wall begins and ends, and the same for its hole. Heights are along the way. */
interface Shape {
  on: 'part' | 'body'; s: 1 | -1; foot: Foot;
  /** The outline the wall leans in from, at its widest `low` high (counted the way the plug goes), by `lean` for each mm; and how far along its line each point of the foot lies. */
  base: P2[]; low: number; lean: number; inB: number[];
  /** How far out along those lines the wall of the hole stands, mm. */
  out: number;
  hB: number[]; T: P2[]; end: number; Bh: P2[]; hBh: number[]; Th: P2[]; endH: number; plugMm: number;
}

/** The outline of the plug on the face for a share of it: the seam moved in, its corners rounded, with a flat when it could turn. Null when nothing is left. */
function footFor(w: Work, coverShare: number, roundMm: number): Foot | null {
  const { lat, dP, sizes } = w, inside: number[] = [];
  for (const q of dP) if (q >= 0) inside.push(q);
  if (inside.length < 4) return null;
  inside.sort((a, b) => b - a);
  // So far in that the share of the face further in is the share asked for.
  const insetMm = inside[Math.min(inside.length - 1, Math.floor(Math.max(0, Math.min(1, coverShare)) * inside.length))]!;
  let core = contours(lat, dP.map((q) => q - insetMm - roundMm))[0];
  if (!core || core.length < 3) return null;
  const mid: P2 = [0, 0];
  for (const q of core) { mid[0] += q[0] / core.length; mid[1] += q[1] / core.length; }
  const radius = core.map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1])), mean = radius.reduce((s, q) => s + q, 0) / radius.length;
  if (Math.max(...radius) - Math.min(...radius) < sizes.turnMm) {
    // Nearly a circle: it would turn in its hole. One side of it is cut flat.
    const at = sizes.flatAt * (mean + roundMm) - roundMm, cutOff: P2[] = [];
    core.forEach((q, i) => {
      const r = core![(i + 1) % core!.length]!, a = q[0] - mid[0] - at, b = r[0] - mid[0] - at;
      if (a <= 0) cutOff.push(q);
      if (a <= 0 !== b <= 0) cutOff.push([mid[0] + at, q[1] + (a / (a - b)) * (r[1] - q[1])]);
    });
    if (cutOff.length >= 3) core = cutOff;
  }
  const off = fieldOf(lat, core);
  for (let k = 0; k < off.length; k++) off[k] = -off[k]! - roundMm;
  const edge = contours(lat, off.map((q) => -q))[0];
  if (!edge || edge.length < 3) return null;
  const long = edge.reduce((s, q, i) => s + Math.hypot(edge[(i + 1) % edge.length]![0] - q[0], edge[(i + 1) % edge.length]![1] - q[1]), 0), count = Math.max(24, Math.min(OUTLINE_MOST, Math.round(long / Math.min(OUTLINE_MM, lat.g))));
  let B = evenly(edge, count);
  for (let round = 0; round < 2; round++) B = B.map((q, i): P2 => { const a = B[(i + count - 1) % count]!, b = B[(i + 1) % count]!; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; });
  // No three of its points in one line, by less than anyone can measure: points in a line would be left out of the triangles.
  B = B.map(([a, b], i): P2 => [a + 1e-3 * scatter(i, 0, 2), b + 1e-3 * scatter(i, 1, 2)]);
  // The way in at each point: as long as it has to be there for the two sides that meet in it to move in by one.
  // Then each side stays in one plane as it leans in, and the wall of the hole, moved out along the same ways, is as far from it everywhere.
  const into = B.map((q, i): P2 => {
    const a = B[(i + count - 1) % count]!, b = B[(i + 1) % count]!, l = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, m = Math.hypot(b[0] - q[0], b[1] - q[1]) || 1;
    const x = -(q[1] - a[1]) / l - (b[1] - q[1]) / m, y = (q[0] - a[0]) / l + (b[0] - q[0]) / m, both = 1 + ((q[0] - a[0]) * (b[0] - q[0]) + (q[1] - a[1]) * (b[1] - q[1])) / (l * m), long = Math.hypot(x, y) / Math.max(both, 1e-9);
    // At a corner sharper than the foot ever has, no longer than one and a half.
    const more = long > 1.5 ? 1.5 / (Math.hypot(x, y) || 1) : 1 / both;
    return [x * more, y * more];
  });
  let deepest = 0;
  for (const q of off) deepest = Math.max(deepest, -q);
  return { B, into, off, insetMm, widthMm: 2 * deepest, areaMm2: areaOf(B) };
}

/** How far under the lowest place of the face the tool that makes the hole begins, mm. */
const HOLE_UNDER_MM = 1;
/** The wall of the hole at one height: the outline of the hole there. */
const holeRing = (shape: Pick<Shape, 's' | 'base' | 'low' | 'lean' | 'out' | 'foot'>, h: number): P2[] => shape.base.map(([a, b], i): P2 => { const r = leaned(shape, h, shape.out), [x, y] = shape.foot.into[i]!; return [a + r * x, b + r * y]; });

/** How far along its line a point of the wall lies that is `h` high: the wall leans in from its widest, `low`, and the wall of a hole stands `out` further out. */
const leaned = (shape: { s: 1 | -1; low: number; lean: number }, h: number, out: number): number => (shape.s * h - shape.low) * shape.lean - out;
/** The same for the mouth of the hole, beside a foot that lies `foot` along the line: never inside the foot, and no further out than three gaps. */
const mouthAt = (shape: { s: 1 | -1; low: number; lean: number }, h: number, gap: number, foot: number): number => Math.max(foot - 3 * gap, Math.min(foot, leaned(shape, h, gap)));

/**
 * The plug with its hole on one side, for a foot as it was laid out. Null when its wall would fold.
 *
 * The wall is that of a pyramid: flat sides that lean in from the outline of the foot, each point of the outline along its own line.
 * Where the face is no level plane the foot is where those lines meet the face, so a little inside the outline wherever the face lies
 * nearer to the end than at its furthest. A wall drawn from the outline itself at whatever height the face has there has twisted
 * sides, and no hole is everywhere as far from it. The wall of the hole is that of the same pyramid moved out by the gap, from its end
 * to where it meets the face: on a face that rises or falls beside the foot that is nearer to the foot or further from it than the gap.
 */
function shapeOn(w: Work, design: Foot, plug: PlugShape, on: 'part' | 'body'): Shape | null {
  const { sizes, lat } = w, s = on === 'body' ? 1 : -1, lean = Math.tan((plug.taperDeg * Math.PI) / 180), gap = Math.max(0, plug.gapMm) / Math.cos((plug.taperDeg * Math.PI) / 180), { B: base, into } = design;
  const h0 = base.map(([a, b]) => heightAt(w, a, b));
  if (h0.some(Number.isNaN)) return null;
  // The end lies the height of the plug beyond the face where that reaches furthest, all of it at one height.
  let top = Math.max(...h0.map((q) => s * q));
  for (let k = 0; k < design.off.length; k++) if (design.off[k]! < 0 && !Number.isNaN(w.h[k]!)) top = Math.max(top, s * w.h[k]!);
  const end = top + plug.heightMm, endH = end + Math.max(sizes.endGapMm, plug.gapMm, 0), line = { s, low: Math.min(...h0.map((q) => s * q)), lean } as const;
  // Where the line of a point meets the face: the face is looked up where the line was last, and the line where the face is that high.
  const meet = (i: number, first: number, next: (h: number) => number): { r: number; h: number } => {
    const [a, b] = base[i]!, [x, y] = into[i]!;
    let r = first, h = h0[i]!;
    for (let again = 0; again < 6; again++) {
      const there = heightAt(w, a + r * x, b + r * y);
      if (Number.isNaN(there)) break;
      h = there;
      if (again < 5) r = next(h);
    }
    return { r, h };
  };
  const onLine = (i: number, r: number): P2 => [base[i]![0] + r * into[i]![0], base[i]![1] + r * into[i]![1]], most = (top - line.low) * lean + lean;
  const feet = base.map((_, i) => meet(i, leaned(line, h0[i]!, 0), (h) => Math.max(-lean, Math.min(most, leaned(line, h, 0))))), hB = feet.map((q) => q.h), inB = feet.map((q) => q.r);
  const B = feet.map((q, i): P2 => (q.r === 0 ? base[i]! : onLine(i, q.r))), T = base.map((_, i) => onLine(i, (end - line.low) * lean));
  const mouths = base.map((_, i) => meet(i, inB[i]! - gap, (h) => mouthAt(line, h, gap, inB[i]!))), Bh = mouths.map((q, i) => onLine(i, q.r)), hBh = mouths.map((q) => q.h);
  const Th = base.map((_, i) => onLine(i, (endH - line.low) * lean - gap));
  // Its end still goes round the same way, point for point, and is no narrower than a nozzle lays down.
  for (const [low, high] of [[B, T], [Bh, Th]] as const) {
    if (!(areaOf(high) > 0.2)) return null;
    for (let i = 0; i < low.length; i++) { const j = (i + 1) % low.length; if ((low[j]![0] - low[i]![0]) * (high[j]![0] - high[i]![0]) + (low[j]![1] - low[i]![1]) * (high[j]![1] - high[i]![1]) <= 0) return null; }
  }
  // The foot as it lies on the face: the face is filled up to it, and the wall round the hole is measured from it.
  let foot = design;
  if (B.some((q, i) => q !== base[i])) {
    const off = fieldOf(lat, B);
    let deepest = 0;
    for (let k = 0; k < off.length; k++) { off[k] = -off[k]!; deepest = Math.max(deepest, -off[k]!); }
    foot = { ...design, B, off, widthMm: 2 * deepest, areaMm2: areaOf(B) };
  }
  // The wall of the hole goes on as far under the face as the tool for it reaches: there too it may not fold.
  const under = holeRing({ s, base, low: line.low, lean, out: gap, foot }, s * (Math.min(...hB.map((q) => s * q), ...hBh.map((q) => s * q)) - HOLE_UNDER_MM - 0.5));
  for (let i = 0; i < under.length; i++) { const j = (i + 1) % under.length; if ((under[j]![0] - under[i]![0]) * (Th[j]![0] - Th[i]![0]) + (under[j]![1] - under[i]![1]) * (Th[j]![1] - Th[i]![1]) <= 0) return null; }
  return { on, s, foot, base, low: line.low, lean, inB, out: gap, hB, T, end: s * end, Bh, hBh, Th, endH: s * endH, plugMm: Math.max(...hB.map((q) => end - s * q)) };
}

/** Where the wall round the hole of a plug would be thinner than it may be: the points of the loop near those places. None: it fits. */
function thinAt(w: Work, shape: Shape, plug: PlugShape): number[] {
  const { lat, sizes, o, u, v, d, skin, P, origin } = w, { s, foot, Bh, hBh, Th, endH } = shape, gap = Math.max(0, plug.gapMm) / Math.cos((plug.taperDeg * Math.PI) / 180), bad: number[] = [];
  const at = (a: number, b: number): void => { bad.push(origin[nearOutline(P, a, b).at]!); };
  // Round the hole on the face.
  if (foot.insetMm - gap < sizes.wallMm) return origin.slice();
  // Behind its end, and over all of it: the part is solid there, and goes on for the wall.
  for (let k = 0; k < foot.off.length; k++) {
    if (foot.off[k]! > gap || Number.isNaN(w.h[k]!)) continue;
    const beyond = s > 0 ? w.hi[k]! : w.lo[k]!;
    if (!(s * beyond - s * endH >= sizes.wallMm)) at(lat.a[k]!, lat.b[k]!);
  }
  // Beside its wall, from a little over the face to its end.
  const every = Math.max(1, Math.ceil(Bh.length / 72));
  for (let i = 0; i < Bh.length; i += every) for (const f of [0.34, 0.67, 1]) {
    const a = Bh[i]![0] + f * (Th[i]![0] - Bh[i]![0]), b = Bh[i]![1] + f * (Th[i]![1] - Bh[i]![1]), c = hBh[i]! + f * (endH - hBh[i]!);
    if (skin.tree.nearest(o[0] + a * u[0] + b * v[0] + c * d[0], o[1] + a * u[1] + b * v[1] + c * d[1], o[2] + a * u[2] + b * v[2] + c * d[2], sizes.wallMm) < sizes.wallMm) at(a, b);
  }
  return bad;
}

interface Found { foot: Foot; shape: Shape }
/** The plug on one side as asked, or why not. */
function plugOn(w: Work, plug: PlugShape, on: 'part' | 'body'): Found | LoopPlugWhy {
  const { sizes } = w, lean = Math.tan((plug.taperDeg * Math.PI) / 180);
  const attempt = (ask: PlugShape): Found | number[] => {
    // Its corners are rounder than its wall leans in over its height, so the wall never folds.
    let round = Math.max(sizes.roundMm, 1.5 * ask.heightMm * lean + 0.2);
    for (let again = 0; again < 3; again++) {
      const foot = footFor(w, ask.coverShare, round);
      if (!foot || foot.widthMm < sizes.leastMm) return w.origin.slice();
      const shape = shapeOn(w, foot, ask, on);
      // From here on the foot is the one that lies on the face.
      if (shape) { const bad = thinAt(w, shape, ask); return bad.length ? bad : { foot: shape.foot, shape }; }
      round *= 1.6;
    }
    return w.origin.slice();
  };
  const reach = Math.min(sizes.clearMostMm, plug.heightMm + sizes.clearMm), catches = caught(w, reach);
  if (catches.mm2 > sizes.clearShare * w.areaMm2) return { code: 'no-clear-way', message: 'With a plug, the part could not be put on: along every straight way it catches on the body. Cut it without a plug, or draw the loop where the part stands free.', stretch: stretchOf(catches.at, w.count) };
  const first = attempt(plug);
  if (!Array.isArray(first)) return first;
  // The largest that fits: less of the face first, then lower.
  let fits: { coverShare: number; heightMm: number } | null = null;
  search: for (const high of [1, 0.75, 0.5]) for (let k = high === 1 ? 1 : 0; k < 9; k++) {
    const ask = { ...plug, coverShare: plug.coverShare * 0.85 ** k, heightMm: plug.heightMm * high };
    if (ask.heightMm < 1) break search;
    if (!Array.isArray(attempt(ask))) { fits = { coverShare: Math.round(1000 * ask.coverShare) / 1000, heightMm: ask.heightMm }; break search; }
  }
  return { code: 'thin-wall', message: fits ? 'The wall round the hole for this plug would be too thin. A smaller plug fits.' : 'The part is too thin here for a plug. Cut it without one.', stretch: stretchOf(first, w.count), fits };
}

// ---- triangles ----

/** A mesh of the face as points in space; `flip`: facing the other way. */
function inSpace(w: Work, m: Mesh2, heights: (i: number) => number, flip = false): TriMesh {
  const { o, u, v, d } = w, positions = new Float32Array(3 * m.a.length);
  for (let i = 0; i < m.a.length; i++) { const a = m.a[i]!, b = m.b[i]!, c = heights(i); for (let k = 0; k < 3; k++) positions[3 * i + k] = o[k]! + a * u[k]! + b * v[k]! + c * d[k]!; }
  const indices = Uint32Array.from(m.tris);
  if (flip) for (let t = 0; t < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2]!, indices[t + 1]!];
  return { positions, indices };
}
/** The wall between two outlines with as many points, and the end inside the upper one: facing outward for a plug that goes the way, as a mesh over the face. */
function wallAndEnd(low: readonly P2[], lowH: readonly number[], high: readonly P2[], highH: number): { m: Mesh2; h: number[] } {
  const n = low.length, m: Mesh2 = { a: [...low.map((q) => q[0]), ...high.map((q) => q[0])], b: [...low.map((q) => q[1]), ...high.map((q) => q[1])], node: new Array(2 * n).fill(-1), tris: [] };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.tris.push(i, j, n + j, i, n + j, n + i); }
  const top = earcut(high.flat());
  for (let t = 0; t < top.length; t += 3) {
    const [i, j, k] = [top[t]!, top[t + 1]!, top[t + 2]!], turn = (high[j]![0] - high[i]![0]) * (high[k]![1] - high[i]![1]) - (high[k]![0] - high[i]![0]) * (high[j]![1] - high[i]![1]);
    if (turn > 0) m.tris.push(n + i, n + j, n + k);
    else m.tris.push(n + i, n + k, n + j);
  }
  return { m, h: [...lowH, ...new Array<number>(n).fill(highH)] };
}
function joined(list: readonly TriMesh[]): TriMesh {
  const positions = new Float32Array(list.reduce((s, m) => s + m.positions.length, 0)), indices = new Uint32Array(list.reduce((s, m) => s + m.indices.length, 0));
  let at = 0, t = 0;
  for (const m of list) {
    positions.set(m.positions, at);
    for (let i = 0; i < m.indices.length; i++) indices[t + i] = m.indices[i]! + at / 3;
    at += m.positions.length;
    t += m.indices.length;
  }
  return { positions, indices };
}
const turned = (m: TriMesh): TriMesh => { const indices = m.indices.slice(); for (let t = 0; t < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2]!, indices[t + 1]!]; return { positions: m.positions, indices }; };

/** The face between the seam and the foot of a plug, or all of it. Null when it could not be filled. */
function faceMesh(w: Work, foot: Foot | null): Mesh2 | null {
  const { lat, dP, P } = w, keep = KEEP * lat.g;
  if (!foot) return w.plane ? meshBetween(P, [], null, null) : w.disc;
  return w.plane ? meshBetween(P, [foot.B], null, null) : meshBetween(P, [foot.B], lat, Uint8Array.from(dP, (q, k) => Number(q >= keep && foot.off[k]! >= keep && !Number.isNaN(w.h[k]!))));
}
/** The height of each point of a mesh of the face: of the seam, of the foot of the plug, of the lattice. */
function heightsOf(w: Work, m: Mesh2, hB: readonly number[] | null): (i: number) => number {
  const { P, c } = w;
  if (!hB && m === w.disc) return (i) => w.discH![i]!;
  return (i) => (i < P.length ? c[i]! : hB && i < P.length + hB.length ? hB[i - P.length]! : m.node[i]! >= 0 && !Number.isNaN(w.h[m.node[i]!]!) ? w.h[m.node[i]!]! : heightAt(w, m.a[i]!, m.b[i]!));
}

/**
 * The mouth of the hole laid on the face as its triangles are: a face that is no plane lies a little otherwise between its points than
 * `heightAt` says. The mouth is where the wall of the hole meets these triangles, found by halving: beside the foot the face may be
 * steeper than the wall leans.
 */
function mouthOn(w: Work, ring: Mesh2, height: (i: number) => number, shape: Shape): void {
  const { Bh, hBh, base, inB, foot, out: gap } = shape, nP = w.P.length, nB = foot.B.length, reach = 3 * gap + w.lat.g;
  if (!(gap > 0)) return;
  // The triangles beside the foot are looked through first.
  const beside = (i: number): boolean => (i >= nP && i < nP + nB) || (i >= nP + nB && (ring.node[i]! < 0 || foot.off[ring.node[i]!]! <= reach)), first: number[] = [];
  for (let t = 0; t < ring.tris.length; t += 3) if (beside(ring.tris[t]!) || beside(ring.tris[t + 1]!) || beside(ring.tris[t + 2]!)) first.push(t);
  const on = (t: number, a: number, b: number): number => {
    const i = ring.tris[t]!, j = ring.tris[t + 1]!, k = ring.tris[t + 2]!, ux = ring.a[j]! - ring.a[i]!, uy = ring.b[j]! - ring.b[i]!, vx = ring.a[k]! - ring.a[i]!, vy = ring.b[k]! - ring.b[i]!, det = ux * vy - uy * vx;
    const g = ((a - ring.a[i]!) * vy - (b - ring.b[i]!) * vx) / det, h = (ux * (b - ring.b[i]!) - uy * (a - ring.a[i]!)) / det;
    return g >= -1e-9 && h >= -1e-9 && g + h <= 1 + 1e-9 ? height(i) + g * (height(j) - height(i)) + h * (height(k) - height(i)) : NaN;
  };
  const heightOn = (a: number, b: number): number => {
    for (const t of first) { const h = on(t, a, b); if (!Number.isNaN(h)) return h; }
    for (let t = 0; t < ring.tris.length; t += 3) { const h = on(t, a, b); if (!Number.isNaN(h)) return h; }
    return NaN;
  };
  Bh.forEach((was, n) => {
    const at = (r: number): P2 => [base[n]![0] + r * foot.into[n]![0], base[n]![1] + r * foot.into[n]![1]];
    // How much further in the wall of the hole stands at the height the face has there: more than nothing far out, less at the foot.
    const more = (r: number): number => { const [a, b] = at(r), h = heightOn(a, b); return Number.isNaN(h) ? NaN : leaned(shape, h, gap) - r; };
    let far = inB[n]! - 3 * gap, near = inB[n]!, q = was;
    if (more(far) > 0) {
      for (let again = 0; again < 18; again++) { const mid = (far + near) / 2, m = more(mid); if (Number.isNaN(m)) break; if (m > 0) far = mid; else near = mid; }
      q = at((far + near) / 2);
    }
    const h = heightOn(q[0], q[1]);
    if (!Number.isNaN(h)) { Bh[n] = q; hBh[n] = h; }
  });
}

interface Seen { foot: Foot | null; shape: Shape | null; ring: Mesh2; plug: PlugShape | null }

/**
 * The face and the plug as triangles, without cutting: quick enough to follow a slider. `plug`: null for a cut without one. `on`: which
 * of the two has the plug; without it, the side on which the two print with least support (`sides` tells both).
 * `countDeg`: the support that is told counts what leans over more than this, as the slicer does; the side is chosen as before.
 */
export function plugPreview(plan: LoopPlan, plug: PlugShape | null, on?: 'part' | 'body', countDeg?: number): PlugPreview | LoopPlugFailed {
  try {
    const w = plan.work as Work, { sizes, d } = w, down = d.map((q) => -q) as Vec3, faceDown = plan.plane.normal.map((q) => -q) as Vec3;
    const none: PlugSide = { part: null, body: null, costMm3: Infinity, why: null }, judged = (part: TriMesh | null, partDowns: Vec3[], body: TriMesh | null): PlugSide => {
      if (!part || !body) return { ...none };
      const ways = partDowns.map((q) => supportOf(part, q, sizes)).sort((a, b) => a.costMm3 - b.costMm3), stands = supportOf(body, w.bodyDown, sizes);
      const told = (m: TriMesh, way: WayUp): WayUp => (countDeg === undefined ? way : { ...way, supportMm3: supportOf(m, way.down, { overhangDeg: countDeg }).supportMm3 });
      return { part: told(part, ways[0]!), body: told(body, stands), costMm3: ways[0]!.costMm3 + stands.costMm3, why: null };
    };
    if (!plug) {
      const ring = faceMesh(w, null);
      if (!ring) throw stop('cut-failed', 'The face through this loop could not be built. Draw the loop a little differently.');
      const face = inSpace(w, ring, heightsOf(w, ring, null)), side = w.part && w.body ? judged(joined([w.part, turned(face)]), [faceDown], joined([w.body, face])) : { ...none };
      return { ok: true, face, plug: null, hole: null, on: null, way: d, plugMm: 0, widthMm: 0, coverShare: 0, sides: { part: side, body: side, best: 'body' }, work: { foot: null, shape: null, ring, plug: null } satisfies Seen };
    }
    const made = { part: plugOn(w, plug, 'part'), body: plugOn(w, plug, 'body') }, sides = { part: { ...none }, body: { ...none }, best: 'body' as 'part' | 'body' };
    const seen = (side: 'part' | 'body'): { ring: Mesh2; face: TriMesh; plug: TriMesh; hole: TriMesh; found: Found } | null => {
      const found = made[side];
      if ('code' in found) { sides[side] = { ...none, why: found }; return null; }
      const { foot, shape } = found, ring = faceMesh(w, foot);
      if (!ring) { sides[side] = { ...none, why: { code: 'cut-failed', message: 'The face round this plug could not be built. Change its size a little.', stretch: null } }; return null; }
      const height = heightsOf(w, ring, shape.hB);
      if (!w.plane) mouthOn(w, ring, height, shape);
      const face = inSpace(w, ring, height), solid = wallAndEnd(foot.B, shape.hB, shape.T, shape.end), room = wallAndEnd(shape.Bh, shape.hBh, shape.Th, shape.endH);
      // As drawn the wall faces outward for a plug that goes the way; one that goes against it is turned over.
      const plugMesh = inSpace(w, solid.m, (i) => solid.h[i]!, shape.s < 0), hole = inSpace(w, room.m, (i) => room.h[i]!, shape.s < 0);
      if (w.part && w.body) {
        // The part stands on its face with the hole in it, or on the end of its plug; the body as it stands.
        const part = side === 'part' ? joined([w.part, turned(face), plugMesh]) : joined([w.part, turned(face), turned(hole)]), body = side === 'part' ? joined([w.body, face, turned(hole)]) : joined([w.body, face, plugMesh]);
        sides[side] = judged(part, side === 'part' ? [down] : [faceDown, down], body);
      }
      return { ring, face, plug: plugMesh, hole, found };
    };
    const both = { part: seen('part'), body: seen('body') };
    // The body has it unless the part prints with less support with it: the part then stands flat on its face.
    sides.best = both.body && (!both.part || sides.body.costMm3 <= sides.part.costMm3) ? 'body' : both.part ? 'part' : 'body';
    const side = on ?? sides.best, got = both[side];
    if (!got) throw new Stop(sides[side].why ?? { code: 'cut-failed', message: 'This plug could not be made.', stretch: null });
    const { foot, shape } = got.found;
    return { ok: true, face: got.face, plug: got.plug, hole: got.hole, on: side, way: d, plugMm: shape.plugMm, widthMm: foot.widthMm, coverShare: foot.areaMm2 / w.areaMm2, sides, work: { foot, shape, ring: got.ring, plug } satisfies Seen };
  } catch (e) {
    return failed(e);
  }
}

// ---- the cut ----

/** A closed mesh as a solid, facing outward whichever way it was put together. Throws when it is not closed. */
function solidOf(engine: Engine, own: Own, positions: number[], tris: number[], more: { id: number } | null = null): Manifold {
  const p = Float64Array.from(positions), x = Uint32Array.from(tris), e = edges(x);
  if (e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('cut-failed', 'A piece of the cut could not be built. Draw the loop a little differently.');
  let vol = 0;
  for (let t = 0; t < x.length; t += 3) {
    const i = 3 * x[t]!, j = 3 * x[t + 1]!, k = 3 * x[t + 2]!;
    vol += p[i]! * (p[j + 1]! * p[k + 2]! - p[j + 2]! * p[k + 1]!) - p[i + 1]! * (p[j]! * p[k + 2]! - p[j + 2]! * p[k]!) + p[i + 2]! * (p[j]! * p[k + 1]! - p[j + 1]! * p[k]!);
  }
  if (vol < 0) for (let t = 0; t < x.length; t += 3) [x[t + 1], x[t + 2]] = [x[t + 2]!, x[t + 1]!];
  return own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: p, triVerts: x, ...(more && { runIndex: new Uint32Array([0, x.length]), runOriginalID: new Uint32Array([more.id]), faceID: Uint32Array.from({ length: x.length / 3 }, (_, t) => t) }) })));
}

/**
 * A piece that still shows this much of the lid of its tool, against its face, is only the layer between the two: what lies beyond the
 * lid did not come off with it, as the loop does not go all the way round it. A piece that came off whole shows the lid only in a
 * strip of the rim's width along the seam: 0.08 of the face at most on two figures, and under 0.45 on a fin of 0.5 mm.
 */
const LID_SHARE = 0.5;
/** What a tool left on a solid: how much of the face, mm2, how much of the lid, and how far from the seam its lid or its side still shows, with the places. */
function left(solid: Manifold, id: number, kind: Uint8Array, seam: readonly Vec3[]): { faceMm2: number; lidMm2: number; farMm: number; stepMm2: number; at: Vec3[] } {
  const m = solid.getMesh64(), p = m.vertProperties, x = m.triVerts, s = m.numProp, at: Vec3[] = [];
  let faceMm2 = 0, lidMm2 = 0, farMm = 0, stepMm2 = 0;
  for (let r = 0; r < m.runOriginalID.length; r++) {
    if (m.runOriginalID[r] !== id) continue;
    for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) {
      const q = [0, 1, 2].map((i): Vec3 => { const o = s * x[3 * t + i]!; return [p[o]!, p[o + 1]!, p[o + 2]!]; }) as [Vec3, Vec3, Vec3], size = Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) / 2;
      if (kind[m.faceID[t]!] === FACE) { faceMm2 += size; continue; }
      if (size < 1e-9) continue;
      const mid = q[0].map((e, k) => (e + q[1][k]! + q[2][k]!) / 3) as Vec3, far = awayFrom(seam, mid);
      if (far > farMm) farMm = far;
      stepMm2 += size;
      if (kind[m.faceID[t]!] === LID) lidMm2 += size;
      at.push(mid);
    }
  }
  return { faceMm2, lidMm2, farMm, stepMm2, at };
}
/** How much of the face of a tool a solid has, mm2: where `off` says no more than `hairMm`, and where it says more, with those places. */
function faceOn(solid: Manifold, id: number, kind: Uint8Array, off: (q: Vec3) => number, hairMm: number): { inMm2: number; outMm2: number; at: Vec3[] } {
  const m = solid.getMesh64(), p = m.vertProperties, x = m.triVerts, s = m.numProp, at: Vec3[] = [];
  let inMm2 = 0, outMm2 = 0;
  for (let r = 0; r < m.runOriginalID.length; r++) {
    if (m.runOriginalID[r] !== id) continue;
    for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) {
      if (kind[m.faceID[t]!] !== FACE) continue;
      const q = [0, 1, 2].map((i): Vec3 => { const e = s * x[3 * t + i]!; return [p[e]!, p[e + 1]!, p[e + 2]!]; }) as [Vec3, Vec3, Vec3], size = Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) / 2, mid = q[0].map((e, k) => (e + q[1][k]! + q[2][k]!) / 3) as Vec3;
      if (off(mid) <= hairMm) inMm2 += size;
      else { outMm2 += size; at.push(mid); }
    }
  }
  return { inMm2, outMm2, at };
}
function awayFrom(line: readonly Vec3[], q: Vec3): number {
  let least = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = line[i]!, e = sub(line[(i + 1) % line.length]!, a), f = Math.max(0, Math.min(1, dot(sub(q, a), e) / (dot(e, e) || 1)));
    least = Math.min(least, Math.hypot(...sub(q, along(a, f, e))));
  }
  return least;
}
/** Which point of a line is nearest to a place. */
function nearestOf(line: readonly Vec3[], q: Vec3): number {
  let at = 0, least = Infinity;
  line.forEach((r, i) => { const l = Math.hypot(...sub(q, r)); if (l < least) [least, at] = [l, i]; });
  return at;
}

/**
 * Cuts the part along the loop of `plan`, with the plug as `plugPreview` shows it for the same `plug` and `on`. The two parts are
 * closed, each in one piece, and pass the checks of a cut (`checkCut`): as they fit exactly before the plug, and again as they are
 * handed back, where only their volume differs, by the room round the plug. Never throws for a reason of the shape, and never hands
 * back a part that failed a check.
 */
export function cutLoopPlug(engine: Engine, plan: LoopPlan, plug: PlugShape | null, on?: 'part' | 'body'): LoopPlugCut | LoopPlugFailed {
  const preview = plugPreview(plan, plug, on);
  if (!preview.ok) return preview;
  try {
    const w = plan.work as Work, { sizes, o, u, v, d, P, c, origin, count, skin } = w, { model } = skin, { foot, shape, ring } = preview.work as Seen, nP = P.length;
    const at = (a: number, b: number, h: number): number[] => [o[0] + a * u[0] + b * v[0] + h * d[0], o[1] + a * u[1] + b * v[1] + h * d[1], o[2] + a * u[2] + b * v[2] + h * d[2]];
    const seam = plan.seam, near = (places: readonly Vec3[]): LoopPlugWhy['stretch'] => stretchOf(places.map((q) => origin[nearestOf(seam, q)]!), count);
    return withSolids((own) => {
      const { originalId, bodies } = prepare(engine, model, own), pieces = (m: Manifold): Manifold[] => m.decompose().map(own);
      // The body the loop lies on.
      const under = skin.tree.nearestTriangle(...seam[0]!), home = bodies.find((b) => b.part.source.includes(under)) ?? bodies[0]!;
      if (!(home.volume > 0)) throw stop('nothing-inside', 'This loop lies on a hollow space, not on the part.');

      const inner = foot ? meshBetween(foot.B, [], w.plane ? null : w.lat, w.plane ? null : Uint8Array.from(foot.off, (q, k) => Number(q <= -KEEP * w.lat.g && !Number.isNaN(w.h[k]!)))) : null;
      if (foot && !inner) throw stop('cut-failed', 'The face under this plug could not be built. Change its size a little.');
      const ringH = heightsOf(w, ring, shape ? shape.hB : null), innerH = inner && shape ? ((i: number): number => (i < shape.hB.length ? shape.hB[i]! : !Number.isNaN(w.h[inner.node[i]!]!) ? w.h[inner.node[i]!]! : heightAt(w, inner.a[i]!, inner.b[i]!))) : null;
      const id = engine.Manifold.reserveIDs(1);
      let kind: Uint8Array, within: Manifold[], beside: Manifold[], slice: Manifold | null = null;
      if (w.plane) {
        // A flat face: the tool is all that lies between the face and a little way over it, and of what it cuts out of the part, the slice
        // that lies over the face divides it. The edge of that slice is the skin itself, exactly, so nothing is left between the tool and
        // the skin that could hold the two together. What else the tool cut, in other places, is put together again.
        const lift = sizes.slabMm, box = [Infinity, Infinity, -Infinity, -Infinity], mp = model.positions;
        for (let i = 0; i < mp.length; i += 3) { const e: Vec3 = [mp[i]! - o[0], mp[i + 1]! - o[1], mp[i + 2]! - o[2]], a = dot(e, u), b = dot(e, v); box[0] = Math.min(box[0]!, a - 1); box[1] = Math.min(box[1]!, b - 1); box[2] = Math.max(box[2]!, a + 1); box[3] = Math.max(box[3]!, b + 1); }
        const corners: P2[] = [[box[0]!, box[1]!], [box[2]!, box[1]!], [box[2]!, box[3]!], [box[0]!, box[3]!]], bp: number[] = [];
        for (const up of [0, lift]) for (const [a, b] of corners) bp.push(...at(a, b, w.plane[0] * a + w.plane[1] * b + up));
        const bt = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7], kinds = [FACE, FACE, LID, LID];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; bt.push(i, j, 4 + j, i, 4 + j, 4 + i); kinds.push(SIDE, SIDE); }
        kind = Uint8Array.from(kinds);
        // How far outside the seam a place lies, seen along the way: 0 inside it.
        const layer = solidOf(engine, own, bp, bt, { id }), beyond = (q: Vec3): number => { const e = sub(q, o), a = dot(e, u), b = dot(e, v); return insideOf(P, a, b) ? 0 : nearOutline(P, a, b).far; };
        // Of all the part has between those two levels, the piece that lies over the face. A hair beside the loop is still the face: the
        // loop is the edge of the skin to a hundredth of a millimetre.
        const [inside, outside] = home.solid().split(layer).map(own) as [Manifold, Manifold];
        within = pieces(inside);
        const found = within.map((q) => ({ q, on: faceOn(q, id, kind, beyond, 0.05) })).sort((a, b) => b.on.inMm2 - a.on.inMm2)[0];
        if (!found || !(found.on.inMm2 > 1e-6)) throw stop('nothing-inside', 'This loop does not go round any material.');
        // What else it holds on to at that level, beside the loop, would be cut as well, unseen.
        if (found.on.outMm2 > 0.01 * w.areaMm2 + 0.05) throw stop('still-joined', 'What is inside this loop does not come free along it: right beside the loop it is joined to the rest as well. Cut it there first, or draw the loop in the groove where the two meet.', near(found.on.at));
        slice = found.q;
        beside = pieces(outside);
      } else {
        // A face that is no plane: the tool is all of the face, a hair wider than the seam all round, and what lies within a little way
        // over it. Its face divides the part; its lid and its side only close it, so what they cut is put together again.
        // One list of points for both: the seam, the foot of the plug, the edge of the tool, and the points between.
        const pos: number[] = [], faceTris: number[] = [], nB = foot ? foot.B.length : 0, nodeAt = new Map<number, number>();
        for (let i = 0; i < nP; i++) pos.push(...at(P[i]![0], P[i]![1], c[i]!));
        for (let i = 0; i < nB; i++) pos.push(...at(foot!.B[i]![0], foot!.B[i]![1], shape!.hB[i]!));
        // The edge of the tool lies outside the seam and as far under it: the face never lies in skin that runs on level beyond the seam.
        w.rim!.forEach(([a, b], i) => pos.push(...at(a, b, c[i]! - OUT_MM)));
        const pointOf = (m: Mesh2, i: number, h: (i: number) => number, first: number): number => {
          if (i < first) return -1;
          let to = nodeAt.get(m.node[i]!);
          if (to === undefined) { nodeAt.set(m.node[i]!, (to = pos.length / 3)); pos.push(...at(m.a[i]!, m.b[i]!, h(i))); }
          return to;
        };
        for (let t = 0; t < ring.tris.length; t++) { const i = ring.tris[t]!; faceTris.push(i < nP + nB ? i : pointOf(ring, i, ringH, nP + nB)); }
        if (inner && innerH) for (let t = 0; t < inner.tris.length; t++) { const i = inner.tris[t]!; faceTris.push(i < nB ? nP + i : pointOf(inner, i, innerH, nB)); }
        for (let i = 0; i < nP; i++) { const j = (i + 1) % nP, e = nP + nB; faceTris.push(i, e + i, e + j, i, e + j, j); }
        const points = pos.length / 3, lift = sizes.slabMm, toolTris: number[] = [], kinds: number[] = [];
        for (let i = 0; i < points; i++) pos.push(pos[3 * i]! + lift * d[0], pos[3 * i + 1]! + lift * d[1], pos[3 * i + 2]! + lift * d[2]);
        for (let t = 0; t < faceTris.length; t += 3) { toolTris.push(faceTris[t]!, faceTris[t + 2]!, faceTris[t + 1]!); kinds.push(FACE); }
        for (let t = 0; t < faceTris.length; t += 3) { toolTris.push(points + faceTris[t]!, points + faceTris[t + 1]!, points + faceTris[t + 2]!); kinds.push(LID); }
        for (let i = 0; i < nP; i++) { const a = nP + nB + i, b = nP + nB + ((i + 1) % nP); toolTris.push(a, b, points + b, a, points + b, points + a); kinds.push(SIDE, SIDE); }
        const tool = solidOf(engine, own, pos, toolTris, { id });
        kind = Uint8Array.from(kinds);
        const [inside, outside] = home.solid().split(tool).map(own) as [Manifold, Manifold];
        within = pieces(inside);
        beside = pieces(outside);
      }
      const has = (m: Manifold): boolean => left(m, id, kind, seam).faceMm2 > 1e-6, slices = slice ? [slice] : within.filter(has);
      if (!slices.length) throw stop('nothing-inside', 'This loop does not go round any material.');
      if (!beside.some(has)) throw stop('nothing-inside', 'Nothing is left of the part behind this loop. Draw it round a smaller piece.');
      const apart = [...within.filter((q) => !slices.includes(q)), ...beside], again = within.length === 1 && beside.length <= 2 ? apart : pieces(own(engine.Manifold.union(apart)));
      // A crumb behind the face, where the skin comes through it by a hair right at the seam, goes back to the part it came off.
      const rests = again.filter((q) => q.volume() > CRUMB_MM3 && has(q)), limb = again.filter((q) => !rests.includes(q));
      if (rests.length !== 1) throw stop('leaves-part', 'The face across this loop would come out of the part and cut it in more than two. Draw the loop where the part is solid all the way across.');
      const rest = rests[0]!, both = slices.length + limb.length > 1 ? pieces(own(engine.Manifold.union([...slices, ...limb]))).sort((a, b) => b.volume() - a.volume()) : slices;
      if (both.some((q, i) => i > 0 && q.volume() > CRUMB_MM3)) throw stop('leaves-part', 'This loop goes round more than one thing, or something else lies so near it that it would come off as well. Draw the loop round one thing.');
      const taken = both[0]!;
      // On both the face is the same, and nothing of the lid or the side of the tool is left but where they cut the skin at the seam.
      const mine = left(taken, id, kind, seam), yours = left(rest, id, kind, seam);
      for (const l of [mine, yours]) if (l.farMm > sizes.nearMm) throw stop('still-joined', 'What is inside this loop does not come free along it: it is joined to the rest beside the loop or somewhere else as well. Cut it there first, or draw the loop in the groove where the two meet.', near(l.at.filter((q) => awayFrom(seam, q) > sizes.nearMm)));
      // Nor is the piece only the layer under the lid, with what lies beyond the lid left on the rest: on a thin fin that is nowhere far from the seam.
      if (mine.lidMm2 > LID_SHARE * mine.faceMm2) throw stop('still-joined', 'What is inside this loop does not come free along it: the loop does not go all the way round it. Draw the loop on the skin all round the part.', near(mine.at));
      if (!(Math.abs(mine.faceMm2 - yours.faceMm2) <= 1e-3 * mine.faceMm2 + 1e-3)) throw stop('leaves-part', 'The face across this loop would come out of the part. Draw the loop where the part is solid all the way across.');
      if (!(Math.abs(home.volume - taken.volume() - rest.volume()) <= 1e-6 * home.volume + 1e-3)) throw stop('cut-failed', 'The two parts do not add up to the model. Draw the loop a little differently.');
      // The seam is the loop.
      let piece = read(taken, originalId);
      const off = seamOff(piece, seam, sizes.nearMm);
      if (off.far.length) throw stop('leaves-part', `The cut cannot follow this loop: it would meet the skin ${off.most.toFixed(1)} mm beside it. Draw the loop along the groove where the two meet, or where the part is thicker.`, near(off.far));
      const others = bodies.filter((b) => b !== home).map((b) => b.part);
      let body = read(rest, originalId), roomMm3 = 0, last: [Manifold, Manifold] = [taken, rest];
      const gates = checkCut(model, [piece, concat([body, ...others])], null, false), refused = (failed: readonly string[]): Stop => stop('cut-failed', `The cut did not pass its checks (${failed.join(', ')}). Draw the loop a little differently and try again.`);
      if (!gates.passed) throw stop('cut-failed', refusal(model, [piece, concat([body, ...others])], gates, 'Draw the loop a little differently and try again.').message);
      if (foot && shape && inner && innerH) {
        // The plug, on the one: from a hair inside it to its end. And its hole, in the other: wider and deeper, from well under the face.
        const s = shape.s, n = foot.B.length, pp: number[] = [], pt: number[] = [], spot = new Map<number, number>();
        for (let i = 0; i < n; i++) pp.push(...at(foot.B[i]![0], foot.B[i]![1], shape.hB[i]! - s * INTO_MM));
        for (let i = 0; i < n; i++) pp.push(...at(foot.B[i]![0], foot.B[i]![1], shape.hB[i]!));
        for (let i = 0; i < n; i++) pp.push(...at(shape.T[i]![0], shape.T[i]![1], shape.end));
        for (let t = 0; t < inner.tris.length; t += 3) for (const k of [0, 2, 1]) {
          const i = inner.tris[t + k]!;
          if (i < n) { pt.push(i); continue; }
          let to = spot.get(i);
          if (to === undefined) { spot.set(i, (to = pp.length / 3)); pp.push(...at(inner.a[i]!, inner.b[i]!, innerH(i) - s * INTO_MM)); }
          pt.push(to);
        }
        const wall = (tris: number[], low: number, high: number, m: number): void => { for (let i = 0; i < m; i++) { const j = (i + 1) % m; tris.push(low + i, low + j, high + j, low + i, high + j, high + i); } };
        const cap = (tris: number[], outline: readonly P2[], first: number, up: boolean): void => {
          const found = earcut(outline.flat());
          for (let t = 0; t < found.length; t += 3) {
            const [i, j, k] = [found[t]!, found[t + 1]!, found[t + 2]!], turn = (outline[j]![0] - outline[i]![0]) * (outline[k]![1] - outline[i]![1]) - (outline[k]![0] - outline[i]![0]) * (outline[j]![1] - outline[i]![1]);
            if (turn > 0 === up) tris.push(first + i, first + j, first + k);
            else tris.push(first + i, first + k, first + j);
          }
        };
        wall(pt, 0, n, n);
        wall(pt, n, 2 * n, n);
        cap(pt, shape.T, 2 * n, true);
        const plugSolid = solidOf(engine, own, pp, pt);
        // The tool for the hole is the wall of the hole itself, from under the lowest place of the face to its end: where it meets the
        // face it makes the mouth. A tool that began at a mouth worked out beforehand would stand wherever that was a little off.
        const hp: number[] = [], ht: number[] = [], floor = s * Math.min(...shape.hBh.map((q) => s * q), ...shape.hB.map((q) => s * q)) - s * HOLE_UNDER_MM, under = holeRing(shape, floor);
        for (let i = 0; i < n; i++) hp.push(...at(under[i]![0], under[i]![1], floor));
        for (let i = 0; i < n; i++) hp.push(...at(shape.Th[i]![0], shape.Th[i]![1], shape.endH));
        cap(ht, under, 0, false);
        wall(ht, 0, n, n);
        cap(ht, shape.Th, n, true);
        const holeSolid = solidOf(engine, own, hp, ht), [onto, into] = shape.on === 'part' ? [taken, rest] : [rest, taken];
        const grown = pieces(own(onto.add(plugSolid))).sort((a, b) => b.volume() - a.volume()), holed = pieces(own(into.subtract(holeSolid))).sort((a, b) => b.volume() - a.volume());
        const thin = (): Stop => new Stop({ code: 'thin-wall', message: 'The hole for this plug would come out of the part, or cut it in two. Make the plug smaller.', stretch: null, fits: null });
        if (grown.some((q, i) => i > 0 && q.volume() > CRUMB_MM3) || !holed.length || holed.some((q, i) => i > 0 && q.volume() > SPECK_MM3)) throw thin();
        last = shape.on === 'part' ? [grown[0]!, holed[0]!] : [holed[0]!, grown[0]!];
        [piece, body] = [read(last[0], originalId), read(last[1], originalId)];
        roomMm3 = home.volume - last[0].volume() - last[1].volume();
        // The same checks again on what is handed back: the skin is all there and nothing crosses. Only the volume is less, by the room.
        if (!(roomMm3 >= -1e-3 && roomMm3 <= holeSolid.volume())) throw thin();
        const wrong = checkCut(model, [piece, concat([body, ...others])], null, false).failed.filter((q) => q !== 'volume');
        if (wrong.includes('skin')) throw thin();
        if (wrong.length) throw refused(wrong);
      }
      // The part goes on along the way: moved a little, and by the height of its plug, it goes into nothing of the body.
      if (shape) {
        for (const by of [0.5, shape.plugMm + sizes.endGapMm]) {
          const moved = own(last[0].translate(d.map((q) => q * by) as Vec3)), into = own(moved.intersect(last[1])).volume();
          if (into > sizes.clearShare * by * w.areaMm2) throw stop('no-clear-way', 'With this plug the part could not be put on: it catches on the body on its way. Cut it without a plug, or draw the loop where the part stands free.');
        }
      }
      const source = model.source, part = (m: Local, side: 1 | -1): LoopPlugPart => ({ mesh: { ...m, source: m.source.map((q) => (q < 0 ? -1 : source[q]!)) }, volumeMm3: volume(m), side });
      const side = shape ? preview.sides[shape.on] : preview.sides.body;
      return { ok: true, parts: [part(piece, 1), part(concat([body, ...others]), -1)], way: d, on: shape ? shape.on : null, flat: plan.flat, plane: plan.plane, down: side.part ? side.part.down : (d.map((q) => -q) as Vec3), seamOffMm: off.most, stepMm2: mine.stepMm2 + yours.stepMm2, stepMm: Math.max(mine.farMm, yours.farMm), rimMm: w.plane ? null : w.rimMm, roomMm3, gates, preview };
    });
  } catch (e) {
    return failed(e);
  }
}

/** How far the seam of a part, where its cut face meets its skin, lies from the loop at most, and the places where that is further than `nearMm`. */
function seamOff({ positions: p, indices: x, source }: Local, loop: readonly Vec3[], nearMm: number): { most: number; far: Vec3[] } {
  const skin = new Uint8Array(p.length / 3), seen = new Uint8Array(p.length / 3), far: Vec3[] = [];
  for (let t = 0; t < source.length; t++) if (source[t]! >= 0) for (let k = 0; k < 3; k++) skin[x[3 * t + k]!] = 1;
  let most = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t]! >= 0) continue;
    for (let k = 0; k < 3; k++) {
      const vtx = x[3 * t + k]!;
      if (!skin[vtx] || seen[vtx]) continue;
      seen[vtx] = 1;
      const q: Vec3 = [p[3 * vtx]!, p[3 * vtx + 1]!, p[3 * vtx + 2]!], l = awayFrom(loop, q);
      most = Math.max(most, l);
      if (l > nearMm) far.push(q);
    }
  }
  return { most, far };
}

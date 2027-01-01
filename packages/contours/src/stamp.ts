/**
 * Debossing stamp as one closed shell of exact planar faces (GEOMETRY_SPECIFICATIONS §3, §6).
 *
 * In print orientation: the backing sits on the plate (z = 0 … backing), the raised detail points
 * up (backing … backing + detail). The detail is the artwork mirrored about the Y axis, so the
 * imprint in the dough reads like the artwork. The backing outline follows the silhouette at a
 * clearance; its top face is the backing outline with every detail base cut out, so detail walls
 * and backing share edges exactly and no boolean operation is needed. A handle recess is cut into
 * the bottom face where the stamp is pressed hardest.
 *
 * Every face is returned counter-clockwise seen from outside the solid (holes the other way).
 */
import { bounds, difference, fillPockets, intersection, mapRegions, offset, regionArea, regionBounds, simplify, totalArea, union } from './clip';
import { backingDefaults, stampDefaults } from '@charm-studio/defaults';
import { bridgePoints, joinTouching } from './seams';
import { soundOutlines } from './sound';
import { connectBacking, fitBacking, type BackingSpec } from './backing';
import { boundaryGrid, crossingPoints, possibleCrossings, draftInfluenceMm, draftProfile, draftRegion, pocketProfile, type DraftResult } from './draft';
import type { Bounds2, Issue, Region, Ring, Vec2 } from './types';

export type P3 = [number, number, number];
export interface PolyFace {
  outer: P3[];
  holes: P3[][];
}

export interface RecessSpec {
  circular?: boolean;
  widthMm: number;
  lengthMm: number;
  depthMm: number;
  /** Minimum backing material around the recess (mm). */
  marginMm: number;
  /** Walls rise straight this far from the rear face, then lean in at chamferDeg to the ceiling (absent/0 = vertical). */
  straightMm?: number;
  chamferDeg?: number;
  /** Tapered locating pin in the centre, from the ceiling (root) to flush with the rear face (tip). */
  pin?: { chamferMm?: number; rootDiameterMm: number; tipDiameterMm: number } | null;
}

/** How far each recess wall leans in between the rear face and the ceiling (mm). */
export function recessInset(r: RecessSpec): number {
  const deg = r.chamferDeg ?? 0;
  return deg > 0 ? Math.max(0, r.depthMm - (r.straightMm ?? r.depthMm)) / Math.tan((deg * Math.PI) / 180) : 0;
}

/** Circle ring (counter-clockwise) with n segments. */
function circleRing(c: Vec2, r: number, n: number): Ring {
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]);
  }
  return out;
}

/** Facets of the locating pin (a full circle within 0.005 mm). */
const PIN_SEGMENTS = 64;

/** Arc tolerance of an even foot's fillet (mm): steps of about 18°, which are shaded as one round and not drawn as edges. */
const EVEN_ARC = 0.008;

export interface StampParams {
  /** Debossing: raised detail. Embossing: detail engraved into the stamp face. */
  mode?: 'deboss' | 'emboss';
  backingMm: number;
  /** Raised detail height (deboss) or engraving depth (emboss). */
  detailMm: number;
  draftDeg: number;
  /** Root fillet (deboss) or engraving floor fillet (emboss) radius; 0 = none. Clamped locally where neighbours leave no room. */
  filletMm: number;
  /** Backing edge distance beyond the widest detail base (mm). */
  backingClearanceMm: number;
  /** Mirror the artwork so the imprint reads correctly (stamp-facing orientation). */
  mirror: boolean;
  recess: RecessSpec | null;
  /** Fillet and corner arc tolerances (mm), and the least gap kept between neighbouring flares. */
  arcTolMm?: number;
  fanTolMm?: number;
  gapMarginMm?: number;
  /** Raised detail: walls that meet in a corner run into one crease at the foot (W-64). Off in designs made before. */
  evenFoot?: boolean;
  /** With `evenFoot`: where there is little room, the rounding at the foot is smaller instead of cut off. */
  roundFoot?: boolean;
  /** Embossing: least stamp material kept between neighbouring engravings at the face (mm). */
  minFaceWallMm?: number;
  /** Embossing: least material between an engraving and the rear face or recess (mm). */
  minRemainingMm?: number;
  /** User-placed recess (stamp coordinates, after mirroring); automatic placement when absent. */
  recessPose?: RecessPose | null;
  /** A mount the backing must hold that the 2D stamp does not cut (the V6.1 TwistLock recess is cut in 3D).
   *  Used only when recess is null: the backing grows for it exactly as it does for a recess. */
  mount?: RecessSpec | null;
  /** Backing shape (spec §13); absent or 'auto' = follows the design. */
  backingShape?: BackingSpec | null;
  /** Holes of the design go through the backing too, as in sets older than the current standards. Off: the backing is filled. */
  openPlate?: boolean;
  /**
   * Per-detail heights (raised height or engraving depth, mm), aligned with the detail regions
   * passed in. Absent: every detail uses `detailMm`. Overlapping details of different heights are
   * refused (an error issue), never merged.
   */
  detailHeights?: readonly number[] | null;
}

/** @deprecated name kept for the debossing-only callers. */
export type DebossParams = StampParams;

export interface RecessPose {
  center: Vec2;
  angleDeg: number;
}

export interface StampSolidFaces {
  faces: PolyFace[];
}

export interface DebossResult {
  /** One closed shell per backing piece (usually one). */
  solids: StampSolidFaces[];
  /** Backing outline(s) in print coordinates. */
  backing: Region[];
  /** The artwork as placed on the stamp (raised tops or engraving floors), mirrored when `mirror` is set. */
  detailTop: Region[];
  recess: RecessPose | null;
  sizeMm: { width: number; depth: number; height: number };
  /** Embossing: least material between an engraving and the rear face or recess (mm), measured on the geometry. */
  minRemainingMm?: number;
  /** Fraction of detail corners whose draft or fillet was reduced to keep features apart. */
  clampedFraction: number;
  /** Details whose whole draft had to be reduced (index → scale 0..1). */
  reducedDraft: { index: number; scale: number }[];
  issues: Issue[];
}

const at = (r: Ring, z: number): P3[] => r.map(([x, y]) => [x, y, z]);
const rev = <T>(r: T[]): T[] => [...r].reverse();

/** Even-odd point in ring. */
export function pointInRing(p: Vec2, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!, [xj, yj] = r[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const absArea = (r: Ring) => Math.abs(regionArea({ outer: r, holes: [] }));

/** Area-weighted centroid of regions (holes subtracted). */
export function centroid(rs: Region[]): Vec2 | null {
  let a = 0, cx = 0, cy = 0;
  for (const g of rs)
    for (const r of [g.outer, ...g.holes])
      for (let i = 0; i < r.length; i++) {
        const [x0, y0] = r[i]!, [x1, y1] = r[(i + 1) % r.length]!;
        const c = x0 * y1 - x1 * y0;
        a += c;
        cx += (x0 + x1) * c;
        cy += (y0 + y1) * c;
      }
  if (Math.abs(a) < 1e-12) return null;
  return [cx / (3 * a), cy / (3 * a)];
}

/**
 * Pressing balance point (V6.1 standard, "Handle placement"): the area centroid of the stamp face
 * that touches the dough, in stamp coordinates. Pressed there, a rigid stamp loads its whole face
 * evenly. Debossing: the raised tops (the artwork). Embossing: the flat face around the
 * engravings (the backing minus the artwork). Falls back to the backing centroid.
 * `detail` is already mirrored and merged, as in the stamp.
 */
function balanceOf(detail: Region[], backing: Region[], mode: StampParams['mode']): Vec2 | null {
  const face = mode === 'emboss' ? difference(backing, detail) : detail;
  return (face.length ? centroid(face) : null) ?? centroid(backing);
}

/** The pressing balance point of a stamp (stamp coordinates) for artwork as stored (unmirrored). */
export function balancePoint(detailIn: Region[], backing: Region[], p: Pick<StampParams, 'mirror' | 'mode'>): Vec2 | null {
  const detail = mergeOverlaps(p.mirror ? mapRegions(detailIn, ([x, y]) => [-x, y], true) : detailIn);
  return balanceOf(detail, backing, p.mode);
}

/** A circular mount centred on the balance point fits (margin included). */
function mountFitsAtBalance(detail: Region[], backing: Region[], mode: StampParams['mode'], mount: RecessSpec): boolean {
  const c = balanceOf(detail, backing, mode);
  return !!c && recessFits(backing, { center: c, angleDeg: 0 }, mount);
}

/** Round pad holding the recess or mount plus margin at a centre (rounded so it prints without sharp corners). */
function recessPad(room: RecessSpec, center: Vec2): Region[] {
  const sq = room.circular
    ? circleRing(center, (room.widthMm / 2 + room.marginMm) / Math.cos(Math.PI / 128), 128)
    : recessRing({ center, angleDeg: 0 }, room.widthMm + 2 * room.marginMm, room.lengthMm + 2 * room.marginMm);
  return offset([{ outer: sq, holes: [] }], backingDefaults.recessPadRoundMm, 0.005);
}

/** Square (or rectangle) ring centred at c, rotated by angleDeg, counter-clockwise. */
export function recessRing(pose: RecessPose, w: number, l: number): Ring {
  const a = (pose.angleDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([x, y]) => [pose.center[0] + x! * c - y! * s, pose.center[1] + x! * s + y! * c] as Vec2);
}

/** How far the recess search's stand-in outline may stray from the backing (mm); only affects speed. */
const RECESS_FILTER_SIMPLIFY_MM = 0.05;

/**
 * Handle recess pose (§6): start from the blend of the contact centroid and the backing centroid
 * and search outward (and over rotations 0–75°) for the nearest pose where the recess plus margin
 * lies inside the backing. Null when it fits nowhere.
 */
export function placeRecess(backing: Region[], contact: Region[], spec: RecessSpec): RecessPose | null {
  const cb = centroid(backing);
  if (!cb) return null;
  const cc = centroid(contact) ?? cb;
  const start: Vec2 = [(cb[0] + cc[0]) / 2, (cb[1] + cc[1]) / 2];
  const fits = (pose: RecessPose) => recessFits(backing, pose, spec);
  // Every centre that works lies in the backing shrunk by the square's inner radius (the square
  // holds that disc); every centre in the backing shrunk by its outer radius works at any angle.
  // The exact (clipping) test only runs in between. Without this, a design with no room at all
  // (thin script text) tested ~190,000 poses before giving up (regression: 60 s timeouts).
  const W = spec.widthMm + 2 * spec.marginMm, L = spec.lengthMm + 2 * spec.marginMm;
  // Coarse arcs are fine here: the slack covers their deviation, and the exact test decides.
  const arc = 0.05, slack = arc + 0.01;
  // The two filters shrink a few-point stand-in for the backing instead of the backing itself (1.1.5:
  // a script name's backing has thousands of points, and shrinking it twice took two thirds of the
  // stamp's time). `outer` always contains the backing and `inner` always lies inside it, whatever
  // the simplification did, so `possible` can only grow and `certain` only shrink: no pose that fits
  // is skipped, no pose that does not fit is accepted, and the search returns the same pose.
  const coarse = simplify(backing, RECESS_FILTER_SIMPLIFY_MM);
  const outer = union(offset(coarse, 2 * RECESS_FILTER_SIMPLIFY_MM, arc), backing);
  const inner = intersection(offset(coarse, -2 * RECESS_FILTER_SIMPLIFY_MM, arc), backing);
  const possible = offset(outer, -(Math.min(W, L) / 2 - slack), arc);
  if (!possible.length) return null;
  const certain = offset(inner, -(Math.hypot(W, L) / 2 + slack), arc);
  const inside = (rs: Region[], c: Vec2) => rs.some((g) => pointInRing(c, g.outer) && !g.holes.some((h) => pointInRing(c, h)));
  // Only rings that can reach the possible area are searched.
  const pb = bounds(possible)!;
  const far = Math.max(...[pb.min, pb.max, [pb.min[0], pb.max[1]], [pb.max[0], pb.min[1]]].map((q) => Math.hypot(q[0]! - start[0], q[1]! - start[1])));
  const near = start[0] >= pb.min[0] && start[0] <= pb.max[0] && start[1] >= pb.min[1] && start[1] <= pb.max[1] ? 0 : Math.hypot(Math.max(pb.min[0] - start[0], 0, start[0] - pb.max[0]), Math.max(pb.min[1] - start[1], 0, start[1] - pb.max[1]));
  const step = 0.5;
  for (let r = Math.floor(near / step) * step; r <= far + step; r += step) {
    const n = r === 0 ? 1 : Math.max(8, Math.ceil((2 * Math.PI * r) / step));
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n;
      const center: Vec2 = [start[0] + r * Math.cos(t), start[1] + r * Math.sin(t)];
      if (!inside(possible, center)) continue;
      if (inside(certain, center)) return { center, angleDeg: 0 };
      for (const angleDeg of spec.circular ? [0] : [0, 15, 30, 45, 60, 75]) {
        const pose = { center, angleDeg };
        if (fits(pose)) return pose;
      }
    }
  }
  return null;
}

/** True when the recess plus its margin lies inside the backing. */
export function recessFits(backing: Region[], pose: RecessPose, spec: RecessSpec): boolean {
  const sq = spec.circular
    ? circleRing(pose.center, (spec.widthMm / 2 + spec.marginMm) / Math.cos(Math.PI / 128), 128)
    : recessRing(pose, spec.widthMm + 2 * spec.marginMm, spec.lengthMm + 2 * spec.marginMm);
  // Inside means nothing of the square is left after removing the backing (1e-6 mm² slack for rounding).
  return difference([{ outer: sq, holes: [] }], backing).reduce((a, g) => a + Math.abs(regionArea(g)), 0) < 1e-6;
}

/**
 * The stamp's backing outline in stamp coordinates (mirrored like the detail): the silhouette
 * and the detail grown by the detail's full outward flare plus the edge clearance. Cheap (2D
 * only); the cutter is fitted around it.
 */
/** Merge regions that overlap or touch (a piece that was cut); other artwork is returned unchanged. */
export function mergeOverlaps(rs: Region[]): Region[] {
  return bridgePoints(joinTouching(rs));
}

/** An overlap this thin is rounding along a shared edge, not two pieces on top of each other. */
const SEAM_MM = 0.005;
/** What stepping back leaves of a piece below this (mm²) is smaller than one dot of a 0.2 mm nozzle. */
const CRUMB_MM2 = 0.04;

/**
 * Where pieces of different depths touch, the shallower one steps back by the standard's gap, so
 * every piece has its own walls. Pieces further apart than that gap are returned as they are.
 * Keep the trimmed pieces for diagnostics, including when the draft is reused.
 */
type Losses = { lost: { region: Region; level: number }[]; split: Vec2[]; opened: Vec2[] };
function stepBack(byHeight: Map<number, Region[]>): Losses {
  const order = [...byHeight.keys()].sort((a, b) => b - a), lost: Losses['lost'] = [], split: Vec2[] = [], opened: Vec2[] = [];
  for (let i = 1; i < order.length; i++) {
    const deeper = offset(order.slice(0, i).flatMap((h) => byHeight.get(h)!), stampDefaults.depthStepGapMm);
    byHeight.set(order[i]!, byHeight.get(order[i]!)!.flatMap((g) => {
      if (totalArea(intersection([g], deeper)) <= 1e-6) return [g];
      const left = difference([g], deeper).filter((x) => regionArea(x) > CRUMB_MM2);
      const b = regionBounds(g);
      const center: Vec2 = [(b.min[0]+b.max[0])/2, (b.min[1]+b.max[1])/2];
      if (!left.length) lost.push({ region: g, level: [...byHeight.keys()].indexOf(order[i]!) });
      if (left.length > 1) split.push(center);
      if (left.length && left.reduce((count, r) => count + r.holes.length, 0) < g.holes.length) opened.push(center);
      return left;
    }));
    byHeight.set(order[i]!, bridgePoints(byHeight.get(order[i]!)!));
  }
  return { lost, split, opened };
}

export function stampBacking(detailIn: Region[], silhouetteIn: Region[], p: StampParams): Region[] {
  return stampBackingFit(detailIn, silhouetteIn, p).backing;
}

export interface StampBackingResult {
  /** Finished face for a single depth, already needed to size the plate. */
  mergedDetail: Region[];
  backing: Region[];
  widthMm: number;
  heightMm: number;
  /** Shaped backings: the smallest size of that shape that holds the design. */
  minWidthMm: number | null;
  minHeightMm: number | null;
  /** Open space of the design that the plate covers, since its edge closes the neck in front of it, and its area (mm²). */
  closed: Region[];
  closedMm2: number;
  /** Openings drawn in the design that the plate covers, as the standard asks. The cookie has none there either: nothing cuts them out. */
  openings: number;
  issues: Issue[];
}

/**
 * The stamp settings the backing outline depends on: everything except the face-wall and
 * remaining-thickness checks and the recess's wall profile and pin (review 2026-12-11). Keys the
 * backing cache here and the cache of cutters that follow a stamp, so edits that cannot change the
 * backing do not rebuild it or the cutter. Keep in step with computeBackingFit and placeRecess.
 */
type RoomSpec = Pick<RecessSpec, 'circular' | 'widthMm' | 'lengthMm' | 'depthMm' | 'marginMm'>;
const roomOf = (r: RecessSpec | null | undefined): RoomSpec | null =>
  r ? { circular: r.circular ?? false, widthMm: r.widthMm, lengthMm: r.lengthMm, depthMm: r.depthMm, marginMm: r.marginMm } : null;

export function backingInputs(p: StampParams): Omit<StampParams, 'minFaceWallMm' | 'minRemainingMm' | 'recess' | 'mount'> & { recess: RoomSpec | null; mount: RoomSpec | null } {
  const { minFaceWallMm: _w, minRemainingMm: _r, recess, mount, ...rest } = p;
  return { ...rest, recess: roomOf(recess), mount: roomOf(mount) };
}

/**
 * Results by input identity: a stamp and the cutter that follows it ask for the same backing in
 * one evaluation (the cutter took as long as the stamp's own 2D work). Inputs are never mutated.
 */
const backingCache = new WeakMap<Region[], WeakMap<Region[], Map<string, StampBackingResult>>>();

/** The backing outline and how it was sized (auto contour, or a fitted / manual shape). */
export function stampBackingFit(detailIn: Region[], silhouetteIn: Region[], p: StampParams): StampBackingResult {
  let bySil = backingCache.get(detailIn);
  if (!bySil) backingCache.set(detailIn, (bySil = new WeakMap()));
  let byParams = bySil.get(silhouetteIn);
  if (!byParams) bySil.set(silhouetteIn, (byParams = new Map()));
  const key = JSON.stringify(backingInputs(p));
  const hit = byParams.get(key);
  if (hit) return { ...hit, issues: [...hit.issues] };
  const r = computeBackingFit(detailIn, silhouetteIn, p);
  if (byParams.size > 8) byParams.clear();
  byParams.set(key, r);
  return { ...r, issues: [...r.issues] };
}

/** How far the backing's edge lies outside the design: the tallest detail's root flare and the edge clearance. */
export function backingMarginMm(p: StampParams): number {
  const hMax = p.detailHeights?.length ? Math.max(...p.detailHeights) : p.detailMm;
  const levels = p.mode === 'emboss' ? pocketProfile(hMax, p.draftDeg, p.filletMm, p.arcTolMm ?? 0.02) : draftProfile(hMax, p.draftDeg, p.filletMm, p.arcTolMm ?? 0.02);
  return levels[levels.length - 1]!.s + p.backingClearanceMm;
}

function computeBackingFit(detailIn: Region[], silhouetteIn: Region[], p: StampParams): StampBackingResult {
  const mirror = (rs: Region[]) => (p.mirror ? mapRegions(rs, ([x, y]) => [-x, y], true) : rs);
  // Overlapping artwork shapes (a cross drawn as two bars) are merged first: drafting each one
  // separately against an overlapping neighbour never finished.
  const detail = mergeOverlaps(mirror(soundOutlines(detailIn).regions));
  // The area the backing must cover: the design grown by the detail's full flare and the edge clearance.
  const design = union(mirror(soundOutlines(silhouetteIn).regions), detail);
  const need = offset(design, backingMarginMm(p), 0.005);
  if (!need.length) throw new Error('The artwork is empty: there is nothing to make a stamp from.');
  const issues: Issue[] = [];
  const shape = p.backingShape;
  // What the backing must make room for: the 2D recess, else a mount cut later in 3D.
  const room = p.recess ?? p.mount ?? null;
  let backing: Region[];
  let minW: number | null = null, minH: number | null = null, closed: Region[] = [], openings = 0;
  if (!shape || shape.shape === 'auto') {
    // One connected piece: separate words or details are bridged.
    const c = connectBacking(need);
    if (c.bridgedMm > 0)
      issues.push({ severity: 'info', code: 'backing-bridged', message: `Separate parts of the design were joined into one backing (gaps bridged with a ${c.bridgedMm.toFixed(1)} mm closing).` });
    // A bay sealed by the backing margin must not leave a hole in the plate.
    // Neither do holes of the design (standard R23.5, section 2: fill internal voids in the backing): the
    // holes of an O or a B go down to the plate and not through it. Older sets keep theirs, with their islands.
    const drawn = design.flatMap((g) => g.holes);
    closed = need.flatMap((g) => g.holes).filter((h) => !drawn.some((r) => pointInRing(h[0]!, r))).map((h) => ({ outer: [...h].reverse(), holes: [] }));
    const open = drawn.length ? c.backing.map((g) => ({ outer: g.outer, holes: g.holes.filter((h) => drawn.some((r) => pointInRing(h[0]!, r))) })) : [];
    backing = p.openPlate && drawn.length ? open : fillPockets(c.backing);
    if (!p.openPlate) openings = open.reduce((n, g) => n + g.holes.length, 0);
    // Pockets enclosed between a pad and the design (a C-shaped design around the pad) are filled:
    // holes the backing did not have before would leave thin, useless rims.
    const before = backing;
    const isOld = (h: Ring) => before.some((g) => g.holes.some((o) => pointInRing(o[0]!, h) || pointInRing(h[0]!, o)));
    const addPad = (center: Vec2) => {
      backing = connectBacking(union(backing, recessPad(room!, center))).backing.map((g) => ({ outer: g.outer, holes: g.holes.filter(h => {
        if (isOld(h)) return true;
        closed.push({ outer: [...h].reverse(), holes: [] });
        return false;
      }) }));
    };
    let grown = false;
    if (p.mount && !p.recess && p.mount.depthMm < p.backingMm) {
      // V6.1 (Handle placement): the mount stays on the pressing balance point and the backing grows
      // around it. Embossing moves the balance point a little as the face grows, so repeat until it settles.
      for (let i = 0; i < 8 && !mountFitsAtBalance(detail, backing, p.mode, p.mount); i++) {
        const c = balanceOf(detail, backing, p.mode);
        if (!c) break;
        addPad(c);
        grown = true;
      }
    } else if (room && !p.recessPose && room.depthMm < p.backingMm) {
      // Spec §9.3: an irregular (design-following) backing is expanded where needed so the handle
      // recess fits. A pad of recess + margin is added at the pressing centre the placement search
      // starts from; the design itself is never moved or scaled.
      const contact = detail.length ? detail : backing;
      if (!placeRecess(backing, contact, room)) {
        const cb = centroid(backing)!;
        const cc = centroid(contact) ?? cb;
        addPad([(cb[0] + cc[0]) / 2, (cb[1] + cc[1]) / 2]);
        grown = true;
      }
    }
    if (grown)
      issues.push({
        severity: 'info',
        code: 'backing-grown-for-recess',
        message: room!.circular
          ? `The backing was widened under the handle mount so the Ø${room!.widthMm} mm handle fits with a ${room!.marginMm} mm margin on the pressing balance point.`
          : `The backing was widened under the handle recess so the ${room!.widthMm} × ${room!.lengthMm} mm recess fits with a ${room!.marginMm} mm margin.`,
      });
  } else {
    const recessAccept = p.mount && !p.recess
      ? (bk: Region[]) => mountFitsAtBalance(detail, bk, p.mode, p.mount!)
      : room && !p.recessPose ? (bk: Region[]) => placeRecess(bk, detail.length ? detail : bk, room) !== null : undefined;
    const fit = fitBacking(need, shape, recessAccept);
    backing = fit.backing;
    minW = fit.minWidthMm;
    minH = fit.minHeightMm;
    issues.push(...fit.issues);
  }
  // Simplified within 1 µm: the backing edge is not a critical dimension, and fewer points keep the face count practical.
  backing = simplify(backing, 0.001);
  const b = bounds(backing)!;
  return { mergedDetail: detail, backing, widthMm: b.max[0] - b.min[0], heightMm: b.max[1] - b.min[1], minWidthMm: minW, minHeightMm: minH, closed, closedMm2: totalArea(closed), openings, issues };
}

/** Index of the smallest ring (among `rings`) containing p, or -1. */
function innermost(p: Vec2, rings: { ring: Ring; area: number }[]): number {
  let best = -1;
  rings.forEach((r, i) => {
    if (pointInRing(p, r.ring) && (best < 0 || r.area < rings[best]!.area)) best = i;
  });
  return best;
}

/**
 * Drafted walls kept between builds. A piece's draft depends only on its own outline, its height
 * profile, its margin and the other details within its reach (`draftInfluenceMm`), so the key is
 * those and nothing else: changing one piece's height or position redrafts that piece and its
 * near neighbours, not the whole design.
 */
interface DraftCache {
  // Only the previous assembly is retained. Shared faces (perforated top and
  // floors inside holes) depend on nesting, so they are always joined afresh.
  body?: { key: string; blocks: PolyFace[][] };
  relief?: Map<DraftResult, PolyFace[]>;
  stepped?: { key: string; groups: Region[][]; losses: Losses };
  pieces: Map<string, DraftResult>;
  shared?: string;
  /**
   * The last draft of each outline, profile and margin, whatever its neighbours were, with those
   * neighbours' keys and every outline's box: a piece whose neighbour moved redrafts only the
   * flare points that neighbour can reach (`DraftReuse`).
   */
  last?: Map<string, { near: string[]; result: DraftResult }>;
  boxes?: Map<string, { min: [number, number]; max: [number, number] }>;
}

/** 53-bit string hash (cyrb53): keys stay short; a collision needs ~2^26 distinct outlines. */
function hash53(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Self intersections of a draft never depend on the group it is joined to.
// An enclosing frame can occur in dozens of groups in the same edit.
const selfCrossings = new WeakMap<DraftResult, Set<string>>();

function contactFace(detailIn: Region[], p: StampParams, cache?: DraftCache, preview = false) {
  const issues: Issue[] = [];
  const mirror = (rs: Region[]) => (p.mirror ? mapRegions(rs, ([x, y]) => [-x, y], true) : rs);
  // Overlapping artwork shapes (a cross drawn as two bars) are merged first: drafting each one
  // separately against an overlapping neighbour never finished.
  const hs = p.detailHeights;
  if (hs && hs.length !== detailIn.length) throw new Error(`Expected ${detailIn.length} detail heights, got ${hs.length}.`);
  if (hs && hs.some((h) => !(Number.isFinite(h) && h > 0))) throw new Error('Detail heights must be positive.');
  // An outline that runs over itself is made clean first, or its rounding becomes a wider crown.
  const sound = soundOutlines(detailIn), mirrored = mirror(sound.regions);
  const onStamp = ([x, y]: Vec2): Vec2 => [p.mirror ? -x : x, y];
  const near = (places: Vec2[]) => `(${places[0]![0].toFixed(1)}, ${places[0]![1].toFixed(1)}) mm`;
  if (sound.crossed.length)
    issues.push({ severity: 'warning', code: 'outline-crosses', at: sound.crossed.map(onStamp), message: `An outline of the picture crosses itself near ${near(sound.crossed)}. Everything it goes round is raised. Look whether the picture is as you want it.` });
  // Overlaps merge only among details of the same height; each height keeps its own regions.
  const byHeight = new Map<number, Region[]>();
  mirrored.forEach((g, i) => {
    const h = hs ? hs[sound.of[i]!]! : p.detailMm;
    byHeight.set(h, [...(byHeight.get(h) ?? []), g]);
  });
  const involved = (area: Region, depths: number[]) => [...new Set(mirrored.flatMap((g, i) => {
    const index = sound.of[i]!;
    return hs && depths.includes(hs[index]!) && totalArea(intersection([g], [area])) > 1e-6 ? [index] : [];
  }))];
  if (!preview && byHeight.size > 1) {
    const sets = [...byHeight.values()], depths = [...byHeight.keys()];
    for (let a = 0; a < sets.length; a++)
      for (let b = a + 1; b < sets.length; b++)
        for (const g of intersection(sets[a]!, sets[b]!)) {
          if (Math.abs(regionArea(g)) <= 1e-6 || !offset([g], -SEAM_MM).length) continue;
          // Say where, in the design's own (unmirrored) coordinates, so the pieces can be found.
          const bb = regionBounds(g);
          const x = (bb.min[0] + bb.max[0]) / 2, y = (bb.min[1] + bb.max[1]) / 2;
          const at = `(${(p.mirror ? -x : x).toFixed(1)}, ${y.toFixed(1)}) mm`;
          issues.push({ severity: 'error', code: 'height-overlap', pieces: involved(g, [depths[a]!, depths[b]!]), message: `Artwork pieces with different heights (${[...byHeight.keys()][a]} and ${[...byHeight.keys()][b]} mm) overlap near ${at}. Move them apart or give them the same height.` });
          break;
        }
  }
  // Planar step-back depends on height ordering, not the actual Z values.
  // Keep insertion order for face numbering and run overlap diagnostics above every time.
  const levels = [...byHeight.keys()];
  const order = levels.map((_, i) => i).sort((a, b) => levels[b]! - levels[a]!);
  const stepKey = cache ? JSON.stringify([order, [...byHeight.values()]]) : '';
  let losses: Losses = { lost: [], split: [], opened: [] };
  if (cache?.stepped?.key === stepKey) {
    losses = cache.stepped.losses;
    const groups = cache.stepped.groups;
    levels.forEach((h, i) => byHeight.set(h, groups[i]!));
  } else {
    for (const [h, rs] of byHeight) byHeight.set(h, mergeOverlaps(rs));
    if (byHeight.size > 1) losses = stepBack(byHeight);
    if (cache) cache.stepped = { key: stepKey, groups: [...byHeight.values()], losses };
  }
  const { lost, split, opened } = losses;
  if (split.length) issues.push({ severity: 'warning', code: 'detail-split', at: split, message: 'A piece of the picture breaks apart where another piece comes too close. Move them apart.' });
  if (opened.length) issues.push({ severity: 'warning', code: 'detail-opening', at: opened, message: 'A hole in the picture loses its outline where another piece comes too close. Move them apart.' });
  if (!preview) for (const { region: g, level } of lost) {
    const b = regionBounds(g);
    const center: Vec2 = [(b.min[0]+b.max[0])/2, (b.min[1]+b.max[1])/2];
    const height = levels[level]!;
    const own = involved(g, [height]);
    const neighbors = mirrored.flatMap((r,i) => {
      const index = sound.of[i]!;
      return hs![index]! > height && totalArea(intersection([g], offset([r], stampDefaults.depthStepGapMm))) > 1e-6 ? [index] : [];
    });
    issues.push({ severity: 'warning', code: 'detail-lost', at: [center], pieces: [...new Set([...own, ...neighbors])],
      message: `A small piece is left out near ${near([onStamp(center)])}. Move the pieces apart or give them the same depth.` });
  }
  const detail: Region[] = [], heights: number[] = [];
  for (const [h, rs] of byHeight) for (const g of rs) { detail.push(g); heights.push(h); }
  return { detail, heights, issues };
}

/** Same crowns and engraving floors as the solid, without drafting any walls. */
export function stampContact(detailIn: Region[], p: StampParams, fit: StampBackingResult): Region[] {
  return new Set(p.detailHeights).size > 1 ? contactFace(detailIn, p, undefined, true).detail : fit.mergedDetail;
}

export function debossStamp(detailIn: Region[], silhouetteIn: Region[], p: StampParams, cache?: DraftCache): DebossResult {
  const emboss = p.mode === 'emboss';
  const { detail, heights, issues } = contactFace(detailIn, p, cache);
  const B = p.backingMm, H = heights.length ? Math.max(...heights) : p.detailMm;
  if (emboss && H >= B) throw new Error(`The engraving depth (${H} mm) must be less than the backing thickness (${B} mm).`);
  const profile = (h: number) => (emboss ? pocketProfile(h, p.draftDeg, p.filletMm, p.arcTolMm ?? 0.02) : draftProfile(h, p.draftDeg, p.filletMm, p.arcTolMm ?? (p.evenFoot ? EVEN_ARC : 0.02)));
  const profiles = new Map([...new Set(heights)].map((h) => [h, profile(h)] as const));
  const levelsOf = (i: number) => profiles.get(heights[i]!)!;
  /** Wall heights are relative to the backing top: up for raised detail, down for engravings. */
  const zAbs = (z: number) => (emboss ? B - z : B + z);
  const zArtOf = (i: number) => zAbs(heights[i]!);
  const fitted = stampBackingFit(detailIn, silhouetteIn, p);
  const backing = fitted.backing;
  issues.push(...fitted.issues);
  // A backing too small for the design is never built with the design hanging over its edge.
  if (issues.some((i) => i.severity === 'error'))
    return { solids: [], backing, detailTop: detail, recess: null, sizeMm: { width: fitted.widthMm, depth: fitted.heightMm, height: B }, clampedFraction: 0, reducedDraft: [], issues };

  // Detail walls.
  const grid = boundaryGrid(detail);
  // Each flare point stays nearer its own detail than any other by the margin, which keeps
  // neighbouring flares about one margin apart. Embossing keeps a real wall of stamp material
  // between engravings, so its margin is that wall.
  const opts = { fanTolMm: p.fanTolMm ?? 0.005, gapMarginMm: p.gapMarginMm ?? (emboss ? (p.minFaceWallMm ?? 0.6) : 0.05), evenFoot: !emboss && !!p.evenFoot, roundFoot: !!p.roundFoot };
  const margin = detail.map(() => opts.gapMarginMm);
  // Cache keys (see DraftCache): own outline, profile, margin, and the outlines within reach.
  const shapeKey = cache ? detail.map((g) => hash53(JSON.stringify(g))) : [];
  const box = cache ? detail.map((g) => regionBounds(g)) : [];
  const next = new Map<string, DraftResult>();
  // Which outlines come within `r` of piece i's own outline: cells of size r that each boundary
  // touches (a superset: two points within r are at most one cell apart in each axis).
  const cellsNear = (i: number, r: number): Set<number> => {
    const out = new Set<number>();
    const K = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);
    for (const ring of [detail[i]!.outer, ...detail[i]!.holes])
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k]!, b = ring[(k + 1) % ring.length]!;
        for (let x = Math.floor(Math.min(a[0], b[0]) / r) - 1; x <= Math.floor(Math.max(a[0], b[0]) / r) + 1; x++)
          for (let y = Math.floor(Math.min(a[1], b[1]) / r) - 1; y <= Math.floor(Math.max(a[1], b[1]) / r) + 1; y++) out.add(K(x, y));
      }
    return out;
  };
  const touches = (j: number, r: number, cells: Set<number>): boolean => {
    const K = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);
    for (const ring of [detail[j]!.outer, ...detail[j]!.holes])
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k]!, b = ring[(k + 1) % ring.length]!;
        for (let x = Math.floor(Math.min(a[0], b[0]) / r); x <= Math.floor(Math.max(a[0], b[0]) / r); x++)
          for (let y = Math.floor(Math.min(a[1], b[1]) / r); y <= Math.floor(Math.max(a[1], b[1]) / r); y++) if (cells.has(K(x, y))) return true;
      }
    return false;
  };
  const keyOf = (i: number): { key: string; base: string; near: string[] } => {
    const lv = levelsOf(i);
    const r = draftInfluenceMm(detail[i]!, lv, opts.fanTolMm, margin[i]!, opts.evenFoot);
    const b = box[i]!;
    const near: string[] = [];
    let cells: Set<number> | undefined;
    detail.forEach((_, j) => {
      if (j === i || r <= 0) return;
      const c = box[j]!;
      if (!(c.min[0] <= b.max[0] + r && c.max[0] >= b.min[0] - r && c.min[1] <= b.max[1] + r && c.max[1] >= b.min[1] - r)) return;
      if (touches(j, r, (cells ??= cellsNear(i, r)))) near.push(shapeKey[j]!);
    });
    near.sort();
    const base = [shapeKey[i], JSON.stringify(lv), margin[i], opts.fanTolMm, opts.evenFoot, opts.roundFoot].join('|');
    return { key: base + '|' + near.join(','), base, near };
  };
  const last = new Map<string, { near: string[]; result: DraftResult }>();
  const boxes = new Map<string, { min: [number, number]; max: [number, number] }>();
  if (cache) shapeKey.forEach((k, i) => boxes.set(k, box[i]! as { min: [number, number]; max: [number, number] }));
  /** Boxes of the neighbours in one list and not the other (a key's count differs). */
  const changedBoxes = (a: string[], b: string[]) => {
    const count = new Map<string, number>();
    for (const k of a) count.set(k, (count.get(k) ?? 0) + 1);
    for (const k of b) count.set(k, (count.get(k) ?? 0) - 1);
    const out: { min: [number, number]; max: [number, number] }[] = [];
    for (const [k, c] of count) {
      if (!c) continue;
      const bx = boxes.get(k) ?? cache!.boxes?.get(k);
      if (!bx) return null;
      out.push(bx);
    }
    return out;
  };
  const draftOne = (i: number) => {
    if (!cache) return draftRegion(detail[i]!, levelsOf(i), { grid, index: i }, { ...opts, gapMarginMm: margin[i]! });
    const { key, base, near } = keyOf(i);
    let result = cache.pieces.get(key) ?? next.get(key);
    if (!result) {
      const prev = last.get(base) ?? cache.last?.get(base);
      const changed = prev?.result.clamp ? changedBoxes(prev.near, near) : null;
      result = draftRegion(detail[i]!, levelsOf(i), { grid, index: i }, { ...opts, gapMarginMm: margin[i]! }, changed ? { clamp: prev!.result.clamp!, result: prev!.result, changed } : undefined);
    }
    next.set(key, result);
    last.set(base, { near, result });
    return result;
  };
  const drafted: DraftResult[] = detail.map((_, i) => draftOne(i));

  // Nesting: each detail sits on the backing or inside the smallest detail hole that contains it.
  const holeRings: { ring: Ring; area: number; owner: number; hole: number }[] = [];
  detail.forEach((g, i) => g.holes.forEach((h, k) => holeRings.push({ ring: h, area: absArea(h), owner: i, hole: k })));
  const parentHole = detail.map((g) => innermost(g.outer[0]!, holeRings));
  const backingOf = detail.map((g) => backing.findIndex((b) => pointInRing(g.outer[0]!, b.outer) && !b.holes.some((h) => pointInRing(g.outer[0]!, h))));

  // The flare clamp keeps flare points apart, but base edges of neighbouring details sharing one
  // planar face (the backing top, or the backing inside a detail's hole) can still meet between
  // those points. Where they do, redraft the details involved with a wider margin.
  const groups: number[][] = [detail.map((_, i) => i).filter((i) => parentHole[i]! < 0)];
  holeRings.forEach((h, hr) => groups.push([h.owner, ...detail.map((_, j) => j).filter((j) => parentHole[j] === hr)]));
  for (let round = 0; round < 8; round++) {
    const redo = new Set<number>();
    const possible = cache && groups.some(g => g.length > 1) ? possibleCrossings(drafted) : null;
    for (const grp of groups) {
      if (grp.length < 2) continue;
      if (possible && !grp.some(i => possible[i]!.size && grp.some(j => possible[i]!.has(j)))) continue;
      const rings: Ring[] = [], owner: number[] = [];
      // A detail's own rings may touch each other (artwork that touches itself, common after
      // thickening); draftRegion already handles those, and redrafting cannot change them
      // (1.1.1: a thickened picture was redrafted 8 times here, 6 s each). Only crossings
      // between different details count.
      const self = new Set<string>();
      for (const i of grp) {
        const own = [drafted[i]!.base.outer, ...drafted[i]!.base.holes];
        const offset = rings.length;
        const draft = drafted[i]!;
        let ownHits = selfCrossings.get(draft);
        if (!ownHits) selfCrossings.set(draft, ownHits = crossingPoints(own));
        for (const k of ownHits) {
          const [r, j] = k.split(':');
          self.add(`${Number(r) + offset}:${j}`);
        }
        for (const r of own) {
          rings.push(r);
          owner.push(i);
        }
      }
      for (const k of crossingPoints(rings)) if (!self.has(k)) redo.add(owner[Number(k.split(':')[0])]!);
    }
    if (!redo.size) break;
    for (const i of redo) {
      // The last rounds give the detail no flare at all (straight walls). Infinity says so: a huge
      // finite margin made each flare point scan millions of grid cells (Kayden in Bút Lụa never finished).
      margin[i] = round >= 6 ? Infinity : Math.max(margin[i]! * 2, 0.1);
      drafted[i] = draftOne(i);
    }
  }
  if (cache) {
    cache.pieces = next;
    cache.last = last;
    cache.boxes = boxes;
  }
  let clampedSum = 0;
  const reducedDraft: { index: number; scale: number }[] = [];
  drafted.forEach((d, i) => {
    clampedSum += d.clampedFraction;
    if (d.draftScale < 1 - 1e-9) reducedDraft.push({ index: i, scale: d.draftScale });
  });

  // Recess on the plate side, under the pressing centre.
  let recess: RecessPose | null = null;
  if (p.recess) {
    if (p.recess.depthMm >= B) {
      issues.push({ severity: 'error', code: 'recess-too-deep', message: `The handle recess (${p.recess.depthMm} mm) is as deep as the backing (${B} mm). It was left out.` });
    } else {
      // Pressing centre: the raised tops (deboss) or the flat face around the engravings (emboss).
      const contact = emboss ? difference(backing, drafted.map((d) => ({ outer: d.base.outer, holes: [] }))) : detail;
      if (p.recessPose) {
        recess = recessFits(backing, p.recessPose, p.recess) ? p.recessPose : null;
        if (!recess)
          issues.push({
            severity: 'warning',
            code: 'recess-manual-no-fit',
            message: `The handle recess does not fit at the chosen position with a ${p.recess.marginMm} mm margin. It was left out. Move it, use automatic placement, or turn the recess off.`,
          });
      } else recess = placeRecess(backing, contact.length ? contact : backing, p.recess);
      const inset = recessInset(p.recess);
      if (2 * inset >= Math.min(p.recess.widthMm, p.recess.lengthMm) - 0.2) {
        issues.push({ severity: 'error', code: 'recess-chamfer-too-wide', message: 'The recess chamfer closes the recess before its ceiling. Make the chamfer steeper or the straight part deeper.' });
        recess = null;
      } else if (p.recess.pin && p.recess.pin.rootDiameterMm >= Math.min(p.recess.widthMm, p.recess.lengthMm) - 2 * inset) {
        issues.push({ severity: 'error', code: 'recess-pin-too-wide', message: 'The locating pin is wider than the recess ceiling.' });
        recess = null;
      }
      if (!recess && !p.recessPose)
        issues.push({
          severity: 'warning',
          code: 'recess-no-room',
          message: `The ${p.recess.widthMm} × ${p.recess.lengthMm} mm handle recess does not fit inside the backing with a ${p.recess.marginMm} mm margin. It was left out.`,
        });
    }
  }

  const bodyKey = cache ? JSON.stringify([backing, B, emboss, recess, p.recess]) : '';
  const previous = cache?.body?.key === bodyKey ? cache : undefined;
  const relief = new Map<DraftResult, PolyFace[]>();
  const blocks = previous?.body?.blocks ?? backing.map((bk) => {
    const faces: PolyFace[] = [];
    // Bottom (faces down), with the recess opening.
    const recessHere = recess && pointInRing(recess.center, bk.outer) ? recessRing(recess, p.recess!.widthMm, p.recess!.lengthMm) : null;
    faces.push({ outer: rev(at(bk.outer, 0)), holes: [...bk.holes.map((h) => rev(at(h, 0))), ...(recessHere ? [at(recessHere, 0)] : [])] });
    if (recessHere) {
      const rs = p.recess!;
      const D = rs.depthMm;
      const inset = recessInset(rs);
      const s0 = inset > 0 ? Math.min(rs.straightMm ?? D, D) : D;
      const ceil = inset > 0 ? recessRing(recess!, rs.widthMm - 2 * inset, rs.lengthMm - 2 * inset) : recessHere;
      const pin = rs.pin ? { root: circleRing(recess!.center, rs.pin.rootDiameterMm / 2, PIN_SEGMENTS), tip: circleRing(recess!.center, rs.pin.tipDiameterMm / 2, PIN_SEGMENTS) } : null;
      // Ceiling (faces down), with the pin's root as a hole.
      faces.push({ outer: rev(at(ceil, D)), holes: pin ? [at(pin.root, D)] : [] });
      for (let i = 0; i < 4; i++) {
        const a = recessHere[i]!, b = recessHere[(i + 1) % 4]!;
        // Straight walls from the rear face, then the chamfer up to the ceiling (normals point into the socket).
        if (s0 > 0) faces.push({ outer: [[b[0], b[1], 0], [a[0], a[1], 0], [a[0], a[1], s0], [b[0], b[1], s0]], holes: [] });
        if (s0 < D) {
          const ca = ceil[i]!, cb = ceil[(i + 1) % 4]!;
          faces.push({ outer: [[b[0], b[1], s0], [a[0], a[1], s0], [ca[0], ca[1], D], [cb[0], cb[1], D]], holes: [] });
        }
      }
      if (pin) {
        const ch = rs.pin?.chamferMm ?? 0;
        const end = ch ? circleRing(recess!.center, rs.pin!.tipDiameterMm / 2 - ch, PIN_SEGMENTS) : pin.tip;
        // Pin sides (normals point away from its axis) and its tip, flush with the rear face.
        for (let i = 0; i < PIN_SEGMENTS; i++) {
          const j = (i + 1) % PIN_SEGMENTS;
          faces.push({ outer: [[pin.tip[i]![0], pin.tip[i]![1], ch], [pin.tip[j]![0], pin.tip[j]![1], ch], [pin.root[j]![0], pin.root[j]![1], D], [pin.root[i]![0], pin.root[i]![1], D]], holes: [] });
          if (ch) faces.push({ outer: [[...end[i]!, 0], [...end[j]!, 0], [...pin.tip[j]!, ch], [...pin.tip[i]!, ch]], holes: [] });
        }
        faces.push({ outer: rev(at(end, 0)), holes: [] });
      }
    }
    // Side walls of the backing.
    for (const ring of [bk.outer, ...bk.holes])
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
        faces.push({ outer: [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], B], [a[0], a[1], B]], holes: [] });
      }
    return faces;
  });
  const solids: StampSolidFaces[] = backing.map((bk, bi) => {
    const faces = blocks[bi]!.slice();
    // Backing top (faces up): minus the bases of the details standing directly on it.
    const onTop = detail.map((_, i) => i).filter((i) => backingOf[i] === bi && parentHole[i]! < 0);
    faces.push({ outer: at(bk.outer, B), holes: [...bk.holes.map((h) => at(h, B)), ...onTop.map((i) => rev(at(drafted[i]!.base.outer, B)))] });
    // Details.
    detail.forEach((g, i) => {
      if (backingOf[i] !== bi) return;
      const d = drafted[i]!;
      // Mirroring z for engravings keeps each facet's vertex order valid: its normal then points into the pocket.
      let block = previous?.relief?.get(d);
      if (!block) {
        block = d.walls.map((f) => ({ outer: f.map(([x, y, z]) => [x, y, zAbs(z)] as P3), holes: [] }));
        const zArt = zArtOf(i);
        block.push({ outer: at(g.outer, zArt), holes: g.holes.map((h) => at(h, zArt)) });
      }
      if (cache) relief.set(d, block);
      for (const face of block) faces.push(face);
      // Backing visible inside each hole of this detail (faces up), minus the details standing in it.
      g.holes.forEach((_, k) => {
        const hr = holeRings.findIndex((h) => h.owner === i && h.hole === k);
        const inside = detail.map((_, j) => j).filter((j) => parentHole[j] === hr);
        faces.push({ outer: rev(at(d.base.holes[k] ?? [], B)), holes: inside.map((j) => rev(at(drafted[j]!.base.outer, B))) });
      });
    });
    return { faces };
  });

  if (cache) {
    cache.body = { key: bodyKey, blocks };
    cache.relief = relief;
  }
  const bb: Bounds2 = bounds(backing)!;
  const width = bb.max[0] - bb.min[0], depth = bb.max[1] - bb.min[1];
  if (backingOf.some((b) => b < 0)) issues.push({ severity: 'error', code: 'detail-off-backing', message: 'Part of the detail lies outside the backing.' });
  // Embossing: material left under the engravings, measured from the engraving floors (their lowest
  // points; walls and fillets only rise from there) to the rear face and the recess.
  let minRemaining: number | undefined;
  if (emboss) {
    minRemaining = B - H;
    if (recess && p.recess) {
      const sq: Region = { outer: recessRing(recess, p.recess.widthMm, p.recess.lengthMm), holes: [] };
      const vertical = B - H - p.recess.depthMm;
      const floors = detail;
      const over = intersection([sq], floors).reduce((a, g) => a + Math.abs(regionArea(g)), 0) > 1e-9;
      if (over) minRemaining = vertical;
      else {
        const dxy = planDistance(sq.outer, floors.flatMap((g) => [g.outer, ...g.holes]));
        minRemaining = Math.min(minRemaining, Math.hypot(vertical, dxy));
      }
    }
    const limit = p.minRemainingMm ?? 1.2;
    if (minRemaining <= 1e-9)
      issues.push({ severity: 'error', code: 'recess-hits-engraving', message: 'The handle recess cuts into the engravings on the front. Make the backing thicker, the engraving shallower or the recess shallower.' });
    else if (minRemaining < limit - 1e-9)
      issues.push({
        severity: 'error',
        code: 'remaining-too-thin',
        message: `Only ${minRemaining.toFixed(2)} mm of material would remain between the engravings and the back of the stamp (minimum ${limit} mm). Make the backing thicker, the engraving shallower or the recess shallower.`,
      });
  }
  if (reducedDraft.length)
    issues.push({
      severity: 'info',
      code: 'draft-reduced',
      message: emboss
        ? `${reducedDraft.length} engraving${reducedDraft.length > 1 ? 's' : ''} had too little room around them for the full ${p.draftDeg}° draft${p.filletMm > 0 ? ' and floor fillet' : ''} while keeping a ${p.minFaceWallMm ?? 0.6} mm wall between engravings, so their walls are steeper there. The engraving floors are unchanged.`
        : `${reducedDraft.length} detail${reducedDraft.length > 1 ? 's' : ''} had too little room around them for the full ${p.draftDeg}° draft${p.filletMm > 0 ? ' and root fillet' : ''}, so their walls are steeper there.`,
    });
  return {
    solids,
    backing,
    detailTop: detail,
    recess,
    sizeMm: { width, depth, height: emboss ? B : B + H },
    ...(minRemaining !== undefined ? { minRemainingMm: minRemaining } : {}),
    clampedFraction: detail.length ? clampedSum / detail.length : 0,
    reducedDraft,
    issues,
  };
}

/** Least distance between a ring and other rings (none of them crossing it). */
function planDistance(r: Ring, rs: Ring[]): number {
  const segDist = (p: Vec2, a: Vec2, b: Vec2) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const ringDist = (x: Ring, y: Ring) => {
    let best = Infinity;
    for (const p of x) for (let i = 0; i < y.length; i++) best = Math.min(best, segDist(p, y[i]!, y[(i + 1) % y.length]!));
    return best;
  };
  let best = Infinity;
  for (const g of rs) best = Math.min(best, ringDist(r, g), ringDist(g, r));
  return best;
}

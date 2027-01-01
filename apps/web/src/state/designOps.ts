/**
 * Pure edits of a stamp's editable design (schema 14), in design millimetres and the drawing's own
 * orientation. Callers pass a copy; state/design commits it as one undo step.
 */
import { contourDefaults, stampDefaults, studioDefaults } from '@charm-studio/defaults';
import { apart, bounds, centrelines, closePath, countHoles, pushPath, pushReaches, shareContacts, type Push, crowdedGaps, joinTouching, shareByNearest, simplify, fairPolygon, fillSlots, linePlan, linesAt, outerRing, PLAN_STEP_MM, quickLinesAt, quickPlan, smoothLines, smoothPlan, thickestRing, usualLineWidth, designArtwork, difference, joinPaths, splitAt, eraserArea, sliceRegion, slicePath, strokePolylines, removeThinParts, thicken, thinLines, touching, regionBounds, intersection, nearestOnPath, offset, removeSpan, spanBetween, totalArea, union, usualFair, type ClosedSide, type CutLine, type Path, type LinePlan, type SmoothPlan, type Region } from '@charm-studio/contours';
import { alignOffsets, distributeOffsets, type AlignMode, type CookieDesign, type DesignContour, type DesignEntity, type DesignSource, type Treatment } from '@charm-studio/document';
import { newId } from '@charm-studio/core';

/** Give `ids` their own treatment with this height (other pieces sharing a treatment keep theirs). */
export function setPieceHeight(d: CookieDesign, ids: readonly string[], heightMm: number): void {
  const pick = new Set(ids);
  const made = new Map<string, string>();
  for (const e of d.entities) {
    if (!pick.has(e.id)) continue;
    const t = d.treatments.find((x) => x.id === e.treatmentId)!;
    if (t.heightMm === heightMm) continue;
    let id = made.get(t.id);
    if (!id) {
      const next: Treatment = { ...structuredClone(t), id: newId('t'), heightMm };
      d.treatments.push(next);
      id = next.id;
      made.set(t.id, id);
    }
    e.treatmentId = id;
  }
  // Drop treatments nothing uses any more.
  const used = new Set(d.entities.map((e) => e.treatmentId));
  d.treatments = d.treatments.filter((t) => used.has(t.id));
}

/** Fill every hole of the chosen region pieces (a traced ring becomes a solid disc). Strokes are skipped. */
export function fillPieceHoles(d: CookieDesign, ids: readonly string[]): number {
  let filled = 0;
  for (const e of d.entities) {
    if (!ids.includes(e.id) || e.kind === 'stroke' || !e.holes.length) continue;
    filled += e.holes.length;
    e.holes = [];
  }
  return filled;
}

type XY = [number, number];
type Box = { min: XY; max: XY };

/** Apply `f` to every point of a piece (contour starts, or a stroke's centreline). */
function mapPoints(e: DesignEntity, f: (p: XY) => XY): void {
  if (e.kind === 'stroke') for (const q of e.path.points) q.at = f(q.at);
  else for (const c of [e.outer, ...e.holes]) for (const s of c.segments) s.start = f(s.start);
}

/** The whole design, its pieces and the cookie outline, moved. */
export function moveDesign(d: CookieDesign, dx: number, dy: number): void {
  const f = ([x, y]: XY): XY => [x + dx, y + dy];
  for (const e of d.entities) mapPoints(e, f);
  for (const o of d.outline ?? []) for (const s of o.segments) s.start = f(s.start);
}

function pointsOf(e: DesignEntity): XY[] {
  return e.kind === 'stroke' ? e.path.points.map((q) => q.at) : e.outer.segments.map((s) => s.start);
}

/** Bounds of the chosen pieces (outer contours; a stroke's half width included). */
export function piecesBounds(d: CookieDesign, ids: readonly string[]): Box | null {
  let b: Box | null = null;
  for (const e of d.entities) {
    if (!ids.includes(e.id)) continue;
    const pad = e.kind === 'stroke' ? e.widthMm / 2 : 0;
    for (const [x, y] of pointsOf(e)) {
      if (!b) b = { min: [x - pad, y - pad], max: [x + pad, y + pad] };
      else b = { min: [Math.min(b.min[0], x - pad), Math.min(b.min[1], y - pad)], max: [Math.max(b.max[0], x + pad), Math.max(b.max[1], y + pad)] };
    }
  }
  return b;
}

/** Bounds of the cookie outline (or of all pieces when the design has none). */
export function designBounds(d: CookieDesign): Box | null {
  if (!d.outline?.length) return piecesBounds(d, d.entities.map((e) => e.id));
  const xs = d.outline.flatMap((c) => c.segments.map((s) => s.start[0])), ys = d.outline.flatMap((c) => c.segments.map((s) => s.start[1]));
  return { min: [Math.min(...xs), Math.min(...ys)], max: [Math.max(...xs), Math.max(...ys)] };
}

export interface Placement {
  /** New centre of the selection's bounds. */
  cx?: number;
  cy?: number;
  /** New width or height of the selection's bounds; the other side scales with it. */
  width?: number;
  height?: number;
  /** Rotation (degrees, counter-clockwise) about the selection's centre. */
  rotateDeg?: number;
}

/** Move, scale (uniformly) and rotate the chosen pieces as one group. Returns false when nothing is chosen. */
export function placePieces(d: CookieDesign, ids: readonly string[], p: Placement): boolean {
  const b = piecesBounds(d, ids);
  if (!b) return false;
  const c: XY = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
  const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
  const k = p.width !== undefined && w > 0 ? p.width / w : p.height !== undefined && h > 0 ? p.height / h : 1;
  if (!(k > 0) || !Number.isFinite(k)) throw new Error('The size must be greater than zero.');
  const a = ((p.rotateDeg ?? 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const t: XY = [p.cx ?? c[0], p.cy ?? c[1]];
  for (const e of d.entities) {
    if (!ids.includes(e.id)) continue;
    mapPoints(e, ([x, y]) => {
      const u = (x - c[0]) * k, v = (y - c[1]) * k;
      return [t[0] + u * cos - v * sin, t[1] + u * sin + v * cos];
    });
    if (e.kind === 'stroke') e.widthMm *= k;
  }
  return true;
}

/** Line pieces up on one side or in the middle, or make the gaps between them equal. Axis 0 is across, 1 is up. */
export type Arrangement = { kind: 'align'; axis: 0 | 1; mode: AlignMode } | { kind: 'space'; axis: 0 | 1 };
/** What moves as one when pieces are arranged: a piece, or a group such as the letters of a word. */
export interface PieceUnit { ids: string[]; box: Box; locked: boolean }

export function pieceUnits(d: CookieDesign, ids: readonly string[]): PieceUnit[] {
  const by = new Map<string, DesignEntity[]>();
  for (const e of d.entities) if (ids.includes(e.id)) by.set(e.groupId ?? e.id, [...(by.get(e.groupId ?? e.id) ?? []), e]);
  return [...by.values()].map((es) => {
    const own = es.map((e) => e.id);
    return { ids: own, box: piecesBounds(d, own)!, locked: es.some((e) => e.locked === true) };
  }).filter((u) => u.box);
}

/**
 * Arrange the chosen pieces. Locked ones stay where they are: pieces line up with them when there
 * are any, and with the whole selection otherwise. Spacing keeps the two at the ends in place; it
 * is refused when a locked piece between them would have to move. Returns whether anything moved.
 */
export function arrangePieces(d: CookieDesign, ids: readonly string[], a: Arrangement): boolean {
  const units = pieceUnits(d, ids);
  if (units.length < (a.kind === 'align' ? 2 : 3)) throw new Error(a.kind === 'align' ? 'Choose two or more pieces to line up.' : 'Choose three or more pieces to make the gaps between them equal.');
  if (units.every((u) => u.locked)) throw new Error('Those pieces are locked. Unlock them to change them.');
  const boxes = units.map((u) => u.box), fixed = units.filter((u) => u.locked).map((u) => u.box);
  const moves = a.kind === 'align' ? alignOffsets(boxes, a.axis, a.mode, fixed.length ? fixed : boxes) : distributeOffsets(boxes, a.axis);
  // Far below what a printer or the checks can tell apart.
  const still = (v: number) => Math.abs(v) < 1e-6;
  if (a.kind === 'space' && units.some((u, i) => u.locked && !still(moves[i]!))) throw new Error('A locked piece in the middle would have to move to make the gaps equal. Unlock it first.');
  let moved = false;
  units.forEach((u, i) => {
    const by = moves[i]!;
    if (u.locked || still(by)) return;
    moved = true;
    for (const e of d.entities) if (u.ids.includes(e.id)) mapPoints(e, ([x, y]) => (a.axis === 0 ? [x + by, y] : [x, y + by]));
  });
  return moved;
}

/** Reverse a contour's direction, keeping each edge's own id and treatment. */
function reverseContour(c: DesignContour): void {
  const s = c.segments, n = s.length;
  // Edge i runs from s[i].start to s[i + 1].start; reversed, it runs the other way.
  c.segments = s.map((_, k) => {
    const i = n - 1 - k;
    return { ...s[i]!, start: s[(i + 1) % n]!.start };
  });
}

/**
 * Mirror the chosen pieces in place about their group's centre: 'horizontal' flips left and right,
 * 'vertical' flips top and bottom. Outlines keep their winding direction. Returns false when nothing is chosen.
 */
export function mirrorPieces(d: CookieDesign, ids: readonly string[], axis: 'horizontal' | 'vertical'): boolean {
  const b = piecesBounds(d, ids);
  if (!b) return false;
  const cx = b.min[0] + b.max[0], cy = b.min[1] + b.max[1];
  for (const e of d.entities) {
    if (!ids.includes(e.id)) continue;
    if (e.source?.origin === 'text') {
      e.source = { ...e.source };
      if (e.source.mirrored) delete e.source.mirrored;
      else e.source.mirrored = true;
    }
    mapPoints(e, ([x, y]) => (axis === 'horizontal' ? [cx - x, y] : [x, cy - y]));
    if (e.kind === 'stroke') e.path.points.reverse();
    else for (const c of [e.outer, ...e.holes]) reverseContour(c);
  }
  return true;
}

/** Scale the whole design (pieces, strokes and cookie outline) so its longest side is `longestMm`. */
export function resizeDesign(d: CookieDesign, longestMm: number): void {
  const b = designBounds(d);
  if (!b) throw new Error('The design is empty.');
  const k = longestMm / Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
  if (!(k > 0) || !Number.isFinite(k)) throw new Error('The size must be greater than zero.');
  const c: XY = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
  const f = ([x, y]: XY): XY => [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k];
  for (const e of d.entities) {
    mapPoints(e, f);
    if (e.kind === 'stroke') e.widthMm *= k;
  }
  for (const o of d.outline ?? []) for (const s of o.segments) s.start = f(s.start);
}

/** Remove the chosen pieces (and treatments nothing uses any more). */
export function deletePieces(d: CookieDesign, ids: readonly string[]): void {
  d.entities = d.entities.filter((e) => !ids.includes(e.id));
  const used = new Set(d.entities.map((e) => e.treatmentId));
  d.treatments = d.treatments.filter((t) => used.has(t.id));
}

/** Copy the chosen pieces with fresh IDs, offset by (dx, dy). Returns the copies' IDs. */
export function duplicatePieces(d: CookieDesign, ids: readonly string[], dx: number, dy: number): string[] {
  const made: string[] = [];
  // Pieces copied together with their group are a group of their own again.
  const groups = new Map<string, string>();
  for (const u of d.entities) if (u.groupId && ids.includes(u.id)) groups.set(u.groupId, groups.has(u.groupId) ? newId('g') : '');
  const contour = (c: DesignContour): DesignContour => ({ id: newId('c'), segments: c.segments.map((s) => ({ ...s, id: newId('s'), start: [s.start[0] + dx, s.start[1] + dy] as XY })) });
  for (const e of [...d.entities]) {
    if (!ids.includes(e.id)) continue;
    const base = { ...structuredClone(e), id: newId('e'), name: `${e.name ?? 'Piece'} copy` };
    const group = e.groupId && groups.get(e.groupId);
    if (group) base.groupId = group;
    else delete base.groupId;
    const copy: DesignEntity = e.kind === 'stroke'
      ? { ...(base as typeof e), path: { id: newId('p'), closed: e.path.closed, points: e.path.points.map((q) => ({ id: newId('q'), at: [q.at[0] + dx, q.at[1] + dy] as XY })) } }
      : { ...(base as typeof e), outer: contour(e.outer), holes: e.holes.map(contour) };
    d.entities.push(copy);
    made.push(copy.id);
  }
  return made;
}

/**
 * Add regions (a shape, text or a picture) as new raised pieces, scaled so their longest side is
 * `longestMm` (when given) and centred on `centre`. They share one new group so they select together.
 * Returns the new pieces' IDs.
 */
export function addPieces(d: CookieDesign, regions: readonly Region[], o: { name: string; origin: DesignSource['origin']; heightMm: number; centre: XY; longestMm?: number }): string[] {
  if (!regions.length) throw new Error('There is nothing to add.');
  const xs = regions.flatMap((g) => g.outer.map((q) => q[0])), ys = regions.flatMap((g) => g.outer.map((q) => q[1]));
  const b: Box = { min: [Math.min(...xs), Math.min(...ys)], max: [Math.max(...xs), Math.max(...ys)] };
  const k = o.longestMm ? o.longestMm / Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) : 1;
  const c: XY = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
  const f = ([x, y]: readonly [number, number]): XY => [o.centre[0] + (x - c[0]) * k, o.centre[1] + (y - c[1]) * k];
  const like = d.treatments[0];
  let t = d.treatments.find((x) => x.mode === 'raised' && x.heightMm === o.heightMm && (!like || x.draftDeg === like.draftDeg));
  if (!t) {
    t = { id: newId('t'), mode: 'raised', heightMm: o.heightMm, draftDeg: like?.draftDeg ?? stampDefaults.debossing.draftDeg, crownMm: like?.crownMm ?? stampDefaults.debossing.minTopWidthMm };
    d.treatments.push(t);
  }
  const group = regions.length > 1 ? newId('g') : undefined;
  const contour = (ring: readonly (readonly [number, number])[]): DesignContour => ({ id: newId('c'), segments: ring.map((q) => ({ id: newId('s'), start: f(q) })) });
  const made: string[] = [];
  regions.forEach((g, i) => {
    const e: DesignEntity = {
      id: newId('e'), name: regions.length > 1 ? `${o.name} ${i + 1}` : o.name, treatmentId: t.id,
      source: { origin: o.origin }, ...(group ? { groupId: group } : {}),
      outer: contour(g.outer), holes: g.holes.map(contour),
    };
    d.entities.push(e);
    made.push(e.id);
  });
  return made;
}

const ringOf = (c: DesignContour): XY[] => c.segments.map((q) => [q.start[0], q.start[1]]);

/** The chosen pieces as plain regions, as they would be raised (lines at their width; hidden pieces left out). */
export function piecesRegions(d: CookieDesign, ids: readonly string[]): Region[] {
  return designArtwork({ ...d, entities: d.entities.filter((e) => ids.includes(e.id)) }).detail.map((g) => ({ outer: g.outer, holes: g.holes }));
}

/** One piece as it is raised, also when it is hidden: a line at its width. */
export const asRegions = (e: DesignEntity): Region[] => (e.kind === 'stroke'
  ? strokePolylines([e.path.points.map((q) => [q.at[0], q.at[1]] as XY)], e.widthMm, [e.path.closed], e.cap, 'round')
  : [{ outer: ringOf(e.outer), holes: e.holes.map(ringOf) }]);

const minWidth = () => contourDefaults.minFeatureWidthMm;
const pieceRegion = (e: DesignEntity): Region | null => (e.kind === 'stroke' ? null : { outer: ringOf(e.outer), holes: e.holes.map(ringOf) });

/** Pieces with parts narrower than the standard's minimum feature width (lines by their width). The tip of a sharp corner does not count. */
export function thinPieceIds(d: CookieDesign, ids?: readonly string[]): string[] {
  const w = minWidth();
  const isThin = (e: DesignEntity): boolean => {
    if (e.kind === 'stroke') return e.widthMm < w - 1e-9;
    const own = pieceRegion(e)!, thin = thinLines([own], w);
    if (!thin.length) return false;
    // The lines of one drawing lie over each other where they meet: what is thin in one of them there is printed at full width.
    const beside = besideInDrawing(d, e);
    return !beside.length || touching(thinLines(union([own], beside), w), thin, 1e-5).length > 0;
  };
  return d.entities.filter((e) => (!ids || ids.includes(e.id)) && !e.excluded && !e.locked && isThin(e)).map((e) => e.id);
}
/** The other lines of the drawing that Ungroup took this one from (lineGroups.ts), as high as it and near enough to touch it. */
function besideInDrawing(d: CookieDesign, e: DesignEntity): Region[] {
  const mark = e.source?.label;
  if (!mark?.startsWith('lines_')) return [];
  const b = regionBounds(pieceRegion(e)!);
  return d.entities.filter((x) => x.id !== e.id && !x.excluded && x.treatmentId === e.treatmentId && x.source?.label === mark).flatMap(asRegions).filter((g) => {
    const c = regionBounds(g);
    return c.min[0] <= b.max[0] && c.max[0] >= b.min[0] && c.min[1] <= b.max[1] && c.max[1] >= b.min[1];
  });
}

function replaceGeometry(d: CookieDesign, e: DesignEntity, regions: Region[]): string[] {
  const group = regions.length > 1 ? (e.groupId ?? newId('g')) : e.groupId;
  const next: DesignEntity[] = regions.map((g, k) => ({
    treatmentId: e.treatmentId, ...(group ? { groupId: group } : {}), ...(e.source ? { source: e.source } : {}),
    id: regions.length === 1 ? e.id : newId('e'), name: regions.length > 1 ? `${e.name ?? 'Piece'} ${k + 1}` : (e.name ?? 'Piece'),
    outer: { id: newId('c'), segments: g.outer.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) },
    holes: g.holes.map((h) => ({ id: newId('c'), segments: h.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) })),
  }));
  d.entities.splice(d.entities.indexOf(e), 1, ...next);
  return next.map((x) => x.id);
}

/**
 * Bring thin pieces up to the standard's minimum feature width: lines get exactly that width;
 * shapes grow outward where they are thin (the import's thickening), never closer than the minimum
 * gap to any other piece. Parts that cannot grow without breaking the gap rule stay thin and are
 * reported. Returns the changed pieces and those still thin.
 */
export function thickenThinPieces(d: CookieDesign, ids?: readonly string[]): { changed: string[]; stillThin: string[] } {
  const w = minWidth();
  const changed: string[] = [], stillThin: string[] = [];
  const thin = thinPieceIds(d, ids).map((id) => d.entities.find((x) => x.id === id)!);
  for (const e of thin) if (e.kind === 'stroke') {
    e.widthMm = w;
    changed.push(e.id);
  }
  const shapes = thin.filter((e) => e.kind !== 'stroke');
  if (!shapes.length) return { changed, stillThin };
  const own = shapes.map((e) => pieceRegion(e)!);
  // One thickening for all of them, with the pieces around them taking part so growth keeps its
  // distance; only the thin pieces' results are kept.
  const bs = own.map(regionBounds), m = 2;
  const b: Box = { min: [Math.min(...bs.map((x) => x.min[0])) - m, Math.min(...bs.map((x) => x.min[1])) - m], max: [Math.max(...bs.map((x) => x.max[0])) + m, Math.max(...bs.map((x) => x.max[1])) + m] };
  const shapeIds = new Set(shapes.map((e) => e.id));
  const near = piecesRegions(d, d.entities.filter((x) => !shapeIds.has(x.id) && !x.excluded).map((x) => x.id)).filter((g) => {
    const c = regionBounds(g);
    return c.min[0] <= b.max[0] && c.max[0] >= b.min[0] && c.min[1] <= b.max[1] && c.max[1] >= b.min[1];
  });
  const r = thicken([...own, ...near], { minFeatureWidthMm: w, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, fair: usualFair() });
  const grown = near.length ? difference(r.regions, near) : r.regions;
  shapes.forEach((e, k) => {
    const mine = touching(grown, [own[k]!], 1e-6);
    if (!mine.length) return;
    const made = replaceGeometry(d, e, mine);
    changed.push(...made);
    if (thinLines(mine, w).length) stillThin.push(...made);
  });
  return { changed, stillThin };
}

/** Two pieces this close touch; also covers the rounding of offset arcs (mm). */
const EDGE = 0.005;

/** The last few results by what they were made from: a slider asks for the same thing over and over. */
function remembering<T>(keep: number) {
  const kept = new Map<string, T>();
  return (key: string, make: () => T): T => {
    const was = kept.get(key);
    const v = was ?? make();
    kept.delete(key);
    kept.set(key, v);
    if (kept.size > keep) kept.delete(kept.keys().next().value!);
    return v;
  };
}
const plans = remembering<LinePlan>(6), smoothed = remembering<Region[]>(6), evens = remembering<SmoothPlan>(6);

/** A short name for shapes: the same points give the same name. */
export function shapeKey(rs: readonly Region[]): string {
  let a = 0xdeadbeef, b = 0x41c6ce57, n = 0;
  const add = (v: number) => { const k = Math.round(v * 1e5) | 0; a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); a ^= b >>> 15; n++; };
  for (const g of rs) for (const r of [g.outer, ...g.holes]) { add(r.length); for (const q of r) { add(q[0]); add(q[1]); } }
  return `${n}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** The chosen pieces with what they touch, for changes that must keep touching pieces together. */
interface Neighbours {
  live: DesignEntity[];
  chosen: DesignEntity[];
  isChosen: Set<string>;
  /** The chosen pieces and what they touch. */
  near: DesignEntity[];
  shape: Map<string, Region[]>;
  edge: Map<string, Region[]>;
  beside: Map<string, DesignEntity[]>;
  /** The shapes `near` makes together. */
  body: Region[];
  /** Everything else that is raised. */
  others: Region[];
}
const meet = (a: Region[], b: Region[]) => touching(a, b, 1e-9).length > 0;

function neighbours(d: CookieDesign, ids: readonly string[]): Neighbours {
  const live = d.entities.filter((e) => !e.excluded);
  const chosen = live.filter((e) => ids.includes(e.id) && !e.locked);
  const shape = new Map(live.map((e) => [e.id, asRegions(e)]));
  const edge = new Map(live.map((e) => [e.id, offset(shape.get(e.id)!, EDGE)]));
  const beside = new Map(chosen.map((e) => [e.id, live.filter((x) => x !== e && meet(edge.get(x.id)!, edge.get(e.id)!))]));
  const isChosen = new Set(chosen.map((e) => e.id));
  const near = live.filter((e) => isChosen.has(e.id) || chosen.some((c) => beside.get(c.id)!.includes(e)));
  return { live, chosen, isChosen, near, shape, edge, beside, body: joinTouching(near.flatMap((e) => shape.get(e.id)!)), others: live.filter((e) => !near.includes(e)).flatMap((e) => shape.get(e.id)!) };
}

/** The edge of the cookie as drawn, when the design has one. */
const cookieOf = (d: CookieDesign): Region[] | undefined => (d.outline?.length ? union(d.outline.map((c) => ({ outer: ringOf(c), holes: [] })), []) : undefined);

function planOf(d: CookieDesign, n: Neighbours): LinePlan {
  const within = cookieOf(d);
  return plans(`${shapeKey(n.body)}|${shapeKey(n.others)}|${within ? shapeKey(within) : ''}`, () =>
    linePlan(n.body, { minWidthMm: minWidth(), minGapMm: contourDefaults.minGapMm, others: n.others, ...(within ? { within } : {}) }));
}

/**
 * Write the new shapes and line widths. A piece that would fall apart, lose a hole or come loose from
 * what it touched stays as it was. `least`: smaller changes than this are none (mm²).
 */
function writeShapes(d: CookieDesign, n: Neighbours, next: Map<string, Region[]>, width: Map<string, number>, least: number): { changed: string[]; blocked: string[] } {
  const { chosen, shape, beside } = n, out = { changed: [] as string[], blocked: [] as string[] };
  const line = (e: DesignEntity, w: number) => (e.kind === 'stroke' ? asRegions({ ...e, widthMm: w }) : []);
  const tidy = (g: Region[], was: Region[]) => {
    const whole = simplify(g, 0.002).filter((x) => totalArea([x]) > 0.01);
    return whole.length === 1 && countHoles(whole) === countHoles(was) ? whole : null;
  };
  for (const e of chosen) if (e.kind !== 'stroke') {
    const was = shape.get(e.id)!, now = next.has(e.id) ? tidy(next.get(e.id)!, was) : null;
    if (now && totalArea(difference(now, was)) + totalArea(difference(was, now)) > Math.min(least, least * totalArea(was))) next.set(e.id, now);
    else next.delete(e.id);
  }
  // Nothing that touched may come loose: the pieces at such a place stay as they were.
  const edges = new Map<string, Region[]>(), edgeOf = (e: DesignEntity) => {
    const known = next.has(e.id) || width.has(e.id) ? edges.get(e.id) : n.edge.get(e.id), now = known ?? offset(after(e), EDGE);
    if (!known) edges.set(e.id, now);
    return now;
  };
  const after = (e: DesignEntity) => (e.kind === 'stroke' && width.has(e.id) ? line(e, width.get(e.id)!) : (next.get(e.id) ?? shape.get(e.id)!));
  for (let again = true; again; ) {
    again = false;
    for (const e of chosen) {
      if (!next.has(e.id) && !width.has(e.id)) continue;
      const by = beside.get(e.id)!;
      if (!by.length) continue;
      if (by.every((x) => meet(edgeOf(e), edgeOf(x)))) continue;
      next.delete(e.id);
      width.delete(e.id);
      again = true;
    }
  }
  for (const e of chosen) {
    const w = width.get(e.id), now = next.get(e.id);
    if (e.kind === 'stroke' && w !== undefined) {
      e.widthMm = w;
      out.changed.push(e.id);
    } else if (now) out.changed.push(...replaceGeometry(d, e, now));
    else out.blocked.push(e.id);
  }
  return out;
}

/**
 * Make every line of the chosen pieces `deltaMm` wider (or thinner, below 0): half of it on each
 * side. Filled areas, such as an eye, are no lines and keep their size (contours/lines.ts). Wider
 * never goes past the cookie's edge, over another piece, or nearer to one than the minimum gap, and
 * never closes a hole. Thinner keeps every line wide enough to print (or as it was) and every piece
 * whole. Pieces that touch, such as the parts of a cut, are worked out as the one shape they make,
 * so they keep touching. Hidden and locked pieces stay as they are. `blocked` are the chosen pieces
 * that did not change.
 */
export function changeLineWidth(d: CookieDesign, ids: readonly string[], deltaMm: number): { changed: string[]; blocked: string[] } {
  const by = Math.abs(deltaMm) / 2, min = minWidth(), gap = contourDefaults.minGapMm;
  const n = neighbours(d, ids), { live, chosen, isChosen, near, shape, edge, beside, body } = n;
  const left = ids.filter((id) => !isChosen.has(id));
  if (!(by > 0) || !chosen.length) return { changed: [], blocked: left };
  const next = new Map<string, Region[]>(), width = new Map<string, number>();
  const line = (e: DesignEntity, w: number) => (e.kind === 'stroke' ? asRegions({ ...e, widthMm: w }) : []);
  const box = new Map(near.map((e) => [e.id, bounds(shape.get(e.id)!)])), inner = new Map<string, Region[]>();
  const overlaps = (a: DesignEntity, b: DesignEntity) => {
    if (apart(box.get(a.id), box.get(b.id))) return false;
    if (!inner.has(a.id)) inner.set(a.id, offset(shape.get(a.id)!, -2 * EDGE));
    return totalArea(intersection(inner.get(a.id)!, shape.get(b.id)!)) > 1e-3;
  };
  /** A piece that touches nothing is a whole shape of the result. */
  const alone = (e: DesignEntity, all: Region[]) => (beside.get(e.id)!.length ? null : touching(all, shape.get(e.id)!, 1e-6));

  if (deltaMm > 0) {
    let room = fillSlots(linesAt(planOf(d, n), by), body, gap);
    // Beside a drawn line, a space that is nearly too narrow already stays as it is.
    const strokes = chosen.some((e) => e.kind === 'stroke'), spaces = strokes ? crowdedGaps(body, gap + 2 * by) : [];
    if (spaces.length) room = union(difference(room, spaces), body);
    // What a drawn line may cover: it has one width, so it asks for all of its length at once.
    let free = strokes ? offset(body, by) : [];
    if (strokes) {
      const shut = [...live.filter((e) => !near.includes(e)).flatMap((e) => offset(shape.get(e.id)!, gap)), ...spaces];
      if (shut.length) free = difference(free, shut);
      const cookie = cookieOf(d);
      if (cookie) free = intersection(free, cookie);
      free = offset(union(free, body), 4 * EDGE);
    }
    for (const e of chosen) if (e.kind === 'stroke') {
      const joints = beside.get(e.id)!.flatMap((x) => intersection(edge.get(e.id)!, edge.get(x.id)!));
      if (beside.get(e.id)!.some((x) => !isChosen.has(x.id) && x.treatmentId !== e.treatmentId && !overlaps(e, x))) continue;
      // As far as it goes when there is no room for all of it. Right beside a line it runs into there is no gap to keep.
      for (const share of [1, 0.75, 0.5, 0.25]) {
        const w = e.widthMm + deltaMm * share;
        if (totalArea(difference(line(e, w), joints.length ? union(free, offset(joints, w / 2)) : free)) > 1e-3) continue;
        width.set(e.id, w);
        break;
      }
    }
    // All new widths together may not close a hole either.
    const lines = chosen.filter((e) => width.has(e.id));
    if (lines.length && countHoles(union(body, lines.flatMap((e) => line(e, width.get(e.id)!)))) < countHoles(union(body, []))) width.clear();
    const shares = near.some((e) => beside.get(e.id)?.length) ? shareByNearest(difference(room, body), near.map((e) => shape.get(e.id)!), by + EDGE) : [];
    near.forEach((e, k) => {
      if (!isChosen.has(e.id) || e.kind === 'stroke') return;
      const own = alone(e, room);
      if (own) return void next.set(e.id, own);
      const mine = shape.get(e.id)!;
      let now = shares[k]!.length ? touching(union(mine, offset(shares[k]!, 2e-4)), mine, 1e-9) : mine;
      const all = bounds(now);
      for (const x of near) if (x !== e && !apart(all, box.get(x.id))) now = union(difference(now, shape.get(x.id)!), overlaps(e, x) ? mine : []);
      for (const x of lines) if (beside.get(e.id)!.includes(x) && !overlaps(e, x)) now = difference(now, line(x, width.get(x.id)!));
      next.set(e.id, now);
    });
  } else {
    const thin = chosen.some((e) => e.kind !== 'stroke') ? linesAt(planOf(d, n), -by) : body;
    for (const e of chosen) {
      if (e.kind === 'stroke') {
        const w = Math.max(min, e.widthMm + deltaMm);
        if (w < e.widthMm - 1e-9) width.set(e.id, w);
      } else next.set(e.id, alone(e, thin) ?? intersection(shape.get(e.id)!, thin));
    }
    // A shape that stands on a line follows its edge.
    for (const e of chosen) if (width.has(e.id)) {
      const off = difference(shape.get(e.id)!, line(e, width.get(e.id)!));
      for (const x of beside.get(e.id)!) {
        const now = next.get(x.id);
        if (now && !overlaps(e, x)) next.set(x.id, union(now, intersection(off, offset(now, by + EDGE))));
      }
    }
  }
  const r = writeShapes(d, n, next, width, 0.06);
  return { changed: r.changed, blocked: [...left, ...r.blocked] };
}

/** The joined shapes with smoother edges, nowhere nearer to what is around them than the smallest gap. */
/** Where the lines of the chosen pieces are rough, looked up once for all amounts. */
const evenPlan = (n: Neighbours): SmoothPlan => evens(`${shapeKey(n.body)}|${shapeKey(n.others)}`, () => smoothPlan(n.body, contourDefaults.minGapMm, n.others));

function smoothBody(n: Neighbours, amount: number): Region[] {
  return smoothed(`${shapeKey(n.body)}|${shapeKey(n.others)}|${amount}`, () => {
    let now = smoothLines(n.body, { amount, minWidthMm: minWidth(), minGapMm: contourDefaults.minGapMm }, false, evenPlan(n));
    const close = n.others.length ? intersection(difference(now, n.body), offset(n.others, contourDefaults.minGapMm)) : [];
    if (totalArea(close) > 1e-4) now = difference(now, close);
    return now;
  });
}

/**
 * Take wobble, kinks and thickened ends out of the edges of the chosen pieces: `amount` from 0 (as
 * they are) to 1. Corners stay sharp, lines stay thick enough to print, and pieces keep touching or
 * keep apart as they were (contours/lines.ts).
 */
export function smoothPieces(d: CookieDesign, ids: readonly string[], amount: number): { changed: string[]; blocked: string[] } {
  const n = neighbours(d, ids), { chosen, isChosen, near, shape, beside, body } = n;
  const left = ids.filter((id) => !isChosen.has(id));
  if (!(amount > 0) || !chosen.length) return { changed: [], blocked: left };
  const next = new Map<string, Region[]>(), done: string[] = [];
  if (chosen.some((e) => e.kind !== 'stroke')) {
    const now = smoothBody(n, amount);
    const shares = near.some((e) => beside.get(e.id)?.length) ? shareByNearest(difference(now, body), near.map((e) => shape.get(e.id)!), 0.5) : [];
    near.forEach((e, k) => {
      if (!isChosen.has(e.id) || e.kind === 'stroke') return;
      const mine = shape.get(e.id)!;
      if (!beside.get(e.id)!.length) return void next.set(e.id, touching(now, mine, 1e-6));
      const kept = intersection(mine, now);
      let mineNow = shares[k]!.length ? touching(union(kept, offset(shares[k]!, 2e-4)), kept, 1e-9) : kept;
      for (const x of near) if (x !== e && !isChosen.has(x.id)) mineNow = difference(mineNow, shape.get(x.id)!);
      next.set(e.id, mineNow);
    });
  }
  for (const e of chosen) if (e.kind === 'stroke' && !beside.get(e.id)!.length) {
    const pts = e.path.points.map((q) => [q.at[0], q.at[1]] as XY);
    const f = contourDefaults.fair, now = fairPolygon(pts, pts.map(() => true), e.path.closed, { grainMm: 0.12, toleranceMm: 0.24 * amount, waveMm: 1 + 2.4 * amount, cornerAngleDeg: 40, tipsAsTheyAre: true, sagMm: f.sagMm, turnDeg: f.turnDeg, pieceMm: f.pieceMm });
    if (!now) continue;
    e.path = { ...e.path, points: now.map((at) => ({ id: newId('n'), at: [at[0], at[1]] as XY })) };
    done.push(e.id);
  }
  const r = writeShapes(d, n, next, new Map(), 2e-3);
  return { changed: [...done, ...r.changed.filter((id) => !done.includes(id))], blocked: [...left, ...r.blocked.filter((id) => !done.includes(id))] };
}

/** What is inside a piece: as it was drawn, nothing cut out of it, or only a ring along its edge. */
export type Inside = 'drawn' | 'filled' | 'hollow';
/** The points of a piece. */
export type PieceShape = Pick<Exclude<DesignEntity, { kind: 'stroke' }>, 'outer' | 'holes'> | Pick<Extract<DesignEntity, { kind: 'stroke' }>, 'path' | 'widthMm'>;
/** What was asked of a piece's lines, and the piece as it was before the first change (W-66). */
export interface LineMark {
  was: PieceShape;
  /** Thicker on each side (mm); below 0 thinner. */
  byMm: number;
  /** 0 to 1. */
  smooth: number;
  inside: Inside;
  /** Thickness of the ring of a hollow piece (mm). */
  ringMm: number;
}

export const pieceShape = (e: DesignEntity): PieceShape => (e.kind === 'stroke' ? { path: e.path, widthMm: e.widthMm } : { outer: e.outer, holes: e.holes });

const plainMark = (m: LineMark) => m.byMm === 0 && m.smooth === 0 && m.inside === 'drawn';

/** The design with the marked pieces as they were, filled where asked. */
function restored(d: CookieDesign, marks: Readonly<Record<string, LineMark>>): void {
  for (const e of d.entities) {
    const m = marks[e.id];
    if (!m) continue;
    Object.assign(e, structuredClone(m.was));
    if (e.kind !== 'stroke' && m.inside !== 'drawn') e.holes = [];
  }
}

/** Pieces of the marks that share a value. */
function groups(marks: Readonly<Record<string, LineMark>>, of: (m: LineMark) => number): [number, string[]][] {
  const out = new Map<number, string[]>();
  for (const [id, m] of Object.entries(marks)) out.set(of(m), [...(out.get(of(m)) ?? []), id]);
  return [...out].filter(([v]) => v !== 0);
}

/**
 * Give every marked piece the thickness, smoothness and inside its mark asks for, worked out from
 * the piece as it was. Marks that ask for nothing give the old points back.
 */
export function applyLineMarks(d: CookieDesign, marks: Readonly<Record<string, LineMark>>): void {
  restored(d, marks);
  for (const [amount, ids] of groups(marks, (m) => m.smooth)) smoothPieces(d, ids, amount);
  for (const [by, ids] of groups(marks, (m) => (m.inside === 'hollow' ? 0 : m.byMm))) changeLineWidth(d, ids, 2 * by);
  for (const e of d.entities) if (e.kind !== 'stroke' && marks[e.id]?.inside === 'hollow') {
    const ring = outerRing(pieceRegion(e)!, Math.max(minWidth(), marks[e.id]!.ringMm), contourDefaults.minGapMm);
    e.holes = ring.holes.map((h) => ({ id: newId('c'), segments: h.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) }));
  }
  // A piece that goes back may find that another has grown into its place since.
  for (const [id, m] of Object.entries(marks)) {
    const e = d.entities.find((x) => x.id === id);
    if (!e || e.kind === 'stroke' || e.excluded || e.locked || !plainMark(m)) continue;
    const mine = asRegions(e), over = d.entities.filter((x) => !marks[x.id] && !x.excluded && x.treatmentId === e.treatmentId).flatMap(asRegions);
    const hit = touching(over, mine, 1e-3);
    if (!hit.length || !d.entities.some((x) => x !== e && !marks[x.id])) continue;
    const rest = difference(mine, offset(hit, contourDefaults.minGapMm)).filter((g) => totalArea([g]) > 0.01);
    if (rest.length === 1 && rest[0]!.holes.length === e.holes.length) replaceGeometry(d, e, rest);
  }
}

/** What the sliders need to know about the chosen pieces as they were. */
export interface LineFacts {
  /** Thickness of the usual line (mm); null when the pieces are filled areas only. */
  widthMm: number | null;
  varied: boolean;
  /** These are drawn lines of one width, so it is not a measurement. */
  exact: boolean;
  /** Share of the lines that can follow, for each step thinner or thicker on each side (contours `PLAN_STEP_MM`). */
  thinner: number[];
  thicker: number[];
  /** Some of the pieces are filled areas, which keep their size. */
  areas: boolean;
  /** Thickest ring each chosen shape can have (mm); below the thinnest line it is too small to be hollow. */
  rings: Record<string, number>;
  /** The usual line of the whole picture (mm), for a new ring. */
  pictureMm: number | null;
  /** Smooth lines has something to do. */
  rough: boolean;
}

export function lineFacts(design: CookieDesign, marks: Readonly<Record<string, LineMark>>): LineFacts {
  const d = structuredClone(design);
  restored(d, Object.fromEntries(Object.entries(marks).map(([id, m]) => [id, m.inside === 'hollow' ? m : { ...m, inside: 'drawn' as const }])));
  const ids = Object.keys(marks), lineIds = ids.filter((id) => marks[id]!.inside !== 'hollow');
  const shapes = d.entities.filter((e) => ids.includes(e.id) && e.kind !== 'stroke');
  const n = neighbours(d, lineIds), p = n.chosen.length ? planOf(d, n) : null;
  // Drawn lines of one width have exactly that.
  const drawn = new Set(n.chosen.map((e) => (e.kind === 'stroke' ? e.widthMm : null))), one = drawn.size === 1 ? [...drawn][0]! : null;
  // Looked up now, so that the first step of Smooth lines is as quick as the rest.
  const rough = n.chosen.some((e) => e.kind === 'stroke') || (!!p?.lines.length && evenPlan(n).rough.stretches.length > 0);
  return {
    rough, areas: !!p?.areas.length, exact: one !== null, widthMm: one ?? p?.widthMm ?? null, varied: one === null && (p?.varied ?? false), thinner: p?.thinner ?? [], thicker: p?.thicker ?? [],
    rings: Object.fromEntries(shapes.map((e) => [e.id, thickestRing(pieceRegion(e)!, contourDefaults.minGapMm)])),
    pictureMm: p?.widthMm ?? (shapes.length ? usualLineWidth(joinTouching(d.entities.filter((e) => !e.excluded).flatMap(asRegions))) : null),
  };
}

/** One move of a slider or press of a button. */
export interface LineChange { widthMm?: number; smooth?: number; inside?: Inside }

const tenth = (mm: number) => Math.round(mm * 10) / 10;
/** Thickness of the pieces' lines as they were, as the slider shows it: a drawn line exactly, others to a tenth. */
export const startWidth = (f: LineFacts): number | null => (f.widthMm === null || f.exact ? f.widthMm : tenth(f.widthMm));
/** Whether a piece has the room for a ring and an open middle. */
export const canBeHollow = (f: LineFacts, id: string): boolean => (f.rings[id] ?? 0) >= minWidth();

/** The marks after a change. A piece that is too small to be hollow stays as it is. */
export function changeMarks(marks: Readonly<Record<string, LineMark>>, f: LineFacts, c: LineChange): Record<string, LineMark> {
  const start = startWidth(f), min = minWidth();
  return Object.fromEntries(Object.entries(marks).map(([id, was]) => {
    const m = { ...was };
    if (c.smooth !== undefined) m.smooth = c.smooth;
    if (c.inside && 'outer' in m.was && (c.inside !== 'hollow' || canBeHollow(f, id))) {
      m.inside = c.inside === 'filled' && !m.was.holes.length ? 'drawn' : c.inside;
      if (c.inside === 'hollow') m.ringMm ||= Math.min(f.rings[id]!, Math.max(min, tenth(f.pictureMm ?? min)));
    }
    if (c.widthMm !== undefined) {
      if (m.inside === 'hollow') m.ringMm = Math.max(min, Math.min(f.rings[id] ?? c.widthMm, c.widthMm));
      else if (start !== null) m.byMm = Math.round((c.widthMm - start) * 5e5) / 1e6;
    }
    return [id, m];
  }));
}

/** Share of the lines that can be this much thicker on each side (below 0 thinner): the others would stay behind. */
export const shareThatFollows = (f: LineFacts, byMm: number): number =>
  Math.abs(byMm) < 0.01 ? 1 : ((byMm < 0 ? f.thinner : f.thicker)[Math.round(Math.abs(byMm) / PLAN_STEP_MM) - 1] ?? 1);

/** What the sliders show for these marks: values, ends, and what a line cannot do. */
export interface LineView {
  /** Thickness (mm); null when there is no line to change. */
  widthMm: number | null;
  about: boolean;
  ends: [number, number];
  /** 0 to 1. */
  smooth: number;
  /** What all shapes have inside; null when they differ, or when there are no shapes. */
  inside: Inside | null;
  /** The choices there are. Empty for drawn lines, which have no inside. */
  choices: Inside[];
  tooSmall: boolean;
  note: 'thinnest' | 'room' | 'areas' | 'filled' | 'island' | 'even' | null;
}

export function lineView(marks: Readonly<Record<string, LineMark>>, f: LineFacts): LineView {
  const all = Object.entries(marks), start = startWidth(f), min = minWidth();
  const shapes = all.filter(([, m]) => 'outer' in m.was), hollow = shapes.filter(([, m]) => m.inside === 'hollow'), lines = all.filter(([, m]) => m.inside !== 'hollow');
  const isLine = start !== null && lines.length > 0;
  // The filled areas among them have marks too, but it is the lines that are shown.
  const by = lines[0]?.[1].byMm ?? 0, same = <T>(v: T[]) => new Set(v).size <= 1;
  const widthMm = isLine ? Math.round((start + 2 * by) * 1000) / 1000 : (hollow[0]?.[1].ringMm ?? null);
  let far = 0;
  while (far < f.thicker.length && f.thicker[far]! >= 0.75) far++;
  const most = isLine ? tenth(start + 2 * PLAN_STEP_MM * Math.max(1, far)) : Math.max(min, Math.floor(Math.min(...hollow.map(([id]) => f.rings[id] ?? min)) * 10) / 10);
  const insides = shapes.map(([, m]) => (m.inside === 'filled' || (m.inside === 'drawn' && !('outer' in m.was && m.was.holes.length)) ? 'filled' : m.inside));
  const holes = shapes.some(([, m]) => 'outer' in m.was && m.was.holes.length > 0);
  const share = !isLine ? 1 : shareThatFollows(f, by);
  return {
    widthMm, about: isLine && (f.varied || !same(lines.map(([, m]) => m.byMm))),
    ends: [isLine ? Math.min(min, start) : min, Math.max(most, widthMm ?? min)],
    smooth: all[0]?.[1].smooth ?? 0,
    // Untouched pieces are all as drawn, also when only some of them have something cut out.
    inside: !shapes.length ? null : holes && shapes.every(([, m]) => m.inside === 'drawn') ? 'drawn' : same(insides) ? insides[0]! : null,
    choices: shapes.length ? (holes ? ['drawn', 'filled', 'hollow'] : ['filled', 'hollow']) : [],
    tooSmall: shapes.length > 0 && !shapes.some(([id]) => canBeHollow(f, id)),
    note: widthMm === null ? 'filled' : share < (by < 0 ? 0.95 : 0.85) ? (by < 0 ? 'thinnest' : 'room') : hollow.length ? 'island' : isLine && by !== 0 && f.areas ? 'areas' : !f.rough && all.some(([, m]) => m.smooth > 0) ? 'even' : null,
  };
}

/**
 * Only the outlines the marks would give, quickly enough to follow a slider: the same curves as
 * `applyLineMarks`, without the last checks on gaps and joints.
 */
export function previewLineMarks(design: CookieDesign, marks: Readonly<Record<string, LineMark>>): Region[] {
  const out: Region[] = [], kinds = new Map<string, string[]>(), min = minWidth(), gap = contourDefaults.minGapMm;
  for (const [id, m] of Object.entries(marks)) { const k = `${m.smooth}|${m.inside === 'hollow' ? `ring${m.ringMm}` : m.byMm}`; kinds.set(k, [...(kinds.get(k) ?? []), id]); }
  for (const ids of kinds.values()) {
    const m = marks[ids[0]!]!, { strokes, body, key, n } = preparedFor(design, marks, ids);
    out.push(...strokes.flatMap((e) => (e.kind === 'stroke' ? asRegions({ ...e, widthMm: Math.max(min, e.widthMm + 2 * m.byMm) }) : [])));
    if (!body.length) continue;
    const quick = m.smooth > 0 ? quickSmooth(`${key}|${m.smooth}`, () => smoothLines(body, { amount: m.smooth, minWidthMm: min, minGapMm: gap }, true, evenPlan(n))) : body;
    if (m.inside === 'hollow') out.push(...quick.map((g) => outerRing(g, Math.max(min, m.ringMm), gap, 0.01)));
    else if (m.byMm === 0) out.push(...quick);
    else {
      const { plan, room } = quickPlans(key, () => { const plan = quickPlan(planOf(preparedDesign(design, marks), n)); return { plan, room: simplify(offset(plan.lines, 0.3, 0.02), 0.03) }; });
      out.push(...quickLinesAt(m.smooth > 0 ? { ...plan, body: quick, lines: m.byMm > 0 && plan.lines.length ? intersection(quick, room) : plan.lines } : plan, m.byMm));
    }
  }
  return out;
}
const quickSmooth = remembering<Region[]>(4), quickPlans = remembering<{ plan: LinePlan; room: Region[] }>(4);

interface Prepared { strokes: DesignEntity[]; body: Region[]; key: string; n: Neighbours }
/** What every step of a slider starts from; it only changes with the design and with what is inside the pieces. */
const prepared = new WeakMap<CookieDesign, Map<string, Prepared>>();
const insides = (marks: Readonly<Record<string, LineMark>>) => Object.entries(marks).map(([id, m]) => `${id}${m.inside}`).join();
function preparedDesign(design: CookieDesign, marks: Readonly<Record<string, LineMark>>): CookieDesign {
  const d = { ...design, entities: design.entities.map((e) => ({ ...e })) };
  restored(d, marks);
  return d;
}
function preparedFor(design: CookieDesign, marks: Readonly<Record<string, LineMark>>, ids: readonly string[]): Prepared {
  let of = prepared.get(design);
  if (!of) prepared.set(design, (of = new Map()));
  const name = `${insides(marks)}|${ids.join()}`;
  let r = of.get(name);
  if (!r) {
    const d = preparedDesign(design, marks), own = d.entities.filter((e) => ids.includes(e.id) && !e.excluded);
    const n = neighbours(d, own.filter((e) => e.kind !== 'stroke').map((e) => e.id));
    of.set(name, (r = { strokes: own.filter((e) => e.kind === 'stroke'), n, key: shapeKey(n.body), body: n.chosen.length ? simplify(n.body, 0.005) : [] }));
  }
  return r;
}

/**
 * Leave out the parts of the chosen pieces that are narrower than the minimum feature width (as
 * the import's "Leave them out"); a piece with nothing printable left is removed. Lines thinner than
 * the minimum are not touched here (thicken them instead). Returns the changed pieces and the area removed.
 */
export function removeThinFromPieces(d: CookieDesign, ids?: readonly string[]): { changed: string[]; removedMm2: number } {
  const w = minWidth();
  const changed: string[] = [];
  let removedMm2 = 0;
  for (const id of thinPieceIds(d, ids)) {
    const e = d.entities.find((x) => x.id === id)!;
    if (e.kind === 'stroke') continue;
    const cut = removeThinParts([pieceRegion(e)!], w);
    removedMm2 += totalArea(cut.removed);
    if (!cut.regions.length) {
      d.entities = d.entities.filter((x) => x.id !== e.id);
      continue;
    }
    changed.push(...replaceGeometry(d, e, cut.regions));
  }
  const used = new Set(d.entities.map((e) => e.treatmentId));
  d.treatments = d.treatments.filter((t) => used.has(t.id));
  return { changed, removedMm2 };
}

export type Combine = 'union' | 'subtract' | 'intersect';

/**
 * Boolean of shape pieces, in pick order: the first is the target. 'union' merges all of them,
 * 'subtract' cuts the others out of the target (they are used up, as in vector editors), 'intersect'
 * keeps only where the target overlaps the others. The result replaces the target with its height,
 * name and group; the other pieces are removed. Lines count as wide as they are drawn and become
 * shapes. Returns the new pieces' IDs.
 */
export function combinePieces(d: CookieDesign, ids: readonly string[], mode: Combine): string[] {
  const picked = ids.map((id) => d.entities.find((e) => e.id === id)).filter((e): e is DesignEntity => !!e);
  if (picked.length < 2) throw new Error('Choose at least two pieces.');
  const [target, ...rest] = picked as [DesignEntity, ...DesignEntity[]];
  const others = union(rest.flatMap(asRegions), []);
  const out = mode === 'union' ? union(asRegions(target), others) : mode === 'subtract' ? difference(asRegions(target), others) : intersection(asRegions(target), others);
  if (!out.length || totalArea(out) < 1e-6) throw new Error(mode === 'intersect' ? 'The pieces do not overlap.' : 'Nothing would be left.');
  const group = out.length > 1 ? (target.groupId ?? newId('g')) : target.groupId;
  // A new shape: no longer one of the lines of an Ungroup (state/lineGroups.ts).
  const source = target.source && { ...target.source };
  delete source?.label;
  const next: DesignEntity[] = out.map((g, k) => ({
    treatmentId: target.treatmentId, ...(group ? { groupId: group } : {}), ...(source ? { source } : {}),
    id: newId('e'), name: out.length > 1 ? `${target.name ?? 'Piece'} ${k + 1}` : (target.name ?? 'Piece'),
    outer: { id: newId('c'), segments: g.outer.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) },
    holes: g.holes.map((h) => ({ id: newId('c'), segments: h.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) })),
  }));
  const drop = new Set(rest.map((e) => e.id));
  const i = d.entities.indexOf(target);
  d.entities.splice(i, 1, ...next);
  d.entities = d.entities.filter((e) => !drop.has(e.id));
  const used = new Set(d.entities.map((e) => e.treatmentId));
  d.treatments = d.treatments.filter((t) => used.has(t.id));
  return next.map((x) => x.id);
}

/**
 * Turn solid region pieces into outlines: keep a band `wallMm` wide inside each piece's edge (and
 * around its holes) and remove the rest. The outer size does not change. Pieces too narrow to leave
 * anything inside are skipped. The wall may not be below the standard's minimum feature width.
 * Returns the IDs of the pieces that replaced the converted ones (one group per converted piece).
 */
export function outlinePieces(d: CookieDesign, ids: readonly string[], wallMm: number = studioDefaults.borderWidthMm): { made: string[]; skipped: number } {
  if (!(wallMm >= contourDefaults.minFeatureWidthMm)) throw new Error(`The outline must be at least ${contourDefaults.minFeatureWidthMm} mm wide to print.`);
  const made: string[] = [];
  let skipped = 0;
  for (const id of ids) {
    const i = d.entities.findIndex((e) => e.id === id);
    const e = d.entities[i];
    if (!e || e.kind === 'stroke') continue;
    const r: Region = { outer: ringOf(e.outer), holes: e.holes.map(ringOf) };
    const inner = offset([r], -wallMm);
    if (!inner.length || totalArea(inner) < 1e-6) {
      skipped++;
      continue;
    }
    const band = difference([r], inner);
    const group = band.length > 1 ? (e.groupId ?? newId('g')) : e.groupId;
    const next: DesignEntity[] = band.map((g, k) => ({
      treatmentId: e.treatmentId, ...(group ? { groupId: group } : {}), ...(e.source ? { source: e.source } : {}),
      id: newId('e'), name: band.length > 1 ? `${e.name ?? 'Piece'} outline ${k + 1}` : `${e.name ?? 'Piece'} outline`,
      outer: { id: newId('c'), segments: g.outer.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) },
      holes: g.holes.map((h) => ({ id: newId('c'), segments: h.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) })),
    }));
    d.entities.splice(i, 1, ...next);
    made.push(...next.map((x) => x.id));
  }
  return { made, skipped };
}

/**
 * Turn region pieces into editable lines: each drawn line becomes a stroke piece (centreline and
 * width) and anything too wide to be a line stays a filled piece. Pieces that cannot be rebuilt
 * within tolerance are left exactly as they were. All results share one group with the original's
 * name and treatment. Returns the new pieces' IDs (empty if nothing converted).
 */
export function convertToLines(d: CookieDesign, ids: readonly string[], maxWidthMm = studioDefaults.lineMaxWidthMm): string[] {
  const made: string[] = [];
  for (const id of ids) {
    const i = d.entities.findIndex((e) => e.id === id);
    const e = d.entities[i];
    if (!e || e.kind === 'stroke') continue;
    const r = centrelines({ outer: ringOf(e.outer), holes: e.holes.map(ringOf) }, { maxWidthMm });
    if (!r.paths.length) continue;
    const group = e.groupId ?? newId('g');
    const base = { treatmentId: e.treatmentId, groupId: group, ...(e.source ? { source: e.source } : {}) };
    const name = e.name ?? 'Piece';
    const next: DesignEntity[] = [
      ...r.paths.map((p, k): DesignEntity => ({
        ...base, id: newId('e'), name: `${name} line ${k + 1}`, kind: 'stroke', widthMm: p.widthMm, cap: 'round',
        path: { id: newId('p'), closed: p.closed, points: p.points.map((q) => ({ id: newId('q'), at: [q[0], q[1]] as XY })) },
      })),
      ...r.residual.map((g, k): DesignEntity => ({
        ...base, id: newId('e'), name: `${name} part ${k + 1}`,
        outer: { id: newId('c'), segments: g.outer.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) },
        holes: g.holes.map((h) => ({ id: newId('c'), segments: h.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) })),
      })),
    ];
    d.entities.splice(i, 1, ...next);
    made.push(...next.map((x) => x.id));
  }
  return made;
}

const strokePath = (e: DesignEntity): Path | null => (e.kind === 'stroke' ? { closed: e.path.closed, points: e.path.points.map((q) => [q.at[0], q.at[1]] as XY) } : null);

/** The line piece nearest to `at`, and how far away it is (mm). */
export function nearestLine(d: CookieDesign, at: XY, among?: readonly string[]): { id: string; distance: number; point: XY } | null {
  let best: { id: string; distance: number; point: XY } | null = null;
  for (const e of d.entities) {
    if (among && !among.includes(e.id)) continue;
    const p = strokePath(e);
    if (!p || e.excluded) continue;
    const n = nearestOnPath(p, at);
    if (!best || n.distance < best.distance) best = { id: e.id, distance: n.distance, point: [n.point[0], n.point[1]] };
  }
  return best;
}

/** The part of a line between two picked points (any points along it, not only its nodes). */
export function lineSpan(d: CookieDesign, id: string, a: XY, b: XY, side: ClosedSide = 'forward'): XY[] {
  const e = d.entities.find((x) => x.id === id);
  const p = e && strokePath(e);
  if (!p) return [];
  return spanBetween(p, nearestOnPath(p, a).pos, nearestOnPath(p, b).pos, side).map((q) => [q[0], q[1]] as XY);
}

/**
 * Delete the part of a line between two picked points and keep the rest as line pieces with the
 * same width, height and group. On a closed line `side` picks which of the two parts goes.
 * Returns the remaining pieces' IDs.
 */
export function cutLine(d: CookieDesign, id: string, a: XY, b: XY, side: ClosedSide = 'forward'): string[] {
  const i = d.entities.findIndex((x) => x.id === id);
  const e = d.entities[i];
  const p = e && strokePath(e);
  if (!e || !p || e.kind !== 'stroke') throw new Error('Pick two points on a line.');
  const pa = nearestOnPath(p, a).pos, pb = nearestOnPath(p, b).pos;
  const rest = removeSpan(p, pa, pb, side);
  const next: DesignEntity[] = rest.map((r, k) => ({
    ...structuredClone(e), id: newId('e'), name: rest.length > 1 ? `${e.name ?? 'Line'} ${k + 1}` : (e.name ?? 'Line'),
    path: { id: newId('p'), closed: r.closed, points: r.points.map((q) => ({ id: newId('q'), at: [q[0], q[1]] as XY })) },
  }));
  d.entities.splice(i, 1, ...next);
  return next.map((x) => x.id);
}

const pathPoints = (r: Path) => ({ id: newId('p'), closed: r.closed, points: r.points.map((q) => ({ id: newId('q'), at: [q[0], q[1]] as XY })) });

/**
 * Join open line pieces into one line: each step connects the two nearest free ends (a straight
 * segment bridges any gap). The joined line keeps the first piece's width, height and name.
 * Returns the joined piece's id, or null if fewer than two open lines were given.
 */
export function joinLines(d: CookieDesign, ids: readonly string[]): string | null {
  const lines = d.entities.filter((e) => ids.includes(e.id) && e.kind === 'stroke' && !e.path.closed && !e.locked);
  if (lines.length < 2) return null;
  const first = lines[0]!;
  let path = strokePath(first)!;
  const rest = lines.slice(1).map((e) => strokePath(e)!);
  while (rest.length) {
    let best = -1, bestPath: Path | null = null, bestGap = Infinity;
    rest.forEach((r, k) => {
      const A = path.points, B = r.points;
      const gap = Math.min(...[[A.at(-1)!, B[0]!], [A.at(-1)!, B.at(-1)!], [A[0]!, B.at(-1)!], [A[0]!, B[0]!]].map(([u, v]) => Math.hypot(u![0] - v![0], u![1] - v![1])));
      if (gap < bestGap) { bestGap = gap; best = k; bestPath = joinPaths(path, r, Infinity); }
    });
    path = bestPath!;
    rest.splice(best, 1);
  }
  const joined: DesignEntity = { ...structuredClone(first), id: newId('e'), path: pathPoints(path) } as DesignEntity;
  const at = d.entities.indexOf(first);
  d.entities = d.entities.filter((e) => !lines.includes(e));
  d.entities.splice(Math.min(at, d.entities.length), 0, joined);
  return joined.id;
}

/** Close open line pieces: ends that meet merge, else a straight segment closes the loop. Returns how many closed. */
export function closeLines(d: CookieDesign, ids: readonly string[]): number {
  let n = 0;
  for (const e of d.entities) {
    if (!ids.includes(e.id) || e.kind !== 'stroke' || e.path.closed || e.locked || e.path.points.length < 3) continue;
    e.path = pathPoints(closePath(strokePath(e)!, 1e-6));
    n++;
  }
  return n;
}

/** The open or closed line piece `id`, or an error a user can act on. */
function linePiece(d: CookieDesign, id: string) {
  const e = d.entities.find((x) => x.id === id);
  if (!e || e.kind !== 'stroke') throw new Error('Select one line.');
  if (e.locked) throw new Error('That line is locked.');
  return e;
}

/** Move point `k` of line `id` to `at`. */
export function movePathPoint(d: CookieDesign, id: string, k: number, at: XY): void {
  const q = linePiece(d, id).path.points[k];
  if (!q) throw new Error('No such point on the line.');
  q.at = [at[0], at[1]];
}

/** Add a point on line `id` at the place nearest `at` (between the two points around it). Returns its index. */
export function insertPathPoint(d: CookieDesign, id: string, at: XY): number {
  const e = linePiece(d, id);
  const pos = nearestOnPath(strokePath(e)!, at);
  if (pos.pos.t <= 1e-9 || pos.pos.t >= 1 - 1e-9) return pos.pos.t <= 1e-9 ? pos.pos.seg : (pos.pos.seg + 1) % e.path.points.length;
  e.path.points.splice(pos.pos.seg + 1, 0, { id: newId('q'), at: [pos.point[0], pos.point[1]] });
  return pos.pos.seg + 1;
}

/** Remove point `k` of line `id`; a line keeps at least 2 points (a closed one 3). */
export function deletePathPoint(d: CookieDesign, id: string, k: number): void {
  const e = linePiece(d, id);
  if (e.path.points.length <= (e.path.closed ? 3 : 2)) throw new Error(e.path.closed ? 'A closed line needs at least 3 points.' : 'A line needs at least 2 points.');
  if (!e.path.points[k]) throw new Error('No such point on the line.');
  e.path.points.splice(k, 1);
}

/**
 * Split line `id` at the place nearest `at`: an open line becomes two lines meeting there, a closed
 * line opens there. Returns the ids of the resulting lines.
 */
export function splitLine(d: CookieDesign, id: string, at: XY): string[] {
  const e = linePiece(d, id);
  const p = strokePath(e)!;
  const parts = splitAt(p, nearestOnPath(p, at).pos).filter((r) => r.points.length >= 2);
  if (!parts.length || (parts.length === 1 && !p.closed)) throw new Error('Pick a place along the line, not at its end.');
  const i = d.entities.indexOf(e);
  const next: DesignEntity[] = parts.map((r, k) => ({ ...structuredClone(e), id: newId('e'), name: parts.length > 1 ? `${e.name ?? 'Line'} ${k + 1}` : (e.name ?? 'Line'), path: pathPoints(r) } as DesignEntity));
  d.entities.splice(i, 1, ...next);
  return next.map((x) => x.id);
}

const lockedOf = (d: CookieDesign, ids: readonly string[]) => d.entities.some((e) => ids.includes(e.id) && e.locked);

/** Give the chosen pieces one group: they then select and move together, and stay separate pieces. */
export function groupPieces(d: CookieDesign, ids: readonly string[]): void {
  const chosen = d.entities.filter((e) => ids.includes(e.id));
  if (chosen.length < 2) throw new Error('Choose at least two pieces.');
  if (lockedOf(d, ids)) throw new Error('One of these pieces is locked. Unlock it first.');
  const left = chosen.map((e) => e.groupId);
  const groupId = newId('g');
  for (const e of chosen) e.groupId = groupId;
  dropLoneGroups(d, left);
}

/** Take the groups of the chosen pieces apart. Locked pieces keep theirs. */
export function ungroupPieces(d: CookieDesign, ids: readonly string[]): void {
  const groups = new Set(d.entities.filter((e) => ids.includes(e.id) && e.groupId).map((e) => e.groupId));
  for (const e of d.entities) if (e.groupId && groups.has(e.groupId) && !e.locked) delete e.groupId;
}

/** What can be done with these pieces together. Locked pieces stay out of it, and hidden ones would come back by merging. */
export function groupChoices(d: CookieDesign, ids: readonly string[]): { group: boolean; ungroup: boolean; merge: boolean } {
  const chosen = d.entities.filter((e) => ids.includes(e.id));
  const g = chosen[0]?.groupId;
  const free = !chosen.some((e) => e.locked);
  return {
    group: free && chosen.length > 1 && !(g && chosen.every((e) => e.groupId === g)),
    ungroup: free && chosen.some((e) => e.groupId),
    merge: free && chosen.length > 1 && !chosen.some((e) => e.excluded),
  };
}

/** A group one piece is left of is no group any more. Only the groups this edit took pieces from. */
function dropLoneGroups(d: CookieDesign, groups: readonly (string | undefined)[]): void {
  for (const g of new Set(groups)) {
    const left = g ? d.entities.filter((e) => e.groupId === g) : [];
    if (left.length === 1 && !left[0]!.locked) delete left[0]!.groupId;
  }
}

/** Names for the parts of a piece: "Leg 2", "Leg 3"; a part of "Leg 2" is again a "Leg". */
export function partNames(d: CookieDesign, e: DesignEntity, n: number): string[] {
  const taken = new Set(d.entities.filter((x) => x !== e).map((x) => x.name));
  const name = e.name ?? 'Piece', stem = name.replace(/ \d+$/, '');
  // A number is part of the name ("Route 66") unless other pieces count on from the same word.
  const counted = [...taken].some((x) => x?.startsWith(`${stem} `) && /^\d+$/.test(x.slice(stem.length + 1)));
  const base = (counted ? stem : name).slice(0, 60) || 'Piece';
  const out: string[] = [];
  for (let k = 1; out.length < n; k++) if (!taken.has(`${base} ${k}`)) out.push(`${base} ${k}`);
  return out;
}

type Part = { region: Region } | { path: Path };

/** What one piece becomes after a cut or the eraser; parts of it leave its group, so each can be picked by itself. */
function putParts(d: CookieDesign, e: DesignEntity, parts: Part[]): string[] {
  const many = parts.length > 1;
  const names = many ? partNames(d, e, parts.length) : [e.name ?? 'Piece'];
  const next = parts.map((g, k): DesignEntity => {
    const base = {
      id: newId('e'), name: names[k]!, treatmentId: e.treatmentId,
      ...(e.groupId && !many ? { groupId: e.groupId } : {}), ...(e.source ? { source: e.source } : {}),
    };
    if ('path' in g) return { ...base, kind: 'stroke', widthMm: e.kind === 'stroke' ? e.widthMm : minWidth(), cap: e.kind === 'stroke' ? e.cap : 'round', path: pathPoints(g.path) };
    const ring = (r: readonly (readonly [number, number])[]): DesignContour => ({ id: newId('c'), segments: r.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as XY })) });
    return { ...base, outer: ring(g.region.outer), holes: g.region.holes.map(ring) };
  });
  d.entities.splice(d.entities.indexOf(e), 1, ...next);
  return next.map((x) => x.id);
}

export interface HandEdit {
  /** The pieces that took the place of the changed ones. */
  made: string[];
  changed: number;
  /** Pieces under the stroke that stayed as they were: not cut all the way through. */
  whole: number;
  /** Of those, the ones this cut went right through in one place: a loop, which comes apart with a second cut. */
  loops: string[];
  locked: number;
  /** The change was left out: a shape would have fallen apart. */
  tooFar?: boolean;
  /** The pointer came back to where it started. */
  still?: boolean;
}

/** Cuts through one side of a loop that have freed nothing yet, by piece. */
export type WaitingCuts = Readonly<Record<string, readonly CutLine[]>>;

/** Hidden pieces are never cut or erased: nobody can see it happen. */
const reachable = (d: CookieDesign, ids?: readonly string[]) => d.entities.filter((e) => !e.excluded && (!ids || ids.includes(e.id)));

/** A sliver nobody can see or print, left where a stroke ran along an edge. */
const SLIVER_MM = 0.1;
const isSliver = (g: Region) => !offset([g], -SLIVER_MM / 2).length;

/**
 * Cut the pieces (all of them, or `ids`) along a straight line. A piece with cuts waiting is cut
 * along those as well, so two cuts through a loop free the part between them. The parts touch each
 * other exactly, and the stamp is the same solid until one of them is moved, deleted or changed.
 */
export function slicePieces(d: CookieDesign, line: CutLine, ids?: readonly string[], waiting: WaitingCuts = {}): HandEdit {
  const out: HandEdit = { made: [], changed: 0, whole: 0, loops: [], locked: 0 };
  const left: (string | undefined)[] = [];
  for (const e of reachable(d, ids)) {
    let parts: Part[] = [];
    let loop = false;
    if (e.kind === 'stroke') {
      const p = strokePath(e)!;
      const cut = slicePath(p, line[0], line[1]);
      if (!cut.length || cut[0] === p) continue;
      parts = cut.map((path) => ({ path }));
    } else {
      const g = pieceRegion(e)!;
      let cut = sliceRegion(g, [line]);
      if (!cut.touched) continue;
      loop = cut.across;
      const before = waiting[e.id];
      if (loop && before?.length && cut.parts.length < 2) cut = sliceRegion(g, [...before, line]);
      const solid = cut.parts.filter((x) => !isSliver(x));
      if (solid.length > 1) parts = solid.map((region) => ({ region }));
      // Only a sliver came off along the edge: nothing worth a cut, and not a loop either.
      else if (cut.parts.length > 1) loop = false;
    }
    if (e.locked) out.locked++;
    else if (!parts.length) {
      out.whole++;
      if (loop) out.loops.push(e.id);
    } else {
      left.push(e.groupId);
      out.made.push(...putParts(d, e, parts));
      out.changed++;
    }
  }
  dropLoneGroups(d, left);
  return out;
}

/**
 * Rub out what lies under an eraser `widthMm` wide dragged through `pts`. Crumbs too small to print
 * go with it. A line that is rubbed out becomes a shape, because its edge is no longer even.
 */
export function erasePieces(d: CookieDesign, pts: readonly XY[], widthMm: number, ids?: readonly string[]): HandEdit {
  const out: HandEdit = { made: [], changed: 0, whole: 0, loops: [], locked: 0 };
  const rubbed = eraserArea(pts, widthMm);
  if (!rubbed.length) return out;
  const crumb = (minWidth() / 2) ** 2;
  const left: (string | undefined)[] = [];
  for (const e of reachable(d, ids)) {
    const was = asRegions(e);
    if (totalArea(intersection(was, rubbed)) < 1e-4) continue;
    if (e.locked) {
      out.locked++;
      continue;
    }
    const rest = difference(was, rubbed).filter((g) => totalArea([g]) >= crumb && !isSliver(g));
    out.changed++;
    left.push(e.groupId);
    if (rest.length) out.made.push(...putParts(d, e, rest.map((region) => ({ region }))));
    else d.entities.splice(d.entities.indexOf(e), 1);
  }
  dropLoneGroups(d, left);
  const used = new Set(d.entities.map((e) => e.treatmentId));
  d.treatments = d.treatments.filter((t) => used.has(t.id));
  return out;
}

/** A drawn line keeps few points, so they can still be dragged one by one. */
const PUSHED_LINE_TOL_MM = 0.02;

/** The path with only the points its shape needs (Douglas-Peucker). Points that did not move and the ends stay. */
function fewer(pts: readonly (readonly [number, number])[], before: readonly XY[]): XY[] {
  const still = new Set(before.map((p) => p.join()));
  const keep = pts.map((p, i) => i === 0 || i === pts.length - 1 || still.has(p.join()));
  const part = (a: number, b: number) => {
    const p = pts[a]!, q = pts[b]!, dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy;
    let far = PUSHED_LINE_TOL_MM / 2, at = -1;
    for (let i = a + 1; i < b; i++) {
      const c = pts[i]!, t = l ? Math.min(1, Math.max(0, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l)) : 0;
      const off = Math.hypot(c[0] - p[0] - t * dx, c[1] - p[1] - t * dy);
      if (off > far) [far, at] = [off, i];
    }
    if (at < 0) return;
    keep[at] = true;
    part(a, at);
    part(at, b);
  };
  for (let a = 0, b = 1; b < pts.length; b++) if (keep[b]) {
    part(a, b);
    a = b;
  }
  return pts.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
}

/**
 * The pieces (all in reach, or those of `ids`) bent by a push. The design is not changed: the view
 * shows the result while the pointer is still down (it needs no IDs: `name`). Locked pieces stay and are counted.
 */
export function pushedPieces(d: CookieDesign, push: Push, ids?: readonly string[], name: (kind: string) => string = newId): { pieces: DesignEntity[]; locked: number } {
  const edges = (pts: readonly XY[], closed: boolean) => pts.some((p, i) => (i + 1 < pts.length || closed) && pushReaches(p, pts[(i + 1) % pts.length]!, push));
  const rings = (e: DesignEntity) => (e.kind === 'stroke' ? [{ pts: e.path.points.map((q) => q.at), closed: e.path.closed }] : [e.outer, ...e.holes].map((c) => ({ pts: c.segments.map((s) => s.start), closed: true })));
  const hit = reachable(d, ids).map((e) => ({ e, rings: rings(e) })).filter((x) => x.rings.some((r) => edges(r.pts, r.closed)));
  const free = hit.filter((x) => !x.e.locked);
  // Shapes share the points where they touch, so they bend as one. Drawn lines have an edge of their own.
  const shapes = free.filter((x) => x.e.kind !== 'stroke'), shared = shareContacts(shapes.flatMap((x) => x.rings));
  let k = 0;
  const pieces = free.map(({ e, rings: own }): DesignEntity => {
    if (e.kind === 'stroke') return { ...e, path: { ...e.path, points: fewer(pushPath(own[0]!.pts, own[0]!.closed, push, PUSHED_LINE_TOL_MM), own[0]!.pts).map((at) => ({ id: name('p'), at: [at[0], at[1]] as XY })) } };
    const bent = own.map((): DesignContour => ({ id: name('c'), segments: pushPath(shared[k++]!, true, push).map((q) => ({ id: name('s'), start: [q[0], q[1]] as XY })) }));
    return { ...e, outer: bent[0]!, holes: bent.slice(1) };
  });
  return { pieces, locked: hit.length - free.length };
}

/** Bend the pieces (see `pushedPieces`). Nothing changes when a shape would fall apart or lose a hole. */
export function pushPieces(d: CookieDesign, push: Push, ids?: readonly string[]): HandEdit & { tooFar: boolean } {
  if (Math.hypot(push.to[0] - push.from[0], push.to[1] - push.from[1]) < 1e-4) return { made: [], changed: 0, whole: 0, loops: [], locked: 0, tooFar: false, still: true };
  const { pieces, locked } = pushedPieces(d, push, ids);
  const out = { made: [] as string[], changed: 0, whole: 0, loops: [], locked, tooFar: false };
  for (const e of pieces) if (e.kind === 'stroke') {
    if (countHoles(union(asRegions(e), [])) !== countHoles(union(asRegions(d.entities.find((x) => x.id === e.id)!), []))) return { ...out, tooFar: true };
  } else {
    const g = pieceRegion(e)!, clean = union([g], []);
    if (clean.length !== 1 || clean[0]!.holes.length !== g.holes.length) return { ...out, tooFar: true };
  }
  for (const e of pieces) {
    d.entities[d.entities.findIndex((x) => x.id === e.id)] = e;
    out.made.push(e.id);
    out.changed++;
  }
  return out;
}

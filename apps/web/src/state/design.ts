/**
 * Design edits for stamps (schema 14): every manual tool (and later the AI) changes a copy of the
 * design, regenerates the outlines with contours `designArtwork`, and commits both through
 * `commands.setStampDesign` in one undo step. Nothing is committed when any step reports a problem.
 */
import { designArtwork, type Region } from '@charm-studio/contours';
import { stampDefaults } from '@charm-studio/defaults';
import { commands, designFromOutlines, type CookieDesign, type DesignContour, type DesignEntity, type DesignIssue, type DesignSource, type StampNode, type Treatment } from '@charm-studio/document';
import { newId } from '@charm-studio/core';
import { docStore } from './app';

export type DesignResult = { ok: true } | { ok: false; message: string };

const fail = (issues: { message: string }[]): DesignResult => ({ ok: false, message: issues.map((i) => i.message).join(' ') });

/** Regenerate outlines from `design` and commit them with it. */
export function commitDesign(stampId: string, design: CookieDesign, label: string): DesignResult {
  const gen = designArtwork(design);
  const errors = gen.issues.filter((i) => i.severity === 'error');
  if (errors.length) return fail(errors);
  const issues: DesignIssue[] = commands.setStampDesign(docStore, stampId, design, { label, generated: { detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights } });
  return issues.length ? fail(issues) : { ok: true };
}

/** Turn a stamp's current outlines into separately editable pieces. */
export function makePiecesEditable(n: StampNode): DesignResult {
  const s = n.settings;
  const design = designFromOutlines(n.artwork.detail, {
    heightMm: s.detailMm, draftDeg: s.draftDeg, crownMm: stampDefaults.debossing.minTopWidthMm,
    ...(n.artwork.detailHeights ? { detailHeights: n.artwork.detailHeights } : {}),
    origin: n.artwork.source?.kind === 'svg' ? 'svg' : n.artwork.text ? 'text' : 'trace',
    silhouette: n.artwork.silhouette,
  });
  return commitDesign(n.id, design, `Make ${n.name} pieces editable`);
}

/** Copy the stamp's design, apply `edit`, and commit it. */
export function editDesign(n: StampNode, label: string, edit: (d: CookieDesign) => void): DesignResult {
  if (!n.artwork.design) return { ok: false, message: 'Make the pieces editable first.' };
  const d = structuredClone(n.artwork.design);
  edit(d);
  return commitDesign(n.id, d, label);
}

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

// ---- Geometry edits on pieces (all in design millimetres, the drawing's own orientation) ----

type XY = [number, number];
type Box = { min: XY; max: XY };

/** Apply `f` to every point of a piece (contour starts, or a stroke's centreline). */
function mapPoints(e: DesignEntity, f: (p: XY) => XY): void {
  if (e.kind === 'stroke') for (const q of e.path.points) q.at = f(q.at);
  else for (const c of [e.outer, ...e.holes]) for (const s of c.segments) s.start = f(s.start);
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
  const contour = (c: DesignContour): DesignContour => ({ id: newId('c'), segments: c.segments.map((s) => ({ ...s, id: newId('s'), start: [s.start[0] + dx, s.start[1] + dy] as XY })) });
  for (const e of [...d.entities]) {
    if (!ids.includes(e.id)) continue;
    const base = { ...structuredClone(e), id: newId('e'), name: `${e.name ?? 'Piece'} copy` };
    delete base.groupId;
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

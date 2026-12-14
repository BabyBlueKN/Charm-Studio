/**
 * Universal composition for relief drafts: add text and shapes to any draft (traced, SVG, text or
 * shape-derived) as ordinary relief entities, and move, rotate or scale whole features.
 *
 * Letter outlines come from the shared typography engine and shapes from the shared contours
 * shapes; this module only places them and gives each piece its identity (`source.origin`,
 * `label`, `glyphId`). Edits are pure: the caller commits the result through the revisioned
 * relief command, so each is one undo step. Locked features are never moved, and nothing is
 * resized unless the person asks for it.
 */
import { newId } from '@charm-studio/core';
import { analyzeWidths, bounds, cookieShape, difference, intersection, normalize, offset, pointInRing, regionArea, type CookieShape, type Region } from '@charm-studio/contours';
import { refuseTextRuns, reliefClearanceMm } from './artworkTree';
import type { ReliefArtwork, ReliefContour, ReliefEntity, ReliefText, TextSpec } from '@charm-studio/document';
import type { TextCluster } from '@charm-studio/typography';

type Pt = readonly [number, number];
const contour = (r: readonly Pt[]): ReliefContour => ({ id: newId('c'), segments: r.map((p) => ({ id: newId('s'), start: [p[0], p[1]] })) });
const ringOf = (c: ReliefContour): [number, number][] => c.segments.map((g) => [g.start[0], g.start[1]]);

/** Distance from p to a closed ring's boundary. */
function edgeDistance(r: readonly Pt[], p: Pt): number {
  let d = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!;
    const ex = b[0] - a[0], ey = b[1] - a[1], l = ex * ex + ey * ey;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l)) : 0;
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey));
  }
  return d;
}

/** Whether p lies in the region, counting its boundary (within tol) as inside. */
function covers(g: Region, p: Pt, tol: number): boolean {
  if (edgeDistance(g.outer, p) <= tol) return true;
  if (!pointInRing(p as [number, number], g.outer)) return false;
  return g.holes.every((h) => edgeDistance(h, p) <= tol || !pointInRing(p as [number, number], h));
}

export interface GlyphGroup {
  /** Indices into the regions, in text order of their first letter. */
  regions: number[];
  /** The letters the group carries (several when letters join, as in script fonts). */
  text: string;
}

/**
 * Attribute final text regions (after union, boldness or thickening, which only grow outlines) to
 * the grapheme clusters the typography engine placed. Letters whose outlines share a region form
 * one group, so an "i" keeps its dot and joined script letters stay together; regions that touch
 * no cluster (none expected) form their own group.
 */
export function glyphGroups(regions: readonly Region[], clusters: readonly TextCluster[], tolMm = 1e-3): GlyphGroup[] {
  const parent = clusters.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const owner = regions.map(() => -1);
  clusters.forEach((c, ci) => {
    for (const r of c.rings) {
      const p = r[0];
      if (!p) continue;
      const gi = regions.findIndex((g) => covers(g, p, tolMm));
      if (gi < 0) continue;
      if (owner[gi]! < 0) owner[gi] = ci;
      else parent[find(ci)] = find(owner[gi]!);
    }
  });
  const groups = new Map<number, GlyphGroup & { first: number }>();
  owner.forEach((ci, gi) => {
    const key = ci < 0 ? clusters.length + gi : find(ci);
    const g = groups.get(key) ?? { regions: [], text: '', first: ci < 0 ? Infinity : ci };
    g.regions.push(gi);
    groups.set(key, g);
  });
  for (const [key, g] of groups) {
    if (key >= clusters.length) { g.text = '?'; continue; }
    const members = clusters.map((_, i) => i).filter((i) => find(i) === key);
    g.first = members[0]!;
    g.text = members.map((i) => clusters[i]!.text).join('');
  }
  return [...groups.values()].sort((a, b) => a.first - b.first).map(({ regions: r, text }) => ({ regions: r, text }));
}

export interface Placement {
  /** Centre of the added artwork in the draft frame (mm). */
  centre: [number, number];
  /** Counter-clockwise rotation about the centre (degrees). */
  rotateDeg: number;
}

function place(regions: readonly Region[], at: Placement): Region[] {
  const b = bounds(regions as Region[]);
  if (!b) return [];
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const a = (at.rotateDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const f = ([x, y]: Pt): [number, number] => {
    const u = x - cx, v = y - cy;
    return [at.centre[0] + u * c - v * s, at.centre[1] + u * s + v * c];
  };
  return regions.map((g) => ({ outer: g.outer.map(f), holes: g.holes.map((h) => h.map(f)) }));
}

/** The included features' bounding-box centre, or the origin for an empty draft. */
export function draftCentre(artwork: ReliefArtwork): [number, number] {
  const rs = artwork.entities.filter((e) => !e.excluded).map((e) => ({ outer: ringOf(e.outer), holes: [] }));
  const b = bounds(rs);
  return b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] : [0, 0];
}

function checkTreatment(artwork: ReliefArtwork, treatmentId: string) {
  if (!artwork.treatments.some((t) => t.id === treatmentId)) throw new Error('Choose a treatment for the new artwork');
}

/** Place regions as addText/addShape would, for a pre-check before adding. */
export const placed = (regions: readonly Region[], at: Placement) => place(regions, at);

/**
 * Manufacturing pre-check for artwork about to be added (already placed): strokes below the
 * minimum crown, gaps narrower than the drafted clearance (within the new artwork and to nearby
 * included features), and overlaps with included features. Uses the shared width analysis; the
 * kernel's pressing check remains the authority after adding.
 */
export function additionWarnings(artwork: ReliefArtwork, regions: readonly Region[], treatmentId: string, minCrownMm: number, minGapMm: number): string[] {
  if (!regions.length) return [];
  const probe = { ...artwork, entities: [...artwork.entities, { id: '_', treatmentId, outer: { id: '_', segments: [] }, holes: [] }] };
  const clearance = reliefClearanceMm(probe, minGapMm);
  const own = normalize(regions as Region[]);
  const nb = bounds(own)!;
  // Transfer cavities reserve their whole outline (the kernel keeps their volume free), so their
  // holes do not count as space.
  const hollow = new Set(artwork.treatments.filter((t) => t.transfer || t.mode === 'hollow').map((t) => t.id));
  const near = artwork.entities.filter((e) => !e.excluded).map((e) => ({ outer: ringOf(e.outer), holes: hollow.has(e.treatmentId) ? [] : e.holes.map(ringOf) })).filter((g) => {
    const b = bounds([g])!;
    return b.min[0] <= nb.max[0] + clearance && b.max[0] >= nb.min[0] - clearance && b.min[1] <= nb.max[1] + clearance && b.max[1] >= nb.min[1] - clearance;
  });
  const out: string[] = [];
  const f = (x: number) => (Math.round(x * 100) / 100).toString();
  const area = (rs: Region[]) => rs.reduce((a, g) => a + regionArea(g), 0);
  const overlap = near.length ? area(intersection(own, normalize(near))) : 0;
  if (overlap > 0.01) out.push(`Overlaps existing artwork by ${f(overlap)} mm²; overlapping features cannot be pressed separately. Move it or change its size.`);
  // Thin parts smaller than a crown-wide square are tapered stroke tips (every pointed end narrows
  // to zero), which the drafted crown rounds; longer thin strokes are reported.
  const thin = analyzeWidths(own, { minFeatureWidthMm: minCrownMm, minGapMm: 0 });
  const strokes = thin.thin.map((g, i) => ({ g, w: thin.thinWidthsMm[i]! })).filter(({ g }) => regionArea(g) >= minCrownMm * minCrownMm);
  if (strokes.length) out.push(`${strokes.length} stroke${strokes.length === 1 ? ' is' : 's are'} thinner than the ${f(minCrownMm)} mm minimum crown (thinnest about ${f(Math.min(...strokes.map((x) => x.w)))} mm).`);
  // Root clearance as the kernel applies it, at every point: two separate pieces closer than the
  // clearance (both drafted walls plus the root gap) cannot both keep their roots apart. A piece's
  // own concave corners are swept by its wall and do not count.
  if (overlap <= 0.01) {
    const reach = (g: Region) => offset([g], clearance - 1e-3);
    const toExisting = near.length ? own.filter((g) => area(intersection(reach(g), near)) > 1e-6).length : 0;
    const toEachOther = own.filter((g, i) => own.length > 1 && area(intersection(reach(g), own.filter((_, j) => j !== i))) > 1e-6).length;
    if (toExisting) out.push(`${toExisting} piece${toExisting === 1 ? ' is' : 's are'} closer to existing artwork than the ${f(clearance)} mm the drafted walls need. Move it or change its size.`);
    if (toEachOther) out.push(`${toEachOther} piece${toEachOther === 1 ? ' is' : 's are'} closer to each other than the ${f(clearance)} mm the drafted walls need (for example an accent and its letter). Increase the size or spacing.`);
  }
  return out;
}

export interface Added { artwork: ReliefArtwork; ids: string[] }

type TextShapes = { regions: Region[]; clusters: TextCluster[] };
type RunPlacement = Pick<ReliefText, 'originMm' | 'rotationDeg' | 'scale'>;

/** The schema 16 run transform: scale, rotate counter-clockwise, then translate the layout origin. */
function runTransform(t: RunPlacement) {
  const a = (t.rotationDeg * Math.PI) / 180, c = Math.cos(a) * t.scale, s = Math.sin(a) * t.scale;
  return ([x, y]: Pt): [number, number] => [t.originMm[0] + x * c - y * s, t.originMm[1] + x * s + y * c];
}

/** The run placement equivalent to centring the layout's bounding box at `at` and rotating about it. */
function runPlacement(regions: readonly Region[], at: Placement): RunPlacement {
  const b = bounds(regions as Region[])!;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const a = (at.rotateDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { originMm: [at.centre[0] - (cx * c - cy * s), at.centre[1] - (cx * s + cy * c)], rotationDeg: at.rotateDeg, scale: 1 };
}

/** One entity per letter piece; pieces of one letter (or joined letters) share a glyph ID. */
function textEntities(text: TextShapes, f: (p: Pt) => [number, number], treatmentId: string, meta?: ReliefText, excluded?: boolean) {
  const glyphRun = newId('x');
  const ids: string[] = [];
  const entities: ReliefEntity[] = glyphGroups(text.regions, text.clusters).flatMap((g, k) => g.regions.map((ri) => {
    const r = text.regions[ri]!, id = newId('e');
    ids.push(id);
    return {
      id, glyphId: `${glyphRun}-${k}`, source: { origin: 'text' as const, label: g.text.slice(0, 256) }, treatmentId,
      ...(meta ? { text: structuredClone(meta) } : {}), ...(excluded ? { excluded: true } : {}),
      outer: contour(r.outer.map(f)), holes: r.holes.map((h) => contour(h.map(f))),
    };
  }));
  return { entities, ids };
}

/**
 * Add text as one entity per letter piece. Pieces of one letter (or of joined letters) share a
 * glyph ID, so Whole glyph selects them together; the label is the letter(s). With `spec`, every
 * piece also carries the same editable-text metadata (schema 16), so the run can be edited later.
 */
export function addText(artwork: ReliefArtwork, text: TextShapes, at: Placement, treatmentId: string, spec?: TextSpec): Added {
  checkTreatment(artwork, treatmentId);
  if (!text.regions.length) throw new Error('The text has no letter shapes');
  const where = runPlacement(text.regions, at);
  const meta: ReliefText | undefined = spec && { version: 1, runId: newId('r'), spec: structuredClone(spec), ...where };
  const { entities, ids } = textEntities(text, runTransform(where), treatmentId, meta);
  return { artwork: { ...structuredClone(artwork), entities: [...structuredClone(artwork.entities), ...entities] }, ids };
}

/** The entities of one editable text run, in document order. */
export function textRun(artwork: ReliefArtwork, runId: string): ReliefEntity[] {
  return artwork.entities.filter((e) => e.text?.runId === runId);
}

/**
 * Rebuild an editable text run from new settings (shapes from the shared typography engine) at its
 * stored placement, replacing all its pieces in place. Locked pieces are refused. The run keeps its
 * ID, treatment and exclusion; letter pieces get new IDs.
 */
export function replaceTextRun(artwork: ReliefArtwork, runId: string, text: TextShapes, spec: TextSpec): Added {
  const old = textRun(artwork, runId);
  if (!old.length) throw new Error('This text no longer exists');
  if (old.some((e) => e.locked)) throw new Error('Part of this text is locked; unlock it first');
  if (!text.regions.length) throw new Error('The text has no letter shapes');
  const meta: ReliefText = { ...structuredClone(old[0]!.text!), spec: structuredClone(spec) };
  const { entities, ids } = textEntities(text, runTransform(meta), old[0]!.treatmentId, meta, old.every((e) => e.excluded));
  const next = structuredClone(artwork);
  const at = next.entities.findIndex((e) => e.text?.runId === runId);
  next.entities = next.entities.filter((e) => e.text?.runId !== runId);
  next.entities.splice(at, 0, ...entities);
  return { artwork: next, ids };
}

/** Where a run's pieces would land, for the pre-check before an edit. */
export const placedRun = (regions: readonly Region[], t: RunPlacement): Region[] => {
  const f = runTransform(t);
  return regions.map((g) => ({ outer: g.outer.map(f), holes: g.holes.map((h) => h.map(f)) }));
};

/** Whole runs among the picked features; a run only partly picked is refused. */
function pickedRuns(artwork: ReliefArtwork, picked: ReadonlySet<string>, action: string): Set<string> {
  const runs = new Set(artwork.entities.filter((e) => picked.has(e.id) && e.text).map((e) => e.text!.runId));
  for (const r of runs) if (textRun(artwork, r).some((e) => !picked.has(e.id))) refuseTextRuns(textRun(artwork, r).filter((e) => picked.has(e.id)).map((entity) => ({ entity })), `${action} only part of it`);
  return runs;
}

export interface ShapeOptions {
  shape: CookieShape;
  label: string;
  widthMm: number;
  heightMm: number;
  /** 0 = filled; otherwise an outline of this width drawn inside the shape's edge (mm). */
  strokeMm: number;
}

/** A basic shape's regions (shared contours shapes), filled or as an outline of the given width inside its edge. */
export function shapeRegions(o: ShapeOptions): Region[] {
  if (!(o.widthMm > 0 && o.heightMm > 0 && o.widthMm <= 500 && o.heightMm <= 500)) throw new Error('Shape size must be between 0 and 500 mm');
  const rs = cookieShape(o.shape, o.widthMm, o.heightMm);
  if (!(o.strokeMm > 0)) return rs;
  if (o.strokeMm * 2 >= Math.min(o.widthMm, o.heightMm)) throw new Error('The outline is wider than half the shape; use a filled shape instead');
  return normalize(difference(rs, offset(rs, -o.strokeMm)));
}

/** Add a basic shape (shared contours shapes), filled or as an outline of the given width. */
export function addShape(artwork: ReliefArtwork, o: ShapeOptions, at: Placement, treatmentId: string): Added {
  checkTreatment(artwork, treatmentId);
  const ids: string[] = [];
  const entities: ReliefEntity[] = place(shapeRegions(o), at).map((r) => {
    const id = newId('e');
    ids.push(id);
    return { id, source: { origin: 'shape' as const, label: o.label.slice(0, 256) }, treatmentId, outer: contour(r.outer), holes: r.holes.map(contour) };
  });
  return { artwork: { ...structuredClone(artwork), entities: [...structuredClone(artwork.entities), ...entities] }, ids };
}

export interface TransformOptions { dxMm: number; dyMm: number; rotateDeg: number; scale: number }

/**
 * Move, rotate (counter-clockwise) and scale whole features together, about the centre of their
 * common bounding box. Locked features are refused; contour and segment IDs are kept.
 */
export function transformEntities(artwork: ReliefArtwork, keys: readonly string[], o: TransformOptions): ReliefArtwork {
  const picked = new Set(keys);
  const hits = artwork.entities.filter((e) => picked.has(e.id));
  if (!keys.length) throw new Error('Select artwork first');
  if (hits.length !== picked.size) throw new Error('Select whole features to move, rotate or scale');
  const locked = hits.find((e) => e.locked);
  if (locked) throw new Error(`${locked.source?.label ?? 'This artwork'} is locked; unlock it first`);
  if (![o.dxMm, o.dyMm, o.rotateDeg, o.scale].every(Number.isFinite) || Math.abs(o.dxMm) > 500 || Math.abs(o.dyMm) > 500) throw new Error('Move by at most 500 mm');
  if (!(o.scale >= 0.1 && o.scale <= 10)) throw new Error('Scale must be between 0.1 and 10');
  const b = bounds(hits.map((e) => ({ outer: ringOf(e.outer), holes: [] })))!;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const a = (o.rotateDeg * Math.PI) / 180, c = Math.cos(a) * o.scale, s = Math.sin(a) * o.scale;
  const f = ([x, y]: readonly [number, number]): [number, number] => {
    const u = x - cx, v = y - cy;
    return [cx + o.dxMm + u * c - v * s, cy + o.dyMm + u * s + v * c];
  };
  const move = (k: ReliefContour): ReliefContour => ({ ...k, segments: k.segments.map((g) => ({ ...g, start: f(g.start) })) });
  pickedRuns(artwork, picked, 'moving');
  // A whole text run stays editable: its placement follows the same transform.
  const retext = (t: ReliefText): ReliefText => ({ ...t, originMm: f(t.originMm), rotationDeg: t.rotationDeg + o.rotateDeg, scale: t.scale * o.scale });
  const next = structuredClone(artwork);
  next.entities = next.entities.map((e) => (picked.has(e.id) ? { ...e, outer: move(e.outer), holes: e.holes.map(move), ...(e.text ? { text: retext(e.text) } : {}) } : e));
  return next;
}

/** Remove whole features (an undoable edit; use Exclude to keep a feature for later). */
export function deleteEntities(artwork: ReliefArtwork, keys: readonly string[]): ReliefArtwork {
  const picked = new Set(keys);
  const hits = artwork.entities.filter((e) => picked.has(e.id));
  if (!keys.length || hits.length !== picked.size) throw new Error('Select whole features to delete');
  const locked = hits.find((e) => e.locked);
  if (locked) throw new Error(`${locked.source?.label ?? 'This artwork'} is locked; unlock it first`);
  pickedRuns(artwork, picked, 'deleting');
  const next = structuredClone(artwork);
  next.entities = next.entities.filter((e) => !picked.has(e.id));
  return next;
}


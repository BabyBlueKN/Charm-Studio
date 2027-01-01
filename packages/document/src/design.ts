/**
 * Editable cookie artwork design (schema 14): the unified object model shared by text, image and
 * shape workflows, manual editing and AI commands. Ported from the PR #9 relief contract
 * (`codex/multilevel-engine` packages/document/src/relief.ts) with two lead changes
 * (docs/management/COOKIE_PRODUCTION_PLAN.md):
 *
 * - the design lives on each stamp (`StampArtwork.design`), not as one project-wide draft;
 * - entities are regions (closed outer + holes) or strokes (a centreline with a width), so part of
 *   a drawn line can be deleted without touching the rest.
 *
 * Coordinates are readable artwork millimetres (Y up, as the cookie reads; the manufacturing
 * mirror is applied later). Every entity, contour, point and treatment has a persistent ID that
 * survives moves and history; IDs are never triangle indices. Heights are measured from the
 * stamp's working face (top of the backing) along +Z for raised and into the backing for recessed.
 */
import { newId, stableStringify } from '@charm-studio/core';
import type { ProfileRegion } from './profile';
import type { TakenApart } from './remembers';
import { validateTextSpec, type TextSpec } from './text';

export interface TransferFill {
  /** Preview only supports a cavity down to the backing plane. */
  floorMm: 0;
  fillThicknessMm: number;
  colour: string;
}

/** How an entity (or one segment of it) is formed: its height, draft and kind of relief. */
export interface Treatment {
  id: string;
  mode: 'raised' | 'recessed' | 'hollow';
  /** Raised height above the working face, or depth below it for recessed. */
  heightMm: number;
  draftDeg: number;
  /** Inward rim width for hollow features. Solid crowns follow the supplied contours. */
  crownMm: number;
  transfer?: TransferFill;
}

/** Closed contour; each segment starts at its point and runs to the next (implicit closure). */
export interface DesignContour {
  id: string;
  segments: { id: string; start: [number, number]; treatmentId?: string }[];
}

/** Centreline of a stroke. Open paths end at their last point; closed ones return to the first. */
export interface DesignPath {
  id: string;
  closed: boolean;
  points: { id: string; at: [number, number] }[];
}

/**
 * One text run can produce several glyph entities. Coordinates: scale, rotate CCW, then
 * translate to the layout origin. Contours stay authoritative until an explicit replacement.
 */
export interface DesignText {
  version: 1;
  runId: string;
  spec: TextSpec;
  originMm: [number, number];
  rotationDeg: number;
  scale: number;
}

export interface DesignSource {
  /** Odd number of picture editor reflections since the text was drawn. */
  mirrored?: boolean;
  origin: 'trace' | 'svg' | 'text' | 'shape' | 'ai' | 'manual';
  label?: string;
  colour?: string;
  confidence?: number;
}

interface EntityBase {
  id: string;
  /** User-visible name ("bear face", "button 2"). Untrusted display text. */
  name?: string;
  /** Entities sharing a group ID select and move together. */
  groupId?: string;
  glyphId?: string;
  /** Hidden from the preview and from generation, but kept. */
  excluded?: boolean;
  locked?: boolean;
  source?: DesignSource;
  treatmentId: string;
  text?: DesignText;
}

export interface RegionEntity extends EntityBase {
  kind?: 'region';
  outer: DesignContour;
  holes: DesignContour[];
}

export interface StrokeEntity extends EntityBase {
  kind: 'stroke';
  path: DesignPath;
  /** Full width of the stroke at the crown. */
  widthMm: number;
  cap: 'round' | 'butt';
}

export type DesignEntity = RegionEntity | StrokeEntity;

export interface CookieDesign {
  version: 1;
  /** Last requested size, checked again on the generated backing. */
  sizing?: { basis: 'stamp' | 'bore'; longestMm: number; explicit: boolean };
  treatments: Treatment[];
  entities: DesignEntity[];
  /**
   * The cookie's outer outline (filled, no holes): what the backing and cutter follow, together
   * with the artwork itself. Kept from the source on conversion so making pieces editable never
   * changes the cookie's size; editable as its own object.
   */
  outline?: DesignContour[];
  /** Schema 29: what Ungroup took apart, the newest last, so that Group can give it back. Read with `takenApart` only. */
  ungrouped?: TakenApart[];
}

export const isStroke = (e: DesignEntity): e is StrokeEntity => e.kind === 'stroke';

export interface DesignIssue {
  code: 'invalid' | 'locked' | 'stale' | 'history' | 'geometry' | 'unsupported';
  message: string;
  entityId?: string;
  /** Readable artwork coordinates, mm. Preview only. */
  corners?: [number, number][];
}

const MAX_COORD = 10000;
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= MAX_COORD;
const ID = /^[A-Za-z0-9_-]{1,96}$/;
const isXY = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]);

/** Structural validation of untrusted input (files, AI, MCP). Geometry is checked in the worker. */
export function validateDesign(raw: unknown): DesignIssue[] {
  const fail = (message: string, entityId?: string): DesignIssue[] => [{ code: 'invalid', message, ...(entityId ? { entityId } : {}) }];
  const a = raw as CookieDesign;
  if (a?.version !== 1 || !Array.isArray(a.treatments) || !Array.isArray(a.entities)) return fail('Expected design version 1 with treatments and entities.');
  if (a.entities.length > 1000 || a.treatments.length > 10000) return fail('Too many entities or treatments.');
  if (a.sizing !== undefined && (!a.sizing || !['stamp', 'bore'].includes(a.sizing.basis) || !finite(a.sizing.longestMm)
    || a.sizing.longestMm <= 0 || a.sizing.longestMm > 300 || typeof a.sizing.explicit !== 'boolean')) return fail('Invalid sizing.');
  const ids = new Set<string>();
  const claim = (id: unknown) => typeof id === 'string' && ID.test(id) && !ids.has(id) && !!ids.add(id);
  for (const t of a.treatments) {
    const fill = t?.transfer;
    if (fill !== undefined && (!fill || t.mode !== 'hollow' || fill.floorMm !== 0 || !finite(fill.fillThicknessMm)
      || fill.fillThicknessMm <= 0 || typeof fill.colour !== 'string' || !fill.colour.trim() || fill.colour.length > 64)) return fail('Invalid transfer fill.');
    if (!claim(t?.id) || !['raised', 'recessed', 'hollow'].includes(t.mode) || !finite(t.heightMm) || t.heightMm <= 0
      || !finite(t.crownMm) || t.crownMm <= 0 || !finite(t.draftDeg) || t.draftDeg < 0 || t.draftDeg >= 90) return fail(`Invalid treatment ${String(t?.id)}.`);
  }
  const treatments = new Set(a.treatments.map((t) => t.id));
  let count = 0;
  const contourOk = (c: DesignContour) => {
    if (!claim(c?.id) || !Array.isArray(c.segments) || c.segments.length < 3) return false;
    count += c.segments.length;
    return count <= 100000 && c.segments.every((s) => claim(s?.id) && isXY(s.start) && (s.treatmentId === undefined || treatments.has(s.treatmentId)));
  };
  const pathOk = (p: DesignPath) => {
    if (!claim(p?.id) || typeof p.closed !== 'boolean' || !Array.isArray(p.points) || p.points.length < (p.closed ? 3 : 2)) return false;
    count += p.points.length;
    return count <= 100000 && p.points.every((q) => claim(q?.id) && isXY(q.at));
  };
  if (a.outline !== undefined && (!Array.isArray(a.outline) || a.outline.length > 1000 || !a.outline.every(contourOk))) return fail('Invalid outline.');
  const runs = new Map<string, string>();
  const glyphs = new Set<string>();
  for (const e of a.entities) {
    const id = typeof e?.id === 'string' ? e.id : undefined;
    if (!claim(e?.id)) return fail('Entity IDs must be unique.', id);
    if (!treatments.has(e.treatmentId)) return fail('Entity refers to a missing treatment.', id);
    if (e.name !== undefined && (typeof e.name !== 'string' || e.name.length > 128)) return fail('Invalid name.', id);
    if (e.groupId !== undefined && (typeof e.groupId !== 'string' || !ID.test(e.groupId))) return fail('Invalid group.', id);
    if (e.locked !== undefined && typeof e.locked !== 'boolean') return fail('Invalid lock flag.', id);
    if (e.excluded !== undefined && typeof e.excluded !== 'boolean') return fail('Invalid exclusion flag.', id);
    if (e.glyphId !== undefined && !glyphs.has(e.glyphId)) {
      if (!claim(e.glyphId)) return fail('Invalid glyph ID.', id);
      glyphs.add(e.glyphId);
    }
    const src = e.source;
    if (src !== undefined && (!src || !['trace', 'svg', 'text', 'shape', 'ai', 'manual'].includes(src.origin)
      || (src.label !== undefined && (typeof src.label !== 'string' || src.label.length > 256))
      || (src.colour !== undefined && (typeof src.colour !== 'string' || src.colour.length > 64))
      || (src.mirrored !== undefined && typeof src.mirrored !== 'boolean')
      || (src.confidence !== undefined && (!finite(src.confidence) || src.confidence < 0 || src.confidence > 1)))) return fail('Invalid source.', id);
    const text = e.text;
    if (text !== undefined) {
      if (src?.origin !== 'text' || text?.version !== 1 || validateTextSpec(text.spec) || !text.spec.content.trim()
        || !finite(text.rotationDeg) || !finite(text.scale) || text.scale <= 0 || !isXY(text.originMm)) return fail('Invalid text run.', id);
      const value = stableStringify(text);
      if (runs.has(text.runId)) {
        if (runs.get(text.runId) !== value) return fail('Glyphs of one text run disagree.', id);
      } else {
        if (!claim(text.runId)) return fail('Invalid text run ID.', id);
        runs.set(text.runId, value);
      }
    }
    if (isStroke(e)) {
      if (!pathOk(e.path) || !finite(e.widthMm) || e.widthMm <= 0 || !['round', 'butt'].includes(e.cap)) return fail('Invalid stroke.', id);
    } else {
      if (e.kind !== undefined && e.kind !== 'region') return fail('Unknown entity kind.', id);
      if (!contourOk(e.outer) || !Array.isArray(e.holes) || !e.holes.every(contourOk)) return fail('Invalid region contours.', id);
    }
  }
  return [];
}

/** A lock protects the entity and the effective content of every treatment it uses. */
export function violatesLocks(previous: CookieDesign | undefined, next: CookieDesign | undefined): boolean {
  if (!previous?.entities.some((e) => e.locked)) return false;
  if (!next) return true;
  const byId = new Map(next.entities.map((e) => [e.id, e]));
  const protectedIds = new Set<string>();
  for (const e of previous.entities) {
    if (!e.locked) continue;
    const r = byId.get(e.id);
    if (!r || stableStringify(e) !== stableStringify({ ...r, locked: true })) return true;
    protectedIds.add(e.treatmentId);
    if (!isStroke(e)) for (const c of [e.outer, ...e.holes]) for (const s of c.segments) if (s.treatmentId) protectedIds.add(s.treatmentId);
  }
  const ts = new Map(next.treatments.map((t) => [t.id, t]));
  return previous.treatments.some((t) => protectedIds.has(t.id) && stableStringify(t) !== stableStringify(ts.get(t.id)));
}

/**
 * Turn a stamp's current outlines into an editable design: one region entity per detail region,
 * each with fresh persistent IDs, sharing one raised treatment at the stamp's current height (or
 * per-region heights when the stamp already has them). Nothing is merged, simplified or moved, so
 * generating outlines from the result reproduces the same artwork.
 */
export function designFromOutlines(detail: readonly ProfileRegion[], opts: { heightMm: number; draftDeg: number; crownMm: number; detailHeights?: readonly number[]; origin?: DesignSource['origin']; silhouette?: readonly ProfileRegion[] }): CookieDesign {
  const heights = opts.detailHeights ?? detail.map(() => opts.heightMm);
  const treatments: Treatment[] = [];
  const byHeight = new Map<number, string>();
  const treatmentFor = (h: number) => {
    let id = byHeight.get(h);
    if (!id) {
      id = newId('t');
      byHeight.set(h, id);
      treatments.push({ id, mode: 'raised', heightMm: h, draftDeg: opts.draftDeg, crownMm: opts.crownMm });
    }
    return id;
  };
  const contour = (ring: readonly (readonly [number, number])[]): DesignContour => ({
    id: newId('c'),
    segments: ring.map(([x, y]) => ({ id: newId('s'), start: [x, y] as [number, number] })),
  });
  const entities: DesignEntity[] = detail.map((g, i) => ({
    id: newId('e'),
    name: `Piece ${i + 1}`,
    treatmentId: treatmentFor(heights[i]!),
    ...(opts.origin ? { source: { origin: opts.origin } } : {}),
    outer: contour(g.outer),
    holes: g.holes.map(contour),
  }));
  return { version: 1, treatments, entities, ...(opts.silhouette?.length ? { outline: opts.silhouette.map((g) => contour(g.outer)) } : {}) };
}

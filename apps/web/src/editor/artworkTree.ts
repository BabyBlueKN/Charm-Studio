/**
 * Artwork object tree and selection model for the artwork editor (Claude-owned UI layer).
 *
 * Two builders produce one tree type:
 * - `buildReliefTree(ReliefArtwork)` — the target: the schema 12 relief draft, keyed by the
 *   persistent IDs of the shared contract (docs/RELIEF_HANDOFF.md).
 * - `buildArtworkTree(StampNode)` — legacy adapter for stamps whose detail regions are identified
 *   by ordinal only. Ordinal keys carry a translation-invariant fingerprint (vertex count and
 *   area), so a selection survives a move but is dropped when the region at that ordinal is
 *   replaced (re-trace, reorder, edit) instead of silently retargeting another region.
 *
 * Nothing here edits geometry. Draft edits are pure functions returning a new ReliefArtwork;
 * `commitRelief` sends the whole draft through the shared revisioned `applyRelief` command.
 * Keys never collide with relief IDs: synthetic keys use characters outside the ID grammar
 * `[A-Za-z0-9_-]` (':' and '/').
 */
import { newId, stableStringify } from '@charm-studio/core';
import { closing, difference, draftProfile, normalize, offset, opening, pointInRing, ringArea, simplify, thicken, union, type Alternative, type Region } from '@charm-studio/contours';
import { reliefTargets } from '@charm-studio/defaults';
import { applyRelief, profileBounds, profilePointCount, REGION_EDIT_POINT_LIMIT, type DocumentStore, type ProfileRegion, type ReliefArtwork,
  type ReliefContour, type ReliefEntity, type ReliefReply, type StampNode, type Treatment } from '@charm-studio/document';

export type ArtworkEntityKind = 'stamp' | 'feature' | 'outerOutline' | 'innerOutline' | 'relief' | 'segment';

/** 'ordinal' = legacy stamp detail (fingerprinted); 'persistent' = schema 12 relief IDs. */
export type IdentitySource = 'ordinal' | 'persistent';

export interface ArtworkTreeNode {
  key: string;
  kind: ArtworkEntityKind;
  label: string;
  /** The document node (stamp) for legacy entities; RELIEF_ROOT for relief entities. */
  nodeId: string;
  /** Legacy only: index into `artwork.detail`. */
  regionIndex?: number;
  /** Legacy only: -1 = outer boundary, j ≥ 0 = holes[j]. */
  ringIndex?: number;
  /** Relief only: the contract ID of this entity, contour or segment. */
  reliefId?: string;
  /** Relief only: the entity this node belongs to (itself for entities). */
  entityId?: string;
  /** Filled area, mm² (features: outer minus holes; outlines: enclosed area). */
  areaMm2: number;
  bounds: { min: [number, number]; max: [number, number] };
  pointCount: number;
  identity: IdentitySource;
  /** Generated text: outlines regenerate from the text settings, so per-letter edits are unavailable. */
  generatedText: boolean;
  /** Relief: the treatment in effect (segment overrides included), glyph occurrence and entity state. */
  treatmentId?: string;
  glyphId?: string;
  /** Editable text run this feature belongs to (schema 16), if any. */
  textRun?: string;
  excluded?: boolean;
  locked?: boolean;
  /** Untrusted display data from the source (trace colour, AI label…). Render as text only. */
  source?: ReliefEntity['source'];
  children: ArtworkTreeNode[];
}

/** Root key of the relief tree; ':' is outside the relief ID grammar, so it cannot collide. */
export const RELIEF_ROOT = 'relief:root';

const absArea = (r: readonly (readonly [number, number])[]) => Math.abs(ringArea(r as [number, number][]));

const bounds2 = (rs: readonly ProfileRegion[]) => {
  const b = profileBounds(rs, 1);
  return { min: [b.min[0], b.min[1]] as [number, number], max: [b.max[0], b.max[1]] as [number, number] };
};

/** Translation-invariant fingerprint of a legacy region: vertex count and area to 1e-6 mm². */
const fingerprint = (g: ProfileRegion) =>
  `${profilePointCount([g])}:${Math.round((absArea(g.outer) - g.holes.reduce((s, h) => s + absArea(h), 0)) * 1e6)}`;

export const featureKey = (stamp: StampNode, region: number) => `stamp:${stamp.id}/r${region}~${fingerprint(stamp.artwork.detail[region]!)}`;
export const outlineKey = (stamp: StampNode, region: number, ring: number) => `${featureKey(stamp, region)}/${ring < 0 ? 'outer' : `h${ring}`}`;

/** Build the selectable hierarchy of one legacy stamp: stamp → features (detail regions) → outlines. */
export function buildArtworkTree(stamp: StampNode): ArtworkTreeNode {
  const generatedText = stamp.artwork.text !== null;
  const detail = stamp.artwork.detail;
  const base = { nodeId: stamp.id, identity: 'ordinal' as const, generatedText };
  const features = detail.map((g, i): ArtworkTreeNode => {
    const outline = (ring: number): ArtworkTreeNode => {
      const pts = ring < 0 ? g.outer : g.holes[ring]!;
      return {
        ...base, key: outlineKey(stamp, i, ring), kind: ring < 0 ? 'outerOutline' : 'innerOutline',
        label: ring < 0 ? 'Outer outline' : `Inner outline ${ring + 1}`, regionIndex: i, ringIndex: ring,
        areaMm2: absArea(pts), bounds: bounds2([{ outer: pts, holes: [] }]), pointCount: pts.length, children: [],
      };
    };
    return {
      ...base, key: featureKey(stamp, i), kind: 'feature', label: `${generatedText ? 'Text outline' : 'Region'} ${i + 1}`, regionIndex: i,
      areaMm2: absArea(g.outer) - g.holes.reduce((s, h) => s + absArea(h), 0), bounds: bounds2([g]), pointCount: profilePointCount([g]),
      children: [outline(-1), ...g.holes.map((_, j) => outline(j))],
    };
  });
  return {
    ...base, key: `stamp:${stamp.id}`, kind: 'stamp', label: stamp.name, areaMm2: features.reduce((s, f) => s + f.areaMm2, 0),
    bounds: detail.length ? bounds2(detail) : { min: [0, 0], max: [0, 0] }, pointCount: profilePointCount(detail), children: features,
  };
}

const contourPoints = (c: ReliefContour) => c.segments.map((g) => g.start);

/**
 * Selectable hierarchy of the relief draft: root → entities → outer/inner contours → directed
 * segments. Keys are the contract IDs, so selections survive moves, history and re-ordering.
 */
export function buildReliefTree(artwork: ReliefArtwork, label = 'Relief artwork'): ArtworkTreeNode {
  const base = { nodeId: RELIEF_ROOT, identity: 'persistent' as const, generatedText: false };
  const entities = artwork.entities.map((e, i): ArtworkTreeNode => {
    const state = { entityId: e.id, ...(e.excluded ? { excluded: true } : {}), ...(e.locked ? { locked: true } : {}) };
    const contour = (c: ReliefContour, n: number): ArtworkTreeNode => {
      const pts = contourPoints(c);
      return {
        ...base, ...state, key: c.id, reliefId: c.id, kind: n < 0 ? 'outerOutline' : 'innerOutline', label: n < 0 ? 'Outer outline' : `Inner outline ${n + 1}`,
        areaMm2: absArea(pts), bounds: bounds2([{ outer: pts, holes: [] }]), pointCount: pts.length, treatmentId: e.treatmentId,
        children: c.segments.map((g, k): ArtworkTreeNode => {
          const a = g.start, b = c.segments[(k + 1) % c.segments.length]!.start;
          return {
            ...base, ...state, key: g.id, reliefId: g.id, kind: 'segment', label: `Segment ${k + 1}`, areaMm2: 0, pointCount: 2,
            treatmentId: g.treatmentId ?? e.treatmentId, children: [],
            bounds: { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1])] },
          };
        }),
      };
    };
    const outer = contourPoints(e.outer), holes = e.holes.map(contourPoints);
    return {
      ...base, ...state, key: e.id, reliefId: e.id, kind: 'feature', treatmentId: e.treatmentId,
      label: e.source?.label ? `${e.source.label}` : e.glyphId ? `Glyph part ${i + 1}` : `Feature ${i + 1}`,
      ...(e.glyphId ? { glyphId: e.glyphId } : {}), ...(e.source ? { source: e.source } : {}), ...(e.text ? { textRun: e.text.runId } : {}),
      areaMm2: absArea(outer) - holes.reduce((s, h) => s + absArea(h), 0), bounds: bounds2([{ outer, holes }]),
      pointCount: outer.length + holes.reduce((s, h) => s + h.length, 0),
      children: [contour(e.outer, -1), ...e.holes.map((h, j) => contour(h, j))],
    };
  });
  const live = entities.filter((f) => !f.excluded);
  return {
    ...base, key: RELIEF_ROOT, kind: 'relief', label, areaMm2: live.reduce((s, f) => s + f.areaMm2, 0),
    bounds: entities.length ? { min: [Math.min(...entities.map((f) => f.bounds.min[0])), Math.min(...entities.map((f) => f.bounds.min[1]))],
      max: [Math.max(...entities.map((f) => f.bounds.max[0])), Math.max(...entities.map((f) => f.bounds.max[1]))] } : { min: [0, 0], max: [0, 0] },
    pointCount: entities.reduce((s, f) => s + f.pointCount, 0), children: entities,
  };
}

/** Depth-first order (the order a range selection walks). */
export function flatten(tree: ArtworkTreeNode): ArtworkTreeNode[] {
  const out: ArtworkTreeNode[] = [];
  const walk = (n: ArtworkTreeNode) => { out.push(n); n.children.forEach(walk); };
  walk(tree);
  return out;
}

export interface ArtworkSelection {
  readonly keys: readonly string[];
  /** Last clicked entity, for shift-range selection. */
  readonly anchor: string | null;
}

export const emptySelection: ArtworkSelection = { keys: [], anchor: null };

export function selectOnly(key: string): ArtworkSelection {
  return { keys: [key], anchor: key };
}

/** Ctrl/Cmd-click. */
export function toggle(sel: ArtworkSelection, key: string): ArtworkSelection {
  const has = sel.keys.includes(key);
  return { keys: has ? sel.keys.filter((k) => k !== key) : [...sel.keys, key], anchor: key };
}

/** Shift-click: everything of the clicked entity's kind between the anchor and the click, in tree order. */
export function extendTo(tree: ArtworkTreeNode, sel: ArtworkSelection, key: string): ArtworkSelection {
  const all = flatten(tree);
  const target = all.find((n) => n.key === key);
  const a = all.findIndex((n) => n.key === sel.anchor), b = all.findIndex((n) => n.key === key);
  if (!target || a < 0) return selectOnly(key);
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const range = all.slice(lo, hi + 1).filter((n) => n.kind === target.kind).map((n) => n.key);
  return { keys: [...new Set([...sel.keys, ...range])], anchor: sel.anchor };
}

export function selectAllOfKind(tree: ArtworkTreeNode, kind: ArtworkEntityKind): ArtworkSelection {
  const keys = flatten(tree).filter((n) => n.kind === kind).map((n) => n.key);
  return { keys, anchor: keys[0] ?? null };
}

const selectWhere = (tree: ArtworkTreeNode, key: string, same: (ref: ArtworkTreeNode, n: ArtworkTreeNode) => boolean): ArtworkSelection => {
  const all = flatten(tree), ref = all.find((n) => n.key === key);
  if (!ref) return emptySelection;
  return { keys: all.filter((n) => n.kind === ref.kind && same(ref, n)).map((n) => n.key), anchor: key };
};

/**
 * Entities of the same kind whose area lies within `ratio` of the reference (every button of a
 * similar size). Geometric similarity, not semantic: it also keeps to the reference's source colour
 * (when known) and included/excluded state, so similar-sized details of another colour or already
 * excluded artwork are not swept in.
 */
export function selectSimilarSize(tree: ArtworkTreeNode, key: string, ratio = 0.25): ArtworkSelection {
  const colour = (n: ArtworkTreeNode) => n.source?.colour?.toLowerCase();
  return selectWhere(tree, key, (r, n) => r.areaMm2 > 0 && n.areaMm2 > 0 && Math.abs(Math.log(n.areaMm2 / r.areaMm2)) <= Math.log1p(ratio)
    && (!colour(r) || colour(n) === colour(r)) && !!n.excluded === !!r.excluded);
}

/** Same treatment in effect (all hollow transfer regions, or every segment sharing an override). */
export function selectSameTreatment(tree: ArtworkTreeNode, key: string): ArtworkSelection {
  return selectWhere(tree, key, (r, n) => r.treatmentId !== undefined && n.treatmentId === r.treatmentId);
}

/** Same source colour (colour-based selection of traced artwork); entities only. */
export function selectSameColour(tree: ArtworkTreeNode, key: string): ArtworkSelection {
  return selectWhere(tree, key, (r, n) => !!r.source?.colour && n.source?.colour?.toLowerCase() === r.source.colour.toLowerCase());
}

/** Same semantic label from tracing or AI analysis (e.g. every "button"); entities only. */
export function selectSameLabel(tree: ArtworkTreeNode, key: string): ArtworkSelection {
  return selectWhere(tree, key, (r, n) => !!r.source?.label && n.source?.label === r.source.label);
}

/**
 * Included features with no crown at least `minWidthMm` wide anywhere (hairlines, specks, faint
 * stitching): shrinking them by half the width leaves nothing. A manufacturing warning, not an edit;
 * features that are only partly too thin are not selected.
 */
export function selectTooThin(artwork: ReliefArtwork, minWidthMm: number): ArtworkSelection {
  if (!(minWidthMm > 0)) throw new Error('The minimum width must be positive');
  const ring = (c: ReliefContour) => c.segments.map((s) => s.start);
  const keys = artwork.entities.filter((e) => !e.excluded
    && !offset([{ outer: ring(e.outer), holes: e.holes.map(ring) }], -minWidthMm / 2).length).map((e) => e.id);
  return { keys, anchor: keys[0] ?? null };
}

/** Every part of the same glyph occurrence (letter plus its diacritics or dots). */
export function selectGlyph(tree: ArtworkTreeNode, key: string): ArtworkSelection {
  const all = flatten(tree), ref = all.find((n) => n.key === key);
  const entity = ref && all.find((n) => n.kind === 'feature' && n.key === (ref.entityId ?? ref.key));
  if (!entity?.glyphId) return ref ? selectOnly(key) : emptySelection;
  return { keys: all.filter((n) => n.kind === 'feature' && n.glyphId === entity.glyphId).map((n) => n.key), anchor: key };
}

/** Drop keys that no longer exist after a document change (undo, re-trace, deletion, replaced ordinal region). */
export function prune(tree: ArtworkTreeNode, sel: ArtworkSelection): ArtworkSelection {
  const live = new Set(flatten(tree).map((n) => n.key));
  const keys = sel.keys.filter((k) => live.has(k));
  if (keys.length === sel.keys.length && (sel.anchor === null || live.has(sel.anchor))) return sel;
  return { keys, anchor: sel.anchor !== null && live.has(sel.anchor) ? sel.anchor : keys[0] ?? null };
}

/* ----------------------------------------------------------------------------------------------
 * Relief draft edits. Pure: each returns a new draft or throws a readable reason. Unknown or empty
 * selections and edits to locked entities are refused here, before any history entry is made;
 * applyRelief enforces locks again on commit.
 * -------------------------------------------------------------------------------------------- */

type Hit = { entity: ReliefEntity; level: 'entity' | 'contour' | 'segment' };

/** Which relief entities the keys touch. Throws on empty, unknown or locked selections. */
function resolve(artwork: ReliefArtwork, keys: readonly string[]): Hit[] {
  if (!keys.length) throw new Error('Select artwork first');
  const where = new Map<string, Hit>();
  for (const e of artwork.entities) {
    where.set(e.id, { entity: e, level: 'entity' });
    for (const c of [e.outer, ...e.holes]) {
      where.set(c.id, { entity: e, level: 'contour' });
      for (const s of c.segments) where.set(s.id, { entity: e, level: 'segment' });
    }
  }
  const hits = keys.map((k) => where.get(k));
  if (hits.some((h) => !h)) throw new Error('The selection no longer matches the artwork; select again');
  const locked = hits.find((h) => h!.entity.locked);
  if (locked) throw new Error(`${locked.entity.source?.label ?? 'This artwork'} is locked; unlock it first`);
  return hits as Hit[];
}

/**
 * Editable text (schema 16 `ReliefEntity.text`) is rebuilt from its settings, so an edit to its
 * outlines would be lost or would invalidate the run. Geometry edits refuse it until the person
 * converts it to outlines.
 */
export function refuseTextRuns(hits: readonly { entity: ReliefEntity }[], action: string) {
  const t = hits.find((h) => h.entity.text);
  if (t) throw new Error(`"${t.entity.text!.spec.content.slice(0, 40)}" is editable text; ${action} would change its letter outlines. Use Convert to outlines first, or edit the text.`);
}

/** Drop the editable-text metadata of every run touched by the selection (explicit conversion). */
export function convertTextToOutlines(artwork: ReliefArtwork, keys: readonly string[]): ReliefArtwork {
  const hits = resolve(artwork, keys);
  const runs = new Set(hits.flatMap((h) => (h.entity.text ? [h.entity.text.runId] : [])));
  if (!runs.size) throw new Error('The selection has no editable text');
  const members = artwork.entities.filter((e) => e.text && runs.has(e.text.runId));
  const locked = members.find((e) => e.locked);
  if (locked) throw new Error(`Part of "${locked.text!.spec.content.slice(0, 40)}" is locked; unlock it first`);
  const next = structuredClone(artwork);
  for (const e of next.entities) if (e.text && runs.has(e.text.runId)) delete e.text;
  return next;
}

/**
 * Give selected entities a treatment, and selected contours or segments a segment override.
 * Assigning the entity's own treatment to a segment removes the override.
 */
export function assignTreatment(artwork: ReliefArtwork, keys: readonly string[], treatmentId: string): ReliefArtwork {
  if (!artwork.treatments.some((t) => t.id === treatmentId)) throw new Error('Unknown treatment');
  resolve(artwork, keys);
  const picked = new Set(keys), next = structuredClone(artwork);
  for (const e of next.entities) {
    if (picked.has(e.id)) e.treatmentId = treatmentId;
    for (const c of [e.outer, ...e.holes])
      for (const g of c.segments) {
        if (picked.has(g.id) || picked.has(c.id)) g.treatmentId = treatmentId;
        if (g.treatmentId === e.treatmentId) delete g.treatmentId;
      }
  }
  return next;
}

/**
 * Make whole features hollow transfer cavities filled with `colour`. An existing transfer fill of
 * that colour is reused; otherwise a new one is created from the shared transfer targets (same
 * height, draft and rim as conversion uses). Returns the draft and the treatment used.
 */
export function assignTransferFill(artwork: ReliefArtwork, keys: readonly string[], colour: string): { artwork: ReliefArtwork; treatmentId: string } {
  if (!/^#[0-9a-f]{6}$/i.test(colour)) throw new Error('Choose a fill colour');
  const hits = resolve(artwork, keys);
  if (hits.some((h) => h.level !== 'entity')) throw new Error('Select whole features to make transfer cavities');
  const next = structuredClone(artwork);
  const t = sharedTreatment(next, transferProfile(colour));
  return { artwork: assignTreatment(next, keys, t.id), treatmentId: t.id };
}

/** The shared R23.5 primary relief profile (raised at the primary target, standard crown and draft). */
export function primaryProfile(): Omit<Treatment, 'id'> {
  const { primaryMm, crownMm, draftDeg } = reliefTargets;
  return { mode: 'raised', heightMm: primaryMm, crownMm, draftDeg };
}

/** The shared transfer-cavity profile for one fill colour. */
export function transferProfile(colour: string): Omit<Treatment, 'id'> {
  const { transferMm, crownMm, draftDeg } = reliefTargets;
  return { mode: 'hollow', heightMm: transferMm, crownMm, draftDeg, transfer: { floorMm: 0, fillThicknessMm: transferMm, colour: colour.toLowerCase() } };
}

/** True when a treatment matches a profile in every manufacturing field (id aside, colour case-insensitive). */
export function matchesProfile(t: Treatment, p: Omit<Treatment, 'id'>): boolean {
  if (t.mode !== p.mode || t.heightMm !== p.heightMm || t.crownMm !== p.crownMm || t.draftDeg !== p.draftDeg) return false;
  if (!t.transfer || !p.transfer) return !t.transfer && !p.transfer;
  return t.transfer.floorMm === p.transfer.floorMm && t.transfer.fillThicknessMm === p.transfer.fillThicknessMm
    && t.transfer.colour.toLowerCase() === p.transfer.colour.toLowerCase();
}

/**
 * Find the treatment that exactly matches a shared profile, or add one (mutates `artwork`). A custom
 * treatment that only shares the height or colour is never reused, so automatic edits cannot pick
 * up a user's custom crown or draft by accident.
 */
export function sharedTreatment(artwork: ReliefArtwork, p: Omit<Treatment, 'id'>): Treatment {
  let t = artwork.treatments.find((x) => matchesProfile(x, p));
  if (!t) { t = { id: newId('t'), ...structuredClone(p) }; artwork.treatments.push(t); }
  return t;
}

/** Exclude (kept in the draft, omitted from preview and planning) or restore whole entities. */
export function setExcluded(artwork: ReliefArtwork, keys: readonly string[], excluded: boolean): ReliefArtwork {
  const hits = resolve(artwork, keys);
  if (hits.some((h) => h.level !== 'entity')) throw new Error('Exclude whole features, not outlines or segments');
  const ids = new Set(keys), next = structuredClone(artwork);
  for (const e of next.entities) if (ids.has(e.id)) { if (excluded) e.excluded = true; else delete e.excluded; }
  return next;
}

/** Lock entities. Unlocking is its own edit (shared contract): only the lock flag may change. */
export function setLocked(artwork: ReliefArtwork, keys: readonly string[], locked: boolean): ReliefArtwork {
  if (!keys.length) throw new Error('Select artwork first');
  const ids = new Set(keys), next = structuredClone(artwork);
  const found = next.entities.filter((e) => ids.has(e.id));
  if (found.length !== ids.size) throw new Error('Lock whole features that still exist');
  for (const e of found) if (locked) e.locked = true; else delete e.locked;
  return next;
}

/**
 * Fill holes: remove the selected inner outlines, or every inner outline of the selected features,
 * so the counter becomes part of the feature (e.g. button crosses removed, a button made one solid
 * transfer cavity). Outer outlines and segments cannot be filled.
 */
export function fillHoles(artwork: ReliefArtwork, keys: readonly string[]): ReliefArtwork {
  const hits = resolve(artwork, keys);
  refuseTextRuns(hits, 'filling holes');
  if (hits.some((h) => h.level === 'segment')) throw new Error('Select inner outlines or whole features to fill');
  const picked = new Set(keys), next = structuredClone(artwork);
  let filled = 0;
  for (const e of next.entities) {
    if (picked.has(e.outer.id)) throw new Error('An outer outline cannot be filled; select its inner outlines');
    const before = e.holes.length;
    e.holes = picked.has(e.id) ? [] : e.holes.filter((h) => !picked.has(h.id));
    filled += before - e.holes.length;
  }
  if (!filled) throw new Error('The selection has no holes to fill');
  return next;
}

/**
 * Merge whole features into one: the union of their areas, with gaps up to `bridgeMm` wide closed
 * (a morphological closing by half that width, using the shared contours geometry). Use it to make
 * one transfer region from pieces split by thin lines (a horn cut into bands by its stripes). The
 * result keeps the first selected feature's ID, treatment, source and state; its outlines get fresh
 * IDs because the geometry is new. Refuses when the pieces would not join into one feature.
 */
/** Segment treatment overrides would be lost when an outline is rebuilt: such features are refused. */
function rejectSegmentOverrides(hits: readonly Hit[], action: string) {
  const e = hits.find(({ entity }) => [entity.outer, ...entity.holes].some((c) => c.segments.some((g) => g.treatmentId !== undefined)));
  if (e) throw new Error(`${e.entity.source?.label ?? 'A selected feature'} has per-segment treatments; ${action} would rebuild its outline and drop them. Assign one treatment to the whole feature first`);
}

/**
 * Merge whole features into one. The result keeps the identity, source (name, colour) and glyph of
 * `keepId` (the selection's anchor, named on the button), whatever the selection order. Mixed
 * states are refused rather than resolved silently: the features must share one treatment, one
 * exclusion state and one glyph, and none may carry per-segment treatments.
 */
export function mergeEntities(artwork: ReliefArtwork, keys: readonly string[], bridgeMm: number, keepId: string = keys[0] ?? ''): ReliefArtwork {
  const hits = resolve(artwork, keys);
  if (hits.some((h) => h.level !== 'entity') || new Set(keys).size < 2) throw new Error('Select two or more whole features to merge');
  refuseTextRuns(hits, 'merging');
  if (!(bridgeMm >= 0 && bridgeMm <= 5)) throw new Error('The bridged gap must be between 0 and 5 mm');
  const keep = hits.find((h) => h.entity.id === keepId)?.entity;
  if (!keep) throw new Error('Choose which selected feature the merged feature keeps');
  if (new Set(hits.map((h) => h.entity.treatmentId)).size > 1) throw new Error('The selected features have different treatments; apply one treatment to all of them before merging');
  if (new Set(hits.map((h) => !!h.entity.excluded)).size > 1) throw new Error('Some selected features are excluded; exclude or restore all of them before merging');
  if (new Set(hits.map((h) => h.entity.glyphId ?? '')).size > 1) throw new Error('The selected features belong to different letters; merging would join their glyphs');
  rejectSegmentOverrides(hits, 'merging');
  const ring = (c: ReliefContour) => c.segments.map((g) => [g.start[0], g.start[1]] as [number, number]);
  const regions: Region[] = hits.map(({ entity: e }) => ({ outer: ring(e.outer), holes: e.holes.map(ring) }));
  const merged = bridgeMm > 0 ? closing(normalize(regions), bridgeMm / 2, 0.01) : normalize(regions);
  if (merged.length !== 1) throw new Error(`The features stay in ${merged.length} separate pieces; bridge wider gaps or select touching features`);
  const contour = (r: readonly (readonly [number, number])[]): ReliefContour => ({ id: newId('c'), segments: r.map((p) => ({ id: newId('s'), start: [p[0], p[1]] })) });
  const drop = new Set(keys);
  const next = structuredClone(artwork);
  // The merged feature takes the place of the first selected feature in document order.
  const first = next.entities.findIndex((e) => drop.has(e.id));
  const out = next.entities.filter((e) => !drop.has(e.id));
  out.splice(first, 0, { ...structuredClone(keep), outer: contour(merged[0]!.outer), holes: merged[0]!.holes.map(contour) });
  next.entities = out;
  return next;
}

/**
 * Spacing that two facing walls of this draft need at the crown so their drafted roots keep the
 * root gap (R23.5 §2.4: crown gap minus both root offsets). Uses the tallest included treatment on
 * both sides, so it is conservative, and never less than `minGapMm`.
 */
export function reliefClearanceMm(artwork: ReliefArtwork, minGapMm: number): number {
  const used = new Set(artwork.entities.filter((e) => !e.excluded).map((e) => e.treatmentId));
  const flare = Math.max(0, ...artwork.treatments.filter((t) => used.has(t.id) && t.mode !== 'recessed')
    .map((t) => draftProfile(t.heightMm, t.draftDeg, 0).at(-1)!.s));
  return Math.max(minGapMm, 2 * flare + reliefTargets.rootGapMm);
}

export interface PrepareOptions {
  /** Tracing artefacts narrower than twice this are removed (spikes trimmed, slivers and pinholes filled), in mm. */
  cleanMm: number;
  /** Gaps and slits inside a feature narrower than this are closed: they could not keep the drafted root gap (mm). */
  gapMm: number;
  /** Largest outline deviation allowed when removing redundant points (mm). */
  simplifyMm: number;
}
export interface PrepareChange {
  id: string;
  label: string | null;
  beforeMm2: number;
  afterMm2: number;
  /** Area added and removed (mm²); both count towards changedMm2. */
  addedMm2: number;
  removedMm2: number;
  holesBefore: number;
  holesAfter: number;
  /** IDs of the pieces the feature became (the first keeps the original ID). */
  pieces: string[];
  /** Centres of the changed spots (readable mm), for markers; at most 200 per feature. */
  spots: [number, number][];
}
export interface PrepareResult {
  artwork: ReliefArtwork;
  /** Area added or removed, summed over the features (mm²). */
  changedMm2: number;
  /** Features that came apart into several pieces (each piece keeps the treatment and source). */
  split: string[];
  /** Points before and after, over the prepared features. */
  points: [number, number];
  /** Per changed feature, in document order. */
  changes: PrepareChange[];
  options: PrepareOptions;
}

/**
 * Prepare traced outlines for the drafted relief, as a proposal reviewed before it is applied:
 * remove tracing artefacts narrower than 2×cleanMm (a morphological opening, then a closing),
 * close slits and gaps inside each feature narrower than `gapMm` (they cannot keep the drafted
 * root gap, R23.5 §2.4), and drop points that deviate less than `simplifyMm`. Gaps between
 * separate features are not touched. A feature that comes apart keeps its ID on the largest piece;
 * the other pieces get new IDs with the same treatment, source and state. Features with
 * per-segment treatments are refused. Uses the shared contours operations only. This does not
 * replace the kernel's local draft analysis: a slit drawn on purpose is the user's to keep.
 */
export function prepareOutlines(artwork: ReliefArtwork, keys: readonly string[], o: PrepareOptions): PrepareResult {
  const hits = resolve(artwork, keys);
  if (hits.some((h) => h.level !== 'entity')) throw new Error('Select whole features to prepare');
  rejectSegmentOverrides(hits, 'cleaning');
  refuseTextRuns(hits, 'cleaning');
  if (!(o.cleanMm >= 0 && o.gapMm >= 0 && o.simplifyMm >= 0) || o.cleanMm > 0.5 || o.gapMm > 3 || o.simplifyMm > 0.1)
    throw new Error('Preparation tolerances are out of range');
  const ring = (c: ReliefContour) => c.segments.map((g) => [g.start[0], g.start[1]] as [number, number]);
  const area = (g: Region) => Math.abs(ringArea(g.outer)) - g.holes.reduce((s, h) => s + Math.abs(ringArea(h)), 0);
  const sum = (rs: Region[]) => rs.reduce((s, x) => s + area(x), 0);
  const contour = (r: readonly (readonly [number, number])[]): ReliefContour => ({ id: newId('c'), segments: r.map((p) => ({ id: newId('s'), start: [p[0], p[1]] })) });
  const centre = (g: Region): [number, number] => {
    const xs = g.outer.map((p) => p[0]), ys = g.outer.map((p) => p[1]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  };
  const picked = new Set(hits.map((h) => h.entity.id));
  let before = 0, after = 0;
  const split: string[] = [];
  const changes: PrepareChange[] = [];
  const next = structuredClone(artwork);
  next.entities = next.entities.flatMap((e) => {
    if (!picked.has(e.id)) return [e];
    const g: Region = { outer: ring(e.outer), holes: e.holes.map(ring) };
    let r: Region[] = [g];
    if (o.cleanMm > 0) r = closing(opening(r, o.cleanMm), o.cleanMm);
    if (o.gapMm > 0) r = closing(r, o.gapMm / 2);
    if (o.simplifyMm > 0) r = simplify(r, o.simplifyMm);
    if (!r.length) throw new Error(`${e.source?.label ?? 'A feature'} is narrower than the clean-up tolerance everywhere; exclude it instead`);
    r.sort((a, b) => area(b) - area(a));
    const added = normalize(difference(r, [g])), removed = normalize(difference([g], r));
    const addedMm2 = sum(added), removedMm2 = sum(removed);
    before += g.outer.length + g.holes.reduce((s, h) => s + h.length, 0);
    after += r.reduce((s, x) => s + x.outer.length + x.holes.reduce((u, h) => u + h.length, 0), 0);
    if (r.length > 1) split.push(e.id);
    const out = r.map((x, i) => ({ ...structuredClone(e), ...(i ? { id: newId('e') } : {}), outer: contour(x.outer), holes: x.holes.map(contour) }));
    if (addedMm2 + removedMm2 > 1e-6 || r.length > 1) changes.push({
      id: e.id, label: e.source?.label ?? null, beforeMm2: area(g), afterMm2: sum(r), addedMm2, removedMm2,
      holesBefore: g.holes.length, holesAfter: r.reduce((s, x) => s + x.holes.length, 0), pieces: out.map((x) => x.id),
      spots: [...added, ...removed].filter((x) => area(x) > 1e-4).slice(0, 200).map(centre),
    });
    return out;
  });
  const changedMm2 = changes.reduce((s, c) => s + c.addedMm2 + c.removedMm2, 0);
  return { artwork: next, changedMm2, split, points: [before, after], changes, options: { ...o } };
}

export interface ReinforceOptions {
  /** Minimum crown width every part should reach (mm). */
  minWidthMm: number;
  /** Space kept open inside the features and to every other included feature (mm). */
  minGapMm: number;
  stepMm: number;
  /** Current longest side of the artwork, so the result can suggest an enlargement. */
  longestMm?: number;
}

export interface ReinforceResult {
  artwork: ReliefArtwork;
  addedAreaMm2: number;
  /** Area still below the minimum width (it could not grow without closing a gap). */
  remainingThinMm2: number;
  alternatives: Alternative[];
}

/**
 * Thin-only reinforcement of whole features with the shared thickening engine: only parts below the
 * minimum width grow, the original outline is always kept, gaps and counters narrower than the
 * spacing are left as drawn, and growth never comes closer than `minGapMm` to another included
 * feature. Features keep their identity, treatment and source; new contours get fresh IDs.
 */
export function reinforceEntities(artwork: ReliefArtwork, keys: readonly string[], o: ReinforceOptions): ReinforceResult {
  const hits = resolve(artwork, keys);
  if (hits.some((h) => h.level !== 'entity')) throw new Error('Select whole features to reinforce');
  refuseTextRuns(hits, 'reinforcing');
  if (!(o.minWidthMm > 0 && o.minGapMm >= 0 && o.stepMm > 0)) throw new Error('Reinforcement needs a positive width and step');
  const ring = (c: ReliefContour) => c.segments.map((g) => [g.start[0], g.start[1]] as [number, number]);
  const regionOf = (e: ReliefEntity): Region => ({ outer: ring(e.outer), holes: e.holes.map(ring) });
  const picked = new Set(hits.map((h) => h.entity.id));
  const originals = hits.map((h) => regionOf(h.entity));
  const t = thicken(originals, { minFeatureWidthMm: o.minWidthMm, minGapMm: o.minGapMm, stepMm: o.stepMm, ...(o.longestMm ? { longestMm: o.longestMm } : {}) });
  const others = artwork.entities.filter((e) => !e.excluded && !picked.has(e.id)).map(regionOf);
  const keepOut = others.length ? offset(normalize(others), o.minGapMm) : [];
  const inside = (p: [number, number], g: Region) => pointInRing(p, g.outer) && !g.holes.some((h) => pointInRing(p, h));
  const contour = (r: readonly (readonly [number, number])[]): ReliefContour => ({ id: newId('c'), segments: r.map((p) => ({ id: newId('s'), start: [p[0], p[1]] })) });
  const grown = new Map<string, Region>();
  const owner = new Map<Region, string>();
  hits.forEach(({ entity: e }, i) => {
    const original = originals[i]!;
    // The result always contains the original: its piece is the one holding the original's area.
    const piece = t.regions.find((g) => inside(original.outer[0]!, g) || normalize(difference([original], [g])).length === 0);
    if (!piece) throw new Error('Reinforcement lost a feature; nothing was changed');
    const prior = owner.get(piece);
    if (prior) throw new Error('Reinforcing would join two selected features; select them one at a time or merge them first');
    owner.set(piece, e.id);
    const kept = normalize(union([original], keepOut.length ? difference([piece], keepOut) : [piece]));
    if (kept.length !== 1) throw new Error('Reinforcement would split a feature; nothing was changed');
    grown.set(e.id, kept[0]!);
  });
  const next = structuredClone(artwork);
  let added = 0;
  next.entities = next.entities.map((e) => {
    const g = grown.get(e.id);
    if (!g) return e;
    added += Math.abs(ringArea(g.outer)) - g.holes.reduce((s, h) => s + Math.abs(ringArea(h)), 0)
      - Math.abs(ringArea(ring(e.outer))) + e.holes.reduce((s, h) => s + Math.abs(ringArea(ring(h))), 0);
    return { ...e, outer: contour(g.outer), holes: g.holes.map(contour) };
  });
  const thin = t.remainingThin.reduce((s, g) => s + Math.abs(ringArea(g.outer)) - g.holes.reduce((u, h) => u + Math.abs(ringArea(h)), 0), 0);
  return { artwork: next, addedAreaMm2: added, remainingThinMm2: thin, alternatives: t.alternatives };
}

/**
 * Commit a reviewed draft with the shared revisioned command. `base` is the project ID and
 * revision captured when the edit was proposed, so an edit against an older document is refused
 * as stale. A draft identical to the current one is refused without creating a history entry.
 */
export function commitRelief(store: DocumentStore, base: { projectId: string; revision: number }, artwork: ReliefArtwork): ReliefReply {
  if (store.project.relief && stableStringify(store.project.relief) === stableStringify(artwork))
    return { projectId: store.project.id, revision: store.revision, issues: [{ code: 'invalid', message: 'Nothing changed.' }] };
  return applyRelief(store, { version: 1, op: 'replace', artwork, projectId: base.projectId, revision: base.revision });
}

/** A command the selection can drive, with the reason when it cannot. */
export interface SelectionCommand {
  id: 'moveStampRegion' | 'assignTreatment' | 'exclude' | 'restore' | 'lock' | 'unlock' | 'fillHoles' | 'merge' | 'reinforce' | 'transferFill' | 'prepare' | 'transform' | 'delete' | 'convertText';
  label: string;
  enabled: boolean;
  reason?: string;
}

/**
 * Commands available for the selection. Legacy trees only offer the existing region move, and only
 * on one fingerprinted ordinal feature; relief trees offer the draft edits above.
 */
export function selectionCommands(tree: ArtworkTreeNode, sel: ArtworkSelection, stampLocked: boolean): SelectionCommand[] {
  const byKey = new Map(flatten(tree).map((n) => [n.key, n]));
  const picked = sel.keys.map((k) => byKey.get(k));
  if (!picked.length) return [];
  const cmd = (id: SelectionCommand['id'], label: string, reason?: string): SelectionCommand => (reason ? { id, label, enabled: false, reason } : { id, label, enabled: true });
  if (picked.some((n) => !n)) return [cmd('assignTreatment', 'Assign treatment', 'The selection no longer matches the artwork; select again')];
  const nodes = picked as ArtworkTreeNode[];
  if (nodes.some((n) => n.kind === 'stamp' || n.kind === 'relief')) return [];
  if (nodes[0]!.identity === 'ordinal') {
    const n = nodes[0]!;
    let reason: string | undefined;
    if (stampLocked) reason = 'The stamp is locked';
    else if (nodes.length !== 1 || n.kind !== 'feature' || n.regionIndex === undefined) reason = 'Select one region to move it';
    else if (n.generatedText) reason = 'Generated text regions follow the text settings';
    else if (n.pointCount > REGION_EDIT_POINT_LIMIT) reason = `Regions over ${REGION_EDIT_POINT_LIMIT.toLocaleString()} vertices are read-only`;
    return [cmd('moveStampRegion', 'Move region', reason)];
  }
  const locked = nodes.some((n) => n.locked) ? 'Locked artwork cannot be edited; unlock it first' : undefined;
  const wholeOnly = nodes.every((n) => n.kind === 'feature') ? undefined : 'Select whole features';
  const anyExcluded = nodes.some((n) => n.excluded), allExcluded = nodes.every((n) => n.excluded);
  // The relief preview rejects mixed segment treatments (kernel reliefPreview 'unsupported'), so a
  // segment or outline override would not reach geometry yet: keep it off until the engine builds it.
  const partial = nodes.some((n) => n.kind !== 'feature') ? 'Per-outline and per-segment treatments are not built by the geometry engine yet' : undefined;
  return [
    cmd('assignTreatment', 'Assign treatment', locked ?? partial),
    cmd('exclude', 'Exclude', locked ?? wholeOnly ?? (allExcluded ? 'Already excluded' : undefined)),
    cmd('restore', 'Restore', locked ?? wholeOnly ?? (anyExcluded ? undefined : 'Nothing excluded in the selection')),
    cmd('fillHoles', 'Fill holes', locked ?? (nodes.every((n) => n.kind === 'innerOutline' || (n.kind === 'feature' && n.children.some((c) => c.kind === 'innerOutline')))
      ? undefined : 'Select features with holes, or inner outlines')),
    cmd('merge', 'Merge', locked ?? wholeOnly ?? (nodes.length > 1 ? undefined : 'Select two or more features to merge')),
    cmd('transferFill', 'Make transfer', locked ?? wholeOnly),
    cmd('prepare', 'Clean outlines', locked ?? wholeOnly),
    cmd('reinforce', 'Reinforce', locked ?? wholeOnly ?? (anyExcluded ? 'Restore excluded features before reinforcing them' : undefined)),
    cmd('transform', 'Transform', locked ?? wholeOnly),
    cmd('delete', 'Delete', locked ?? wholeOnly),
    cmd('convertText', 'Convert to outlines', locked ?? (nodes.some((n) => n.textRun) ? undefined : 'Only editable text can be converted')),
    cmd('lock', 'Lock', wholeOnly ?? (nodes.every((n) => n.locked) ? 'Already locked' : undefined)),
    cmd('unlock', 'Unlock', wholeOnly ?? (nodes.some((n) => n.locked) ? undefined : 'Nothing locked in the selection')),
  ];
}

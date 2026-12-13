/**
 * Artwork object tree and selection model for the artwork editor (Claude-owned UI layer).
 *
 * This is an ADAPTER over the current document: a stamp's `artwork.detail` regions are identified
 * by the parent stamp ID plus their ordinal (see `REGION_EDIT_POINT_LIMIT` in
 * @charm-studio/document/profile). There is no canonical artwork-entity schema yet; when the shared
 * contract (docs/claude/ARTWORK_EDITOR_ARCHITECTURE.md §4) lands, `buildArtworkTree` is the only
 * place that changes: keys will come from persistent entity IDs instead of ordinals.
 *
 * Nothing here edits geometry. The tree describes what can be selected; `selectionCommands` says
 * which shared CAD commands the current selection can drive. Only commands that exist in
 * @charm-studio/document are listed, so the UI never shows a control without real geometry behind it.
 */
import { applyRelief, profileBounds, profilePointCount, REGION_EDIT_POINT_LIMIT, type DocumentStore, type ProfileRegion, type ReliefArtwork, type ReliefContour, type ReliefReply, type StampNode } from '@charm-studio/document';

export type ArtworkEntityKind = 'stamp' | 'feature' | 'outerOutline' | 'innerOutline' | 'relief' | 'segment';

/**
 * How the key was derived. 'ordinal' keys (legacy stamp detail) go stale when regions are
 * re-traced or reordered; 'persistent' keys are schema 11 relief IDs (docs/RELIEF_HANDOFF.md).
 */
export type IdentitySource = 'ordinal' | 'persistent';

export interface ArtworkTreeNode {
  key: string;
  kind: ArtworkEntityKind;
  label: string;
  /** The document node (stamp) this entity belongs to. */
  nodeId: string;
  /** Index into `artwork.detail` (features and outlines). */
  regionIndex?: number;
  /** -1 = outer boundary, j ≥ 0 = holes[j] (outlines only). */
  ringIndex?: number;
  /** Filled area, mm² (features: outer minus holes; outlines: enclosed area). */
  areaMm2: number;
  bounds: { min: [number, number]; max: [number, number] };
  pointCount: number;
  identity: IdentitySource;
  /** Generated text: outlines regenerate from the text settings, so per-letter edits are unavailable. */
  generatedText: boolean;
  /** Relief draft only: the treatment in effect (segment overrides included) and the glyph occurrence. */
  treatmentId?: string;
  glyphId?: string;
  children: ArtworkTreeNode[];
}

const ringArea = (r: readonly (readonly [number, number])[]) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
  return Math.abs(a / 2);
};

const bounds2 = (rs: readonly ProfileRegion[]) => {
  const b = profileBounds(rs, 1);
  return { min: [b.min[0], b.min[1]] as [number, number], max: [b.max[0], b.max[1]] as [number, number] };
};

export const featureKey = (nodeId: string, region: number) => `${nodeId}/r${region}`;
export const outlineKey = (nodeId: string, region: number, ring: number) => `${featureKey(nodeId, region)}/${ring < 0 ? 'outer' : `h${ring}`}`;

/** Build the selectable hierarchy of one stamp: stamp → features (detail regions) → outlines. */
export function buildArtworkTree(stamp: StampNode): ArtworkTreeNode {
  const generatedText = stamp.artwork.text !== null;
  const detail = stamp.artwork.detail;
  const features = detail.map((g, i): ArtworkTreeNode => {
    const outline = (ring: number): ArtworkTreeNode => {
      const pts = ring < 0 ? g.outer : g.holes[ring]!;
      return {
        key: outlineKey(stamp.id, i, ring), kind: ring < 0 ? 'outerOutline' : 'innerOutline',
        label: ring < 0 ? 'Outer outline' : `Inner outline ${ring + 1}`, nodeId: stamp.id, regionIndex: i, ringIndex: ring,
        areaMm2: ringArea(pts), bounds: bounds2([{ outer: pts, holes: [] }]), pointCount: pts.length, identity: 'ordinal', generatedText, children: [],
      };
    };
    return {
      key: featureKey(stamp.id, i), kind: 'feature', label: `${generatedText ? 'Text outline' : 'Region'} ${i + 1}`, nodeId: stamp.id, regionIndex: i,
      areaMm2: ringArea(g.outer) - g.holes.reduce((s, h) => s + ringArea(h), 0), bounds: bounds2([g]), pointCount: profilePointCount([g]),
      identity: 'ordinal', generatedText, children: [outline(-1), ...g.holes.map((_, j) => outline(j))],
    };
  });
  return {
    key: stamp.id, kind: 'stamp', label: stamp.name, nodeId: stamp.id, areaMm2: features.reduce((s, f) => s + f.areaMm2, 0),
    bounds: detail.length ? bounds2(detail) : { min: [0, 0], max: [0, 0] }, pointCount: profilePointCount(detail), identity: 'ordinal', generatedText, children: features,
  };
}

const contourPoints = (c: ReliefContour) => c.segments.map((g) => g.start);

/**
 * Selectable hierarchy of the schema 11 relief draft: draft → entities → outer/inner contours →
 * directed segments. Keys are the persistent IDs from the shared contract, so selections survive
 * moves, history and re-ordering. Segment treatment overrides are reported on the segment.
 */
export function buildReliefTree(artwork: ReliefArtwork, label = 'Relief artwork'): ArtworkTreeNode {
  const base = { nodeId: 'relief', identity: 'persistent' as const, generatedText: false };
  const contour = (c: ReliefContour, outer: boolean, entityTreatment: string, n: number): ArtworkTreeNode => {
    const pts = contourPoints(c);
    return {
      ...base, key: c.id, kind: outer ? 'outerOutline' : 'innerOutline', label: outer ? 'Outer outline' : `Inner outline ${n + 1}`,
      areaMm2: ringArea(pts), bounds: bounds2([{ outer: pts, holes: [] }]), pointCount: pts.length, treatmentId: entityTreatment,
      children: c.segments.map((g, i): ArtworkTreeNode => {
        const a = g.start, b = c.segments[(i + 1) % c.segments.length]!.start;
        return {
          ...base, key: g.id, kind: 'segment', label: `Segment ${i + 1}`, areaMm2: 0, pointCount: 2, treatmentId: g.treatmentId ?? entityTreatment,
          bounds: { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1])] }, children: [],
        };
      }),
    };
  };
  const entities = artwork.entities.map((e, i): ArtworkTreeNode => {
    const outer = contourPoints(e.outer), holes = e.holes.map(contourPoints);
    return {
      ...base, key: e.id, kind: 'feature', label: e.glyphId ? `Glyph ${i + 1}` : `Feature ${i + 1}`, treatmentId: e.treatmentId,
      ...(e.glyphId ? { glyphId: e.glyphId } : {}),
      areaMm2: ringArea(outer) - holes.reduce((s, h) => s + ringArea(h), 0), bounds: bounds2([{ outer, holes }]),
      pointCount: outer.length + holes.reduce((s, h) => s + h.length, 0),
      children: [contour(e.outer, true, e.treatmentId, -1), ...e.holes.map((h, j) => contour(h, false, e.treatmentId, j))],
    };
  });
  return {
    ...base, key: 'relief', kind: 'relief', label, areaMm2: entities.reduce((s, f) => s + f.areaMm2, 0),
    bounds: entities.length ? { min: [Math.min(...entities.map((f) => f.bounds.min[0])), Math.min(...entities.map((f) => f.bounds.min[1]))],
      max: [Math.max(...entities.map((f) => f.bounds.max[0])), Math.max(...entities.map((f) => f.bounds.max[1]))] } : { min: [0, 0], max: [0, 0] },
    pointCount: entities.reduce((s, f) => s + f.pointCount, 0), children: entities,
  };
}

/** Select every entity of the reference's kind that uses the same treatment (e.g. all hollow transfer regions). */
export function selectSameTreatment(tree: ArtworkTreeNode, key: string): ArtworkSelection {
  const all = flatten(tree), ref = all.find((n) => n.key === key);
  if (!ref?.treatmentId) return selectOnly(key);
  return { keys: all.filter((n) => n.kind === ref.kind && n.treatmentId === ref.treatmentId).map((n) => n.key), anchor: key };
}

/**
 * Draft edit: give the selected entities a treatment (whole entity) and the selected segments a
 * segment override. Returns a new draft; the input is not changed. Pass the result to
 * `commitRelief` — nothing here touches the document or geometry.
 */
export function assignTreatment(artwork: ReliefArtwork, keys: readonly string[], treatmentId: string): ReliefArtwork {
  if (!artwork.treatments.some((t) => t.id === treatmentId)) throw new Error('Unknown treatment');
  const picked = new Set(keys), next = structuredClone(artwork);
  for (const e of next.entities) {
    const whole = picked.has(e.id);
    if (whole) e.treatmentId = treatmentId;
    for (const c of [e.outer, ...e.holes])
      for (const g of c.segments) {
        if (picked.has(g.id) || picked.has(c.id)) g.treatmentId = treatmentId === e.treatmentId ? undefined : treatmentId;
        else if (whole && g.treatmentId === treatmentId) delete g.treatmentId;
        if (g.treatmentId === undefined) delete g.treatmentId;
      }
  }
  return next;
}

/**
 * Commit a reviewed draft with the shared revisioned command. `base` is the project ID and
 * revision captured when the edit was proposed, so an edit made against an older document is
 * refused as stale instead of overwriting newer work.
 */
export function commitRelief(store: DocumentStore, base: { projectId: string; revision: number }, artwork: ReliefArtwork): ReliefReply {
  return applyRelief(store, { version: 1, op: 'replace', artwork, ...base });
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

/**
 * Select entities of the same kind whose area lies within `ratio` of the reference (e.g. every
 * button of a similar size). A geometric similarity, not a semantic one: semantic selection needs
 * labels from the image-analysis pipeline (architecture doc §5).
 */
export function selectSimilarSize(tree: ArtworkTreeNode, key: string, ratio = 0.25): ArtworkSelection {
  const all = flatten(tree), ref = all.find((n) => n.key === key);
  if (!ref || ref.areaMm2 <= 0) return selectOnly(key);
  const keys = all.filter((n) => n.kind === ref.kind && n.areaMm2 > 0 && Math.abs(Math.log(n.areaMm2 / ref.areaMm2)) <= Math.log1p(ratio)).map((n) => n.key);
  return { keys, anchor: key };
}

/** Drop keys that no longer exist after a document change (undo, re-trace, deletion). */
export function prune(tree: ArtworkTreeNode, sel: ArtworkSelection): ArtworkSelection {
  const live = new Set(flatten(tree).map((n) => n.key));
  const keys = sel.keys.filter((k) => live.has(k));
  if (keys.length === sel.keys.length && (sel.anchor === null || live.has(sel.anchor))) return sel;
  return { keys, anchor: sel.anchor !== null && live.has(sel.anchor) ? sel.anchor : keys[0] ?? null };
}

/** A shared CAD command the selection can drive, with the reason when it cannot. */
export interface SelectionCommand {
  id: 'moveStampRegion';
  label: string;
  enabled: boolean;
  reason?: string;
}

/**
 * Commands that exist in @charm-studio/document today and apply to this selection. Per-feature
 * relief, treatments, exclusion and transfer cavities are deliberately absent until the shared
 * CAD commands exist (architecture doc §4.3).
 */
export function selectionCommands(tree: ArtworkTreeNode, sel: ArtworkSelection, locked: boolean): SelectionCommand[] {
  const byKey = new Map(flatten(tree).map((n) => [n.key, n]));
  const picked = sel.keys.map((k) => byKey.get(k)).filter((n): n is ArtworkTreeNode => !!n);
  if (!picked.length) return [];
  const move: SelectionCommand = { id: 'moveStampRegion', label: 'Move region', enabled: false };
  if (locked) move.reason = 'The stamp is locked';
  else if (picked.length !== 1 || picked[0]!.kind !== 'feature') move.reason = 'Select one region to move it';
  else if (picked[0]!.generatedText) move.reason = 'Generated text regions follow the text settings';
  else if (picked[0]!.pointCount > REGION_EDIT_POINT_LIMIT) move.reason = `Regions over ${REGION_EDIT_POINT_LIMIT.toLocaleString()} vertices are read-only`;
  else move.enabled = true;
  return [move];
}

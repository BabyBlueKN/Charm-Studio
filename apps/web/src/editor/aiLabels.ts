/**
 * AI feature labelling on the app side: what is described to the model, the numbered map picture
 * it may see, and how accepted rows become draft edits. The edits reuse the editor's own pure
 * operations (fill holes, transfer fill, exclude, treatment), so an AI proposal cannot do anything
 * the manual controls cannot, and it is committed as one undoable revisioned relief command.
 */
import { pointInRing, ringArea } from '@charm-studio/contours';
import { reliefTargets } from '@charm-studio/defaults';
import type { ReliefArtwork, ReliefEntity } from '@charm-studio/document';
import { MAX_LABEL_FEATURES, type LabelRow } from '../ai/labelContract';
import { assignTransferFill, assignTreatment, fillHoles, primaryProfile, setExcluded, sharedTreatment } from './artworkTree';

type Vec2 = [number, number];
const ring = (c: ReliefEntity['outer']): Vec2[] => c.segments.map((s) => [s.start[0], s.start[1]]);
const r1 = (v: number) => Math.round(v * 10) / 10;

export interface FeatureFact {
  n: number;
  colour: string | null;
  areaMm2: number;
  box: [number, number, number, number];
  holes: number;
  inside: number | null;
  treatment: string;
  excluded: boolean;
  locked: boolean;
  label: string | null;
}

/** Distance from p to the segment ab. */
function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** A point well inside the feature (outside its holes), for its number on the map. */
export function labelAnchor(e: ReliefEntity): Vec2 {
  const outer = ring(e.outer), holes = e.holes.map(ring);
  const xs = outer.map((p) => p[0]), ys = outer.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const rings = [outer, ...holes];
  let best: Vec2 = outer[0] ?? [0, 0], clearance = -1;
  const steps = 16;
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= steps; j++) {
      const p: Vec2 = [x0 + ((x1 - x0) * (i + 0.5)) / (steps + 1), y0 + ((y1 - y0) * (j + 0.5)) / (steps + 1)];
      if (!pointInRing(p, outer) || holes.some((h) => pointInRing(p, h))) continue;
      let d = Infinity;
      for (const r of rings) for (let k = 0; k < r.length; k++) d = Math.min(d, segDist(p, r[k]!, r[(k + 1) % r.length]!));
      if (d > clearance) { clearance = d; best = p; }
    }
  return best;
}

/** Compact per-feature facts sent to the model. Feature numbers are one-based entity order. */
export function featureFacts(draft: ReliefArtwork): FeatureFact[] {
  if (draft.entities.length > MAX_LABEL_FEATURES)
    throw new Error(`AI labelling handles up to ${MAX_LABEL_FEATURES} features; this draft has ${draft.entities.length}. Merge or exclude small fragments first.`);
  const mode = new Map(draft.treatments.map((t) => [t.id, t.transfer ? `transfer ${t.transfer.colour}` : `${t.mode} ${t.heightMm} mm`]));
  const outers = draft.entities.map((e) => ring(e.outer));
  const areas = outers.map((o) => Math.abs(ringArea(o)));
  return draft.entities.map((e, i) => {
    const o = outers[i]!, xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
    const probe = o[0]!;
    let inside: number | null = null;
    for (let k = 0; k < outers.length; k++)
      if (k !== i && areas[k]! > areas[i]! && pointInRing(probe, outers[k]!) && (inside === null || areas[k]! < areas[inside - 1]!)) inside = k + 1;
    const holeArea = e.holes.reduce((s, h) => s + Math.abs(ringArea(ring(h))), 0);
    return {
      n: i + 1, colour: e.source?.colour ?? null, areaMm2: r1(areas[i]! - holeArea),
      box: [r1(Math.min(...xs)), r1(Math.min(...ys)), r1(Math.max(...xs)), r1(Math.max(...ys))],
      holes: e.holes.length, inside, treatment: mode.get(e.treatmentId) ?? 'unknown',
      excluded: !!e.excluded, locked: !!e.locked, label: e.source?.label ?? null,
    };
  });
}

/**
 * The numbered map the model may see: each feature in its traced colour (excluded ones hatched
 * grey), with its number at an inside point. Readable side, Y up, white background.
 */
export function numberedMapSvg(draft: ReliefArtwork, sizePx = 768): { svg: string; width: number; height: number } {
  const pts = draft.entities.flatMap((e) => ring(e.outer));
  if (!pts.length) throw new Error('The draft has no features');
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = 0.04 * Math.max(x1 - x0, y1 - y0, 1);
  const w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad, k = sizePx / Math.max(w, h);
  const width = Math.round(w * k), height = Math.round(h * k);
  const P = (p: Vec2) => `${((p[0] - x0 + pad) * k).toFixed(1)},${((y1 + pad - p[1]) * k).toFixed(1)}`;
  const path = (r: Vec2[]) => `M${r.map(P).join('L')}Z`;
  const font = Math.max(10, Math.round(sizePx / 48));
  const shapes = draft.entities.map((e) => {
    const d = [ring(e.outer), ...e.holes.map(ring)].map(path).join('');
    const fill = e.excluded ? 'url(#x)' : /^#[0-9a-f]{6}$/i.test(e.source?.colour ?? '') ? e.source!.colour! : '#bbbbbb';
    return `<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="#333" stroke-width="0.6"/>`;
  });
  const numbers = draft.entities.map((e, i) => {
    const [x, y] = P(labelAnchor(e)).split(',');
    return `<text x="${x}" y="${y}">${i + 1}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<defs><pattern id="x" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#eee"/><line x1="0" y1="0" x2="0" y2="6" stroke="#999" stroke-width="2"/></pattern></defs>`
    + `<rect width="100%" height="100%" fill="#fff"/>${shapes.join('')}`
    + `<g font-family="Arial,Helvetica,sans-serif" font-size="${font}" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#000" stroke="#fff" stroke-width="${(font / 5).toFixed(1)}" paint-order="stroke">${numbers.join('')}</g></svg>`;
  return { svg, width, height };
}

/** The request summary: facts plus the draft's treatments (heights in mm), as compact JSON. */
export function labelSummary(draft: ReliefArtwork): string {
  const { primaryMm, transferMm } = reliefTargets;
  return JSON.stringify({ targets: { primaryMm, transferMm }, features: featureFacts(draft) });
}

/** Whether a row can be applied, and why not. */
export function rowBlocked(draft: ReliefArtwork, row: LabelRow): string | null {
  const e = draft.entities[row.feature - 1];
  if (!e) return 'Feature no longer exists';
  if (e.locked) return 'Locked';
  if (row.role === 'transfer' && !/^#[0-9a-f]{6}$/i.test(e.source?.colour ?? '')) return 'No traced colour to fill with';
  if (row.role === 'transfer' && e.text && e.holes.length) return 'Editable text with holes; convert it to outlines first';
  return null;
}

/** What a transfer row would erase: the feature's holes, filled to make one cavity. Null when nothing. */
export function fillLoss(draft: ReliefArtwork, row: LabelRow): { holes: number; areaMm2: number; holeIds: string[] } | null {
  const e = draft.entities[row.feature - 1];
  if (row.role !== 'transfer' || !e?.holes.length) return null;
  return { holes: e.holes.length, areaMm2: e.holes.reduce((s, h) => s + Math.abs(ringArea(ring(h))), 0), holeIds: e.holes.map((h) => h.id) };
}

/**
 * Apply accepted rows to the draft (pure). Each feature gets its name; roles map onto the editor's
 * operations: primary → raised at the primary target height (restoring an excluded feature),
 * transfer → holes filled (only when listed in `confirmedFills`) and a transfer cavity in its traced colour, exclude → excluded,
 * keep → name only. Blocked rows are refused rather than skipped silently.
 */
export function applyLabelRows(draft: ReliefArtwork, rows: readonly LabelRow[], confirmedFills: ReadonlySet<number> = new Set()): ReliefArtwork {
  for (const r of rows) {
    const why = rowBlocked(draft, r);
    if (why) throw new Error(`Feature ${r.feature}: ${why}`);
    const loss = fillLoss(draft, r);
    if (loss && !confirmedFills.has(r.feature)) throw new Error(`Feature ${r.feature}: confirm filling its ${loss.holes} hole${loss.holes > 1 ? 's' : ''} first`);
  }
  const id = (r: LabelRow) => draft.entities[r.feature - 1]!.id;
  let next = structuredClone(draft);
  for (const r of rows) {
    const e = next.entities.find((x) => x.id === id(r))!;
    e.source = { ...(e.source ?? { origin: 'trace' }), label: r.label };
  }
  const pick = (role: LabelRow['role']) => rows.filter((r) => r.role === role).map(id);
  const primary = pick('primary');
  if (primary.length) {
    const t = sharedTreatment(next, primaryProfile());
    next = setExcluded(assignTreatment(next, primary, t.id), primary, false);
  }
  const transfer = rows.filter((r) => r.role === 'transfer');
  if (transfer.length) {
    const holed = transfer.map(id).filter((k) => next.entities.find((e) => e.id === k)!.holes.length);
    if (holed.length) next = fillHoles(next, holed);
    const byColour = new Map<string, string[]>();
    for (const r of transfer) {
      const c = draft.entities[r.feature - 1]!.source!.colour!.toLowerCase();
      byColour.set(c, [...(byColour.get(c) ?? []), id(r)]);
    }
    for (const [colour, keys] of byColour) next = setExcluded(assignTransferFill(next, keys, colour).artwork, keys, false);
  }
  const excluded = pick('exclude');
  if (excluded.length) next = setExcluded(next, excluded, true);
  // Drop treatments no feature uses any more, so the draft does not accumulate orphans.
  const used = new Set(next.entities.flatMap((e) => [e.treatmentId, ...[e.outer, ...e.holes].flatMap((c) => c.segments.flatMap((s) => s.treatmentId ? [s.treatmentId] : []))]));
  next.treatments = next.treatments.filter((t) => used.has(t.id) || draft.treatments.some((d) => d.id === t.id));
  return next;
}

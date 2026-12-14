/**
 * Flatten an editable cookie design (document `CookieDesign`, schema 14) into the outlines the
 * stamp builder takes: detail regions with one height each, and the silhouette the backing follows.
 * Structural types only, so contours stays independent of the document package.
 *
 * - region entities keep their contours exactly (holes included);
 * - strokes become their centreline widened by `widthMm` (round or butt caps, round joins);
 * - hollow treatments become a rim `crownMm` wide inside the outline;
 * - recessed treatments are not built yet and are reported, never silently dropped;
 * - excluded entities are left out; everything else keeps its own treatment height.
 */
import { difference, normalize, offset, strokePolylines, union } from './clip';
import type { Issue, Region, Ring, Vec2 } from './types';

interface Contour { segments: { start: [number, number] }[] }
interface Treatment { id: string; mode: 'raised' | 'recessed' | 'hollow'; heightMm: number; crownMm: number }
type Entity =
  | { id: string; kind?: 'region'; excluded?: boolean; treatmentId: string; outer: Contour; holes: Contour[] }
  | { id: string; kind: 'stroke'; excluded?: boolean; treatmentId: string; path: { closed: boolean; points: { at: [number, number] }[] }; widthMm: number; cap: 'round' | 'butt' };
export interface DesignLike { treatments: Treatment[]; entities: Entity[]; outline?: Contour[] }

export interface DesignArtwork {
  detail: Region[];
  /** One height per detail region (mm). */
  detailHeights: number[];
  /** Outer shape of all included artwork, holes filled: what the backing follows. */
  silhouette: Region[];
  /** Which entity each detail region came from. */
  entityOf: string[];
  issues: Issue[];
}

const ring = (c: Contour): Ring => c.segments.map((s) => [s.start[0], s.start[1]] as Vec2);
/** Arc tolerance for widening strokes and rims (mm): far below FDM resolution. */
const ARC_TOL = 0.002;

export function designArtwork(design: DesignLike): DesignArtwork {
  const treatments = new Map(design.treatments.map((t) => [t.id, t]));
  const out: DesignArtwork = { detail: [], detailHeights: [], silhouette: [], entityOf: [], issues: [] };
  for (const e of design.entities) {
    if (e.excluded) continue;
    const t = treatments.get(e.treatmentId);
    if (!t) {
      out.issues.push({ severity: 'error', code: 'design-treatment', message: `Artwork ${e.id} has no treatment.` });
      continue;
    }
    if (t.mode === 'recessed') {
      out.issues.push({ severity: 'error', code: 'design-recessed', message: `Recessed artwork (${e.id}) cannot be built yet. Make it raised or hollow.` });
      continue;
    }
    let rs: Region[];
    if (e.kind === 'stroke') {
      const pts = e.path.points.map((q) => [q.at[0], q.at[1]] as Vec2);
      rs = strokePolylines([pts], e.widthMm, [e.path.closed], e.cap, 'round');
    } else {
      // Normalise orientation and any self-touching outline the editor produced.
      rs = normalize([{ outer: ring(e.outer), holes: e.holes.map(ring) }]);
    }
    if (t.mode === 'hollow') {
      const filled = rs.map((g) => ({ outer: g.outer, holes: [] }));
      const inner = offset(filled, -t.crownMm, ARC_TOL);
      rs = inner.length ? difference(filled, inner) : normalize(filled);
      if (!inner.length) out.issues.push({ severity: 'warning', code: 'design-hollow-closed', message: `The rim of ${e.id} fills it completely; it is built solid.` });
    }
    if (!rs.length) {
      out.issues.push({ severity: 'warning', code: 'design-empty', message: `Artwork ${e.id} has no area and was left out.` });
      continue;
    }
    for (const g of rs) {
      out.detail.push(g);
      out.detailHeights.push(t.heightMm);
      out.entityOf.push(e.id);
    }
  }
  // Fill holes, then merge again with the design's own outline: pieces standing inside another
  // piece's hole join its outline, and the cookie never shrinks below its outline.
  const filled = union(out.detail, []).map((g) => ({ outer: g.outer, holes: [] as Ring[] }));
  const outline = normalize((design.outline ?? []).map((c) => ({ outer: ring(c), holes: [] as Ring[] })));
  out.silhouette = union(filled, outline).map((g) => ({ outer: g.outer, holes: [] }));
  if (!out.detail.length) out.issues.push({ severity: 'error', code: 'design-empty', message: 'The design has no artwork to build.' });
  return out;
}

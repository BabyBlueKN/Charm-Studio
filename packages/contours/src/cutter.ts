/**
 * Silhouette cutter around a stamp (spec §10, GEOMETRY_SPECIFICATIONS §7), as one closed shell of
 * exact planar faces, in print orientation: lip on the plate, cutting edge at the top.
 *
 *   inner wall  I = stamp outline offset by the clearance, vertical for the full height (exact)
 *   edge        E = I offset by the cutting edge thickness, at the top
 *   blade       outer face tapers from E at the top to the main wall thickness at the lip height,
 *               then a fillet blends it into the lip flange
 *   lip         flat flange out to I offset by (main wall + lip extension)
 *
 * P1 joins independent normal offsets at each specified height.
 * The legacy outer taper is built by moving each edge of the outer contour parallel to itself, which
 * cannot follow an inside curve tighter than the taper's outward travel. The outer contour is
 * therefore the edge contour closed (rounded) by that travel: in tight inside corners the blade
 * top is thicker than the cutting edge. The inner cutting wall is never changed.
 */
import { cutterContourTolerance, cutterDefaults, cutterRevision, cutterTaperToleranceMm } from '@charm-studio/defaults';
import { bounds, difference, intersection, offset, regionArea, simplify, fillPockets } from './clip';
import { slopingRim } from './rim';
import { boundaryGrid, draftProfile, draftRegion } from './draft';
import type { P3, PolyFace } from './stamp';
import type { Issue, Region, Ring } from './types';

export interface CutterParams {
  standard?: import('@charm-studio/defaults').CutterStandard;
  clearanceMm: number;
  heightMm: number;
  baseWallMm: number;
  cuttingEdgeMm: number;
  lipExtensionMm: number;
  lipHeightMm: number;
  lipFlangeMm: number;
  lipFilletMm: number;
  arcTolMm?: number;
  fanTolMm?: number;
}

export interface CutterResult {
  solids: { faces: PolyFace[] }[];
  /** Inner (cutting) wall, outer edge contour at the top, and lip outline. */
  inner: Region[];
  edge: Region[];
  lip: Region[];
  sizeMm: { width: number; depth: number; height: number };
  /** Least horizontal gap between the stamp outline and the inner wall (mm), measured. */
  clearanceMeasuredMm: number;
  issues: Issue[];
}

const at = (r: Ring, z: number): P3[] => r.map(([x, y]) => [x, y, z]);
const rev = <T>(r: T[]): T[] => [...r].reverse();
const area = (rs: Region[]) => rs.reduce((a, g) => a + Math.abs(regionArea(g)), 0);
/** Least flat flange left between the feet of two blades on one lip (mm). */
const BLADE_GAP_MM = cutterDefaults.minBladeGapMm;

export function cutterValidate(p: CutterParams): Issue[] {
  const issues: Issue[] = [];
  const err = (code: string, message: string) => issues.push({ severity: 'error', code, message });
  if (p.cuttingEdgeMm <= 0) err('cutter-edge', 'The cutting edge must be thicker than 0 mm.');
  if (p.baseWallMm < p.cuttingEdgeMm) err('cutter-wall', `The main wall (${p.baseWallMm} mm) must be at least as thick as the cutting edge (${p.cuttingEdgeMm} mm).`);
  if (p.lipFlangeMm <= 0 || p.lipFlangeMm >= p.lipHeightMm) err('cutter-flange', `The lip flange (${p.lipFlangeMm} mm) must be thinner than the lip height (${p.lipHeightMm} mm).`);
  if (p.lipHeightMm >= p.heightMm) err('cutter-lip', `The lip (${p.lipHeightMm} mm) must be lower than the cutter (${p.heightMm} mm).`);
  if (p.clearanceMm < 0) err('cutter-clearance', 'The clearance cannot be negative.');
  if (p.lipExtensionMm < 0) err('cutter-lip-ext', 'The lip extension cannot be negative.');
  return issues;
}

// Relative to the flange top. Share this section with the inspector.
export function cutterProfile(p: CutterParams) {
  const rise = p.heightMm - p.lipHeightMm;
  const run = p.baseWallMm - p.cuttingEdgeMm;
  const h = p.heightMm - p.lipFlangeMm;
  if (p.standard === 'R23.3-P1' || p.standard === cutterRevision) return [
    { z: h, s: 0 }, { z: h - rise, s: run }, { z: 0, s: run + p.lipExtensionMm },
  ];
  return draftProfile(h, Math.atan2(run, rise) * 180 / Math.PI, p.lipFilletMm, p.arcTolMm ?? 0.01);
}

/** The vertical bore, in stamp coordinates. Apply the clearance before unmirroring for display. */
export function cutterBore(stamp: Region[], clearanceMm: number) {
  const outline = stamp.map((g) => ({ outer: g.outer, holes: [] }));
  // Round corners are polygons whose chords sit up to the arc tolerance inside the true arc, and
  // simplifying (which keeps the face count practical) moves the outline by up to `eps`: offset by
  // twice the sag plus eps, so the clearance is never less than asked and at most 0.007 mm more,
  // inside the ±0.01 mm tolerance.
  const { sagMm: sag, simplifyMm: eps } = cutterContourTolerance;
  const grown = simplify(offset(outline, clearanceMm + 2 * sag + eps, sag), eps);
  const inner = fillPockets(grown);
  return { outline, inner, filled: inner !== grown };
}

/** Plan outlines shared by the picture page and the solid. */
export function cutterContours(stamp: Region[], p: CutterParams) {
  const bore = cutterBore(stamp, p.clearanceMm);
  const eps = cutterContourTolerance.simplifyMm;
  const arc = p.standard === cutterRevision ? cutterTaperToleranceMm : cutterContourTolerance.arcMm;
  const edgeOffset = simplify(offset(bore.inner, p.cuttingEdgeMm, arc), eps);
  const lipOffset = simplify(offset(bore.inner, p.baseWallMm + p.lipExtensionMm, cutterContourTolerance.arcMm), eps);
  const edge = fillPockets(edgeOffset), lip = fillPockets(lipOffset);
  return { ...bore, edge, lip, edgeFilled: edge !== edgeOffset, lipFilled: lip !== lipOffset };
}

/** Cutter around `stamp` (the stamp's outline, in the stamp's print coordinates). */
export function silhouetteCutter(stamp: Region[], p: CutterParams): CutterResult {
  const issues = cutterValidate(p);
  if (issues.length) throw new Error(issues.map((i) => i.message).join(' '));
  const H = p.heightMm, zf = p.lipFlangeMm;
  const slim = p.standard === 'R23.3-P1' || p.standard === cutterRevision;
  const taperTolerance = p.standard === cutterRevision ? cutterTaperToleranceMm : undefined;
  const levels = cutterProfile(p);
  const sBase = levels[slim ? 1 : levels.length - 1]!.s;
  const lipWidth = p.baseWallMm + p.lipExtensionMm;
  if (p.cuttingEdgeMm + sBase >= lipWidth - 0.05)
    throw new Error(`The lip (${lipWidth} mm from the inner wall) is too narrow for the blade and its fillet (${(p.cuttingEdgeMm + sBase).toFixed(2)} mm). Make the lip extension larger or the fillet smaller.`);

  const holesDropped = stamp.some((g) => g.holes.length > 0);
  const { outline, inner, edge, lip, filled, edgeFilled, lipFilled } = cutterContours(stamp, p);
  const { simplifyMm: eps, arcMm } = cutterContourTolerance;
  // Closing by the outward travel: offsets up to that travel then never self-intersect.
  const R = sBase + 1e-3;
  const closed = slim ? edge : simplify(offset(offset(edge, R, arcMm), -R, arcMm), eps);
  const outer = fillPockets(closed);
  const thickened = area(difference(outer, edge));

  // Each piece of the outline gets its own blade; pieces whose lips merge share one flange and
  // become one solid (review 2026-12-11: each piece used to build the whole shared flange, so the
  // shells overlapped). Blades of one solid must stand apart on the flange.
  const pieces = inner.map((I) => ({
    I,
    O: outer.find((o) => contains(o.outer, I.outer[0]!))!,
    L: lip.find((l) => contains(l.outer, I.outer[0]!))!,
  }));
  const tooClose = () =>
    new Error(
      `Two parts of the outline are too close for separate cutting blades and too far apart for one shared blade. Move them about ${BLADE_GAP_MM} mm closer together or further apart, or join them in the design.`,
    );
  const bore = slim ? boundaryGrid(inner, p.baseWallMm) : undefined;
  const wallOffset = slim && sBase > 0 ? simplify(offset(inner, p.baseWallMm, taperTolerance ?? arcMm), eps) : [];
  const walls = fillPockets(wallOffset);
  const wallFilled = walls !== wallOffset;
  const bladeZ = slim ? p.lipHeightMm : zf;
  const solids = lip.map((L) => {
    const group = pieces.filter((x) => x.L === L);
    // Pieces close enough for their blade tops to merge share one blade (a thicker wall between them).
    const blades = [...new Set(group.map((x) => x.O))].map((O) => ({ O, openings: group.filter((x) => x.O === O).map((x) => x.I) }));
    const drafted = blades.map(({ O }) => {
      if (!slim || sBase === 0) return draftRegion({ outer: O.outer, holes: [] },
        slim ? [{ z: H - bladeZ, s: 0 }, { z: 0, s: 0 }] : levels,
        null, { fanTolMm: p.fanTolMm ?? 0.005, gapMarginMm: 0.05 });
      const base = walls.find((w) => contains(w.outer, O.outer[0]!));
      if (!base || blades.some((other) => other.O !== O && contains(base.outer, other.O.outer[0]!))) throw tooClose();
      return { base, walls: slopingRim(base.outer, [O.outer], 0, H - bladeZ, bore!, p.baseWallMm, p.cuttingEdgeMm, taperTolerance, wallFilled).map((f) => f.outer) };
    });
    const bases = drafted.map((d) => [{ outer: d.base.outer, holes: [] }]);
    for (let a = 0; a < bases.length; a++)
      for (let b = a + 1; b < bases.length; b++) if (area(intersection(offset(bases[a]!, BLADE_GAP_MM + 0.01, 0.01), bases[b]!)) > 1e-9) throw tooClose(); // + the arc tolerance: never less than the gap
    const faces: PolyFace[] = [];
    blades.forEach(({ O, openings }, k) => {
      const cw = openings.map((I) => rev(I.outer));
      // Top (cutting edge) face.
      faces.push({ outer: at(O.outer, H), holes: cw.map((r) => at(r, H)) });
      // Blade outer walls and fillet.
      for (const f of drafted[k]!.walls) faces.push({ outer: f.map(([x, y, z]) => [x, y, z + bladeZ] as P3), holes: [] });
      // Inner (cutting) walls: vertical, facing the cavity.
      for (const iCW of cw)
        for (let i = 0; i < iCW.length; i++) {
          const a = iCW[i]!, b = iCW[(i + 1) % iCW.length]!;
          faces.push({ outer: [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], H], [a[0], a[1], H]], holes: [] });
        }
    });
    // Lip top (around every blade), lip outer wall(s) and bottom (around every opening), once.
    if (slim) faces.push(...slopingRim(L.outer, drafted.map((d) => d.base.outer), zf, bladeZ, bore!, lipWidth, p.baseWallMm, undefined, lipFilled));
    else faces.push({ outer: at(L.outer, zf), holes: [...drafted.map((d) => rev(at(d.base.outer, zf))), ...L.holes.map((h) => at(h, zf))] });
    for (const ring of [L.outer, ...L.holes])
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
        faces.push({ outer: [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], zf], [a[0], a[1], zf]], holes: [] });
      }
    faces.push({ outer: rev(at(L.outer, 0)), holes: [...group.map(({ I }) => at(I.outer, 0)), ...L.holes.map((h) => rev(at(h, 0)))] });
    return { faces };
  });

  const b = bounds(lip)!;
  if (holesDropped)
    issues.push({ severity: 'info', code: 'cutter-outer-only', message: 'The cutter follows the outside of the stamp only. Openings inside the stamp outline get no inner cutter.' });
  if (filled || edgeFilled || lipFilled || wallFilled || outer !== closed)
    issues.push({ severity: 'info', code: 'cutter-pocket-filled', message: 'A pocket of the outline is closed off by the clearance, wall, or lip, so the cutter cannot reach it. It is filled with solid material.' });
  if (thickened > 1e-3)
    issues.push({
      severity: 'info',
      code: 'cutter-edge-corners',
      message: `In tight inside corners the blade top is thicker than ${p.cuttingEdgeMm} mm, because the outer taper cannot follow a curve tighter than ${R.toFixed(2)} mm. The inner cutting wall keeps its exact shape and clearance.`,
    });
  return {
    solids,
    inner,
    edge,
    lip,
    sizeMm: { width: b.max[0] - b.min[0], depth: b.max[1] - b.min[1], height: H },
    clearanceMeasuredMm: minGap(outline, inner),
    issues,
  };
}

function contains(r: Ring, p: [number, number]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!, [xj, yj] = r[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Least distance from the vertices of `a` to the edges of `b`, and vice versa. */
function minGap(a: Region[], b: Region[]): number {
  const ra = a.flatMap((g) => [g.outer, ...g.holes]), rb = b.flatMap((g) => [g.outer, ...g.holes]);
  let best = Infinity, limit = Infinity;
  const seg = (p: [number, number], s: [number, number], t: [number, number]) => {
    const dx = t[0] - s[0], dy = t[1] - s[1];
    const l2 = dx * dx + dy * dy;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / l2)) : 0;
    const x = p[0] - s[0] - u * dx, y = p[1] - s[1] - u * dy;
    // The square only rules out what is clearly farther; the distance itself is Math.hypot's.
    if (x * x + y * y > limit) return;
    const d = Math.hypot(x, y);
    if (d < best) {
      best = d;
      limit = d * d * (1 + 1e-9);
    }
  };
  for (const [x, y] of [[ra, rb], [rb, ra]] as const)
    for (const r of x) for (const p of r) for (const q of y) for (let i = 0; i < q.length; i++) seg(p, q[i]!, q[(i + 1) % q.length]!);
  return best;
}

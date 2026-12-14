import { newId } from '@charm-studio/core';
import { bounds, draftProfile, draftRegion, difference, intersection, offset, simplifyRing, validateRegions, ringArea, type Region } from '@charm-studio/contours';
import { contourDefaults, reliefTargets, stampDefaults, toleranceDefaults } from '@charm-studio/defaults';
import { type ReliefArtwork, type ReliefEntity, type ReliefContour } from '@charm-studio/document';

const ring = (c: ReliefContour) => c.segments.map(s => s.start);
const region = (e: ReliefEntity): Region => ({ outer: ring(e.outer), holes: e.holes.map(ring) });
const area = (r: Region) => ringArea(r.outer) + r.holes.reduce((n,h) => n + ringArea(h),0);

/** A proposal only. Never mutate a saved draft or move a locked feature. */
export function prepareTrace(source: ReliefArtwork, targetMm?: number, explicit = false) {
  const artwork = structuredClone(source);
  const tol = contourDefaults.simplifyMm;
  const treatment = (e: ReliefEntity) => artwork.treatments.find(t => t.id === e.treatmentId)!;
  const run = (e: ReliefEntity) => {
    const t = treatment(e);
    return t.heightMm * Math.tan(t.draftDeg * Math.PI / 180);
  };
  const active = artwork.entities.filter(e => !e.excluded);
  const editable = active.filter(e => !e.locked && e.source?.origin === 'trace' &&
    ![e.outer,...e.holes].some(c => c.segments.some(s => s.treatmentId)));
  const changes: { id: string; before: number; after: number; inset: boolean }[] = [];
  const before = new Map(editable.map(e => [e.id,region(e)]));
  for (const e of editable) {
    for (const c of [e.outer,...e.holes]) {
      const points = new Set(simplifyRing(ring(c),tol));
      c.segments = c.segments.filter(s => points.has(s.start));
    }
    if (!validateRegions([region(e)]).valid) throw new Error('Cleanup would damage a contour. Review the original trace.');
  }
  if (targetMm !== undefined) {
    artwork.sizing = {basis:'stamp',longestMm:targetMm,explicit};
    if (!Number.isFinite(targetMm) || targetMm <= 0 || targetMm > 300)
      throw new Error('Choose a finished stamp size up to 300 mm.');
    if (active.length !== editable.length || artwork.entities.some(e=>e.locked))
      throw new Error('Sizing would move locked or manually treated artwork. Review it first.');
    // Reconstruct every pass from the same master. Heights, draft and seat
    // dimensions are independent of artwork scale. Include excluded artwork
    // in the transform so restoring a feature keeps it registered.
    const original = artwork.entities.flatMap(e=>[e.outer,...e.holes].flatMap(c=>
      c.segments.map(s=>({s,x:s.start[0],y:s.start[1]}))));
    let scale = 1;
    for (let pass=0;pass<6;pass++) {
      for (const {s,x,y} of original) s.start = [x*scale,y*scale];
      const roots = active.map(e=>{
        const t = treatment(e);
        const levels = draftProfile(t.heightMm,t.draftDeg,0);
        const {base} = draftRegion({outer:ring(e.outer),holes:[]},levels,null,
          {fanTolMm:reliefTargets.fanToleranceMm,gapMarginMm:reliefTargets.rootGapMm});
        return {outer:base.outer,holes:[]};
      });
      const box = bounds(offset(roots,stampDefaults.backingEdgeClearanceMm));
      if (!box) throw new Error('No measurable backing.');
      const span = Math.max(box.max[0]-box.min[0],box.max[1]-box.min[1]);
      if (Math.abs(targetMm-span) <= toleranceDefaults.criticalLinearMm/2) break;
      scale *= targetMm/span;
      if (pass === 5) throw new Error('Could not reach this stamp size. Review the artwork.');
    }
  }
  // Keep both full-height root envelopes plus the required gap. Allow for
  // simplification on each boundary. The kernel still checks actual roots.
  const obstacles = active.filter(o => !treatment(o).transfer).map(o => {
    const t = treatment(o);
    const {base} = draftRegion(region(o), draftProfile(t.heightMm,t.draftDeg,0), null,
      {fanTolMm:reliefTargets.fanToleranceMm,gapMarginMm:reliefTargets.rootGapMm});
    return base;
  });
  for (const e of editable) {
    const original = before.get(e.id)!;
    let inset = false;
    if (treatment(e).transfer) {
      if (e.holes.length) throw new Error('Review holes in transfer regions before insetting.');
      let result = [region(e)];
      for (const other of obstacles) {
        // Reserve diagonal reach at a right-angle corner. Sharper projections
        // still require the kernel's measured root check before Apply.
        const distance = Math.SQRT2 * run(e) + reliefTargets.rootGapMm + 2*tol;
        const avoid = offset([other],distance);
        if (intersection(result,avoid).length) result = difference(result,avoid);
      }
      if (result.length !== 1 || result[0]!.holes.length) throw new Error(`Clearance would split or remove the transfer region ${e.source?.label ?? 'feature ' + (artwork.entities.indexOf(e) + 1)}. Review its outline.`);
      let outer = simplifyRing(result[0]!.outer,tol);
      const crown = treatment(e).crownMm;
      // A narrow neck left by the clearance inset can split the fill opening (the region
      // eroded by the rim). Keep the largest opening and the rim around it, trimming the
      // sliver beyond the neck; the proposal reports the area change for review.
      const openings = offset([{outer,holes:[]}],-crown);
      let trimmed = false;
      if (openings.length > 1) {
        const keep = openings.reduce((a,b) => area(b) > area(a) ? b : a);
        const rebuilt = intersection(offset([keep],crown),[{outer,holes:[]}]);
        if (rebuilt.length === 1 && !rebuilt[0]!.holes.length) { outer = simplifyRing(rebuilt[0]!.outer,tol); trimmed = true; }
      }
      const next = {outer,holes:[]};
      if (!validateRegions([next]).valid || offset([next],-crown).length !== 1)
        throw new Error(`Clearance would close or split the transfer opening of ${e.source?.label ?? 'feature ' + (artwork.entities.indexOf(e) + 1)}.`);
      inset = trimmed || area(region(e)) - area(result[0]!) > 1e-6;
      if (inset) e.outer.segments = outer.map(start => ({id:newId('s'),start}));
    }
    const after = region(e);
    if (JSON.stringify(original) !== JSON.stringify(after))
      changes.push({id:e.id,before:area(original),after:area(after),inset});
  }
  if (!changes.length) throw new Error('No eligible trace changes. Locked features and manual contours are preserved.');
  return {artwork,changes};
}

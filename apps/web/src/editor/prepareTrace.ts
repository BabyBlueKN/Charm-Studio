import { newId } from '@charm-studio/core';
import { difference, intersection, offset, simplifyRing, validateRegions, ringArea, type Region } from '@charm-studio/contours';
import { contourDefaults, reliefTargets } from '@charm-studio/defaults';
import { type ReliefArtwork, type ReliefEntity, type ReliefContour } from '@charm-studio/document';

const ring = (c: ReliefContour) => c.segments.map(s => s.start);
const region = (e: ReliefEntity): Region => ({ outer: ring(e.outer), holes: e.holes.map(ring) });
const area = (r: Region) => ringArea(r.outer) + r.holes.reduce((n,h) => n + ringArea(h),0);

/** A proposal only. Never mutate a saved draft or move a locked feature. */
export function prepareTrace(source: ReliefArtwork) {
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
  // Keep both full-height root envelopes plus the required gap. Allow for
  // simplification on each boundary. The kernel still checks actual roots.
  const obstacles = active.filter(o => !treatment(o).transfer);
  for (const e of editable) {
    const original = before.get(e.id)!;
    let inset = false;
    if (treatment(e).transfer) {
      if (e.holes.length) throw new Error('Review holes in transfer regions before insetting.');
      let result = [region(e)];
      for (const other of obstacles) {
        const distance = run(other) + run(e) + reliefTargets.rootGapMm + 2*tol;
        const avoid = offset([region(other)],distance);
        if (intersection(result,avoid).length) result = difference(result,avoid);
      }
      if (result.length !== 1 || result[0]!.holes.length) throw new Error('Clearance would split or remove a transfer region. Review its outline.');
      const outer = simplifyRing(result[0]!.outer,tol);
      const next = {outer,holes:[]};
      if (!validateRegions([next]).valid || offset([next],-treatment(e).crownMm).length !== 1)
        throw new Error('Clearance would close or split a transfer opening.');
      inset = area(region(e)) - area(result[0]!) > 1e-6;
      if (inset) e.outer.segments = outer.map(start => ({id:newId('s'),start}));
    }
    const after = region(e);
    if (JSON.stringify(original) !== JSON.stringify(after))
      changes.push({id:e.id,before:area(original),after:area(after),inset});
  }
  if (!changes.length) throw new Error('No eligible trace changes. Locked features and manual contours are preserved.');
  return {artwork,changes};
}

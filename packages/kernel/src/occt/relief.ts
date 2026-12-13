import { getOC, measureShapeVolumeProperties } from 'replicad';
import { charm, reliefTargets, stampDefaults } from '@charm-studio/defaults';
import { validateRelief, type ReliefContour, type ReliefPreview, type ReliefRequest } from '@charm-studio/document';
import { draftProfile, draftRegion, intersection, mapRegions, offset, validateRegions, type PolyFace, type P3, type Ring } from '@charm-studio/contours';
import { buildPolySolid } from './faceted';

const at = (ring: Ring, z: number): P3[] => ring.map(([x,y]) => [x,y,z]);
const ringOf = (c: ReliefContour) => c.segments.map(s => s.start);

/** Worker-only proof for disjoint, unnested artwork. The readable master is mirrored once. */
export function reliefPreview(req: ReliefRequest): ReliefPreview {
  const { projectId, revision, artwork, pressMm } = req;
  const reply: ReliefPreview = { projectId, revision, contacts: [], issues: validateRelief(artwork) };
  const fail = (message: string, entityId?: string, code: 'unsupported' | 'geometry' = 'geometry'): ReliefPreview =>
    ({ ...reply, issues: [{ code, message, ...(entityId ? { entityId } : {}) }] });
  if (reply.issues.length) return reply;
  const B = stampDefaults.debossing.backingThicknessMm;
  const treatments = new Map(artwork.treatments.map(t => [t.id,t]));
  const features = artwork.entities.map(entity => ({ entity, t: treatments.get(entity.treatmentId)! }));
  const tallest = Math.max(...features.map(({t}) => t.mode === 'recessed' ? 0 : t.heightMm));
  if (!Number.isFinite(pressMm) || pressMm < 0 || pressMm > tallest)
    return fail('Press travel must stay between first crown contact and backing contact.');
  try {
    const roots: Ring[] = [];
    const faces: PolyFace[] = [];
    const contacts: ReliefPreview['contacts'] = [];
    for (const {entity: e, t} of features) {
      if ([e.outer,...e.holes].some(c => c.segments.some(s => s.treatmentId && s.treatmentId !== t.id)))
        return fail('Mixed segment treatments require local wall resolution.', e.id, 'unsupported');
      const pocket = t.mode === 'recessed';
      if (pocket && B - t.heightMm < charm.minimumBackingMm)
        return fail('Insufficient material below the cavity.', e.id);
      if (t.heightMm * Math.tan(t.draftDeg * Math.PI / 180) > 100)
        return fail("Draft offset exceeds the preview range.", e.id);
      const [region] = mapRegions([{ outer: ringOf(e.outer), holes: e.holes.map(ringOf) }], ([x,y]) => [-x,y], true);
      if (!region || !validateRegions([region]).valid) return fail('Invalid outline or winding.', e.id);
      if (t.mode === 'hollow') {
        if (region.holes.length) return fail('A hollow rim requires one solid outline.', e.id, 'unsupported');
        const inside = offset([region], -t.crownMm);
        if (inside.length !== 1 || inside[0]!.holes.length) return fail('Rim closes or splits the cavity.', e.id);
        region.holes.push(inside[0]!.outer.reverse());
      }
      const d = draftRegion(region, draftProfile(t.heightMm, t.draftDeg, 0), null,
        { fanTolMm: reliefTargets.fanToleranceMm, gapMarginMm: reliefTargets.rootGapMm });
      if (d.clampedFraction || d.draftScale < 1 || !validateRegions([d.base]).valid)
        return fail('Draft conflicts with the approved outline.', e.id);
      const envelope = { outer: d.base.outer, holes: [] };
      if (intersection(offset([envelope], reliefTargets.rootGapMm), roots.map(outer => ({ outer, holes: [] }))).length)
        return fail('Overlapping or nested roots require review.', e.id);
      roots.push(envelope.outer);
      const Z = (z: number) => B + (pocket ? -z : z);
      for (const wall of d.walls) faces.push({ outer: wall.map(([x,y,z]) => [x,y,Z(z)] as P3), holes: [] });
      faces.push({ outer: at(d.top.outer,Z(t.heightMm)), holes: d.top.holes.map(h => at(h,Z(t.heightMm))) });
      for (const hole of d.base.holes) faces.push({ outer: at(hole,B).reverse(), holes: [] });
      contacts.push({ entityId: e.id, geometryId: 'relief/' + e.id,
        penetrationMm: pocket ? 0 : Math.max(0, pressMm - tallest + t.heightMm) });
    }
    const pads = offset(roots.map(outer => ({ outer, holes: [] })), stampDefaults.backingEdgeClearanceMm);
    if (pads.length !== 1) return fail('Disconnected backing. Review spacing or add a silhouette.');
    const rim = pads[0]!.outer;
    faces.push({ outer: at(rim,0).reverse(), holes: [] },
      { outer: at(rim,B), holes: roots.map(r => at(r,B).reverse()) });
    rim.forEach(([x,y],i) => {
      const [u,v] = rim[(i+1)%rim.length]!;
      faces.push({ outer: [[x,y,0],[u,v,0],[u,v,B],[x,y,B]], holes: [] });
    });
    const solid = buildPolySolid(faces);
    try {
      const analyzer = new (getOC().BRepCheck_Analyzer)(solid.wrapped as never, true, false, false);
      try {
        if (!analyzer.IsValid()) return fail("OCCT rejected the relief solid.");
      } finally { analyzer.delete(); }
      const properties = measureShapeVolumeProperties(solid);
      let volumeMm3: number;
      try { volumeMm3 = properties.volume; } finally { properties.delete(); }
      if (!Number.isFinite(volumeMm3) || volumeMm3 <= 0) return fail('Invalid solid volume.');
      const m = solid.mesh();
      return { ...reply, contacts, volumeMm3, mesh: {
        positions: new Float32Array(m.vertices), indices: new Uint32Array(m.triangles),
      } };
    } finally { solid.delete(); }
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Relief construction failed.');
  }
}
import { getOC, measureShapeVolumeProperties } from 'replicad';
import { twistLock, charm, reliefTargets, stampDefaults } from '@charm-studio/defaults';
import { defaultStampSettings, defaultCutterSettings, validateRelief, type ReliefContour, type ReliefPreview, type ReliefRequest } from '@charm-studio/document';
import { balancePoint, recessFits, recessPad, union, pointInRing, ringArea, type Region, difference, silhouetteCutter, draftProfile, draftRegion, intersection, mapRegions, offset, validateRegions, type PolyFace, type P3, type Ring } from '@charm-studio/contours';
import { polyMesh } from './meshFaces';
import { minimumRootGap } from './minimumRootGap';
import { wallDraft } from './wallDraft';
import { sweepRing } from './sweepRing';
import { convexCounter } from './convexCounter';
import { draftRuns } from './draftRuns';
import { buildFacetSolid, buildPolySolid } from './faceted';

const at = (ring: Ring, z: number): P3[] => ring.map(([x,y]) => [x,y,z]);
const ringOf = (c: ReliefContour) => c.segments.map(s => s.start);

// One successful review per worker. The exact document payload (including
// excluded items, treatments and all vertices) avoids revision-only hits
// for uncommitted proposals. Never retain OCCT objects or transferred buffers.
let lastReview: { key: string; value: ReliefPreview } | undefined;

/** Worker-only proof for disjoint root material, including artwork inside counters. The readable master is mirrored once. */
export function reliefPreview(req: ReliefRequest): ReliefPreview {
  const { projectId, revision, artwork, pressMm } = req;
  const reply: ReliefPreview = { projectId, revision, contacts: [], issues: validateRelief(artwork) };
  const fail = (message: string, entityId?: string, code: 'unsupported' | 'geometry' = 'geometry'): ReliefPreview =>
    ({ ...reply, issues: [{ code, message, ...(entityId ? { entityId } : {}) }] });
  if (reply.issues.length) return reply;
  const B = req.backingMm === undefined ? stampDefaults.debossing.backingThicknessMm : req.backingMm;
  if (!Number.isFinite(B) || B < charm.minimumBackingMm || B > 50) return fail('Invalid backing thickness.');
  const treatments = new Map(artwork.treatments.map(t => [t.id,t]));
  const active = artwork.entities.filter(e => !e.excluded);
  if (!active.length) return fail('No included artwork.');
  const features = active.map(entity => ({ entity, t: treatments.get(entity.treatmentId)! }));
  const tallest = Math.max(...features.map(({t}) => t.mode === 'recessed' ? 0 : t.heightMm));
  if (!Number.isFinite(pressMm) || pressMm < 0 || pressMm > tallest)
    return fail(tallest === 0 ? 'Recessed-only preview requires zero travel.' : 'Press travel must stay between first crown contact and backing contact.');
  if (req.sheetThicknessMm !== undefined && (!Number.isFinite(req.sheetThicknessMm) ||
      req.sheetThicknessMm <= 0 || pressMm >= req.sheetThicknessMm))
    return fail('Invalid sheet thickness or nominal penetration through the sheet.');
  if (tallest > 0 && pressMm === tallest) return fail('Travel reaches backing contact.');
  try {
    // Pressure changes contact depth only. Revalidate travel and the document
    // above, then reuse a proof only for identical geometry and review mode.
    const key = req.reviewLocalDraft === true && req.cutter === undefined && req.reviewMount === undefined
      ? JSON.stringify([projectId,B,artwork]) : undefined;
    if (key && lastReview?.key === key) {
      const cached = structuredClone(lastReview.value);
      cached.revision = revision;
      cached.contacts.forEach((contact,i) => {
        const {t} = features[i]!;
        contact.penetrationMm = t.mode === 'recessed' ? 0 : Math.max(0,pressMm-tallest+t.heightMm);
        if (contact.transfer) contact.transfer.signedOverlapMm = pressMm-contact.transfer.contactTravelMm;
      });
      return cached;
    }
    const roots: Region[] = [];
    const crowns: Region[] = [];
    const draftReview: NonNullable<ReliefPreview['draftReview']> = [];
    const runs: NonNullable<ReliefPreview['draftRuns']> = [];
    const pendingRuns: { own: number; input: Parameters<typeof draftRuns>[0] }[] = [];
    const floors: { ring: Ring; area: number; children: Ring[] }[] = [];
    const faces: PolyFace[] = [];
    const owners: number[] = [];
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
      const levels = draftProfile(t.heightMm, t.draftDeg, 0);
      const options = { wallAngle: wallDraft, fanTolMm: reliefTargets.fanToleranceMm, gapMarginMm: reliefTargets.rootGapMm };
      let d = draftRegion(region, levels, null, options);
      if (d.draftScale < 1 && region.holes.length) {
        const counters = region.holes.map(h => convexCounter(h,t.heightMm,levels[levels.length-1]!.s));
        const outside = counters.every(c => c !== null)
          ? draftRegion({ outer: region.outer, holes: [] }, levels, null, options) : null;
        if (outside?.draftScale === 1 && counters.every(c => c !== null)) {
          d = { ...outside, top: region, base: { outer: outside.base.outer, holes: counters.map(c => c.base) },
            walls: outside.walls.concat(counters.flatMap(c => c.walls)) };
        }
      }
      const collisions: {at:[number,number];width:number;edge:number;vertex:number}[] = [];
      const note = (event: typeof collisions[number]) => { collisions.push(event); };
      if (d.draftScale < 1) {
        const run = levels[levels.length-1]!.s;
        const outer = sweepRing(region.outer,t.heightMm,run,note);
        const holes = region.holes.map(h => sweepRing(h,t.heightMm,run,note));
        if (outer && holes.every(h => h !== null)) {
          d = { ...d, draftScale: 1, clampedFraction: 0, limitedCorners: [],
            base: { outer: outer.base, holes: holes.map(h => h.base) },
            outerWallCount: outer.walls.length, walls: outer.walls.concat(holes.flatMap(h => h.walls)) };
        }
      }
      const angles = d.walls.map(wallDraft);
      // No permissible diagonal means a design conflict, even in review.
      if (!pocket && angles.some(a => a > t.draftDeg + 1e-7))
        return fail('A corner exceeds nominal draft. Review its outline.', e.id);
      const reduced = d.clampedFraction > 0 || d.draftScale < 1;
      if ((reduced && req.reviewLocalDraft !== true) || angles.some(a => !(a > 0 && a < 90)) || !validateRegions([d.base]).valid) {
        const issue = fail('Draft conflicts with the approved outline.', e.id);
        const slit = collisions[0];
        if (slit) {
          const [x,y] = slit.at;
          issue.issues[0]!.corners = [[-x,y]];
          issue.issues[0]!.message += ` Closing gap of ${slit.width.toFixed(3)} mm near (${(-x).toFixed(2)}, ${y.toFixed(2)}) mm. Review the marked opening.`;
          return issue;
        }
        const unique = new Map<string, [number,number]>();
        for (const [x,y] of d.limitedCorners ?? []) unique.set([x,y].join(','), [-x,y]);
        if (unique.size) {
          issue.issues[0]!.corners = [...unique.values()];
          issue.issues[0]!.message += ' Check the marked corners or increase artwork size.';
        }
        return issue;
      }
      if (reduced) {
        angles.forEach((actualDeg,face) => {
          if (Math.abs(actualDeg-t.draftDeg) < 1e-7) return;
          const wall = d.walls[face]!;
          const point = wall.find(p => p[2] === t.heightMm) ?? wall[0]!;
          draftReview.push({entityId:e.id, face, actualDeg, nominalDeg:t.draftDeg, at:[-point[0],point[1]],
            reason:actualDeg > t.draftDeg ? 'Over-draft at a corner transition'
              : d.repairRounds > 1 ? 'Contour crossing or edge collapse' : 'Short edge or corner transition'});
        });
        // Grouped after every root is known, so the local gap also sees later features.
        pendingRuns.push({ own:roots.length, input:{ entityId:e.id, walls:d.walls, angles, nominalDeg:t.draftDeg, heightMm:t.heightMm,
          collisions, repaired:d.repairRounds > 1, others:[], decisionBelowDeg:reliefTargets.reviewDecisionBelowDeg } });
      }
      // Reserve the full transfer volume until interior decoration and release can be verified.
      const reserved = t.transfer ? { outer: d.base.outer, holes: [] } : d.base;
      const envelope = offset([reserved], reliefTargets.rootGapMm);
      const conflict = roots.findIndex(root => intersection(envelope, [root]).length > 0);
      if (conflict >= 0) {
        const overlaps = intersection([reserved], [roots[conflict]!]).length > 0;
        const gap = overlaps ? 0 : minimumRootGap([reserved,roots[conflict]!]);
        return fail(`Root clearance or transfer volume conflict. Features ${conflict+1} and ${roots.length+1} need ${reliefTargets.rootGapMm} mm clearance (${overlaps ? 'overlapping volumes' : 'measured gap ' + gap?.toFixed(4) + ' mm'}).`, e.id);
      }
      roots.push(reserved);
      if (req.reviewMount) crowns.push(d.top);
      const Z = (z: number) => B + (pocket ? -z : z);
      for (const wall of d.walls) faces.push({ outer: wall.map(([x,y,z]) => [x,y,Z(z)] as P3), holes: [] });
      faces.push({ outer: at(d.top.outer,Z(t.heightMm)), holes: d.top.holes.map(h => at(h,Z(t.heightMm))) });
      while (owners.length < faces.length) owners.push(contacts.length);
      for (const ring of d.base.holes) floors.push({ ring, area: Math.abs(ringArea(ring)), children: [] });
      let transfer: ReliefPreview['contacts'][number]['transfer'];
      if (t.transfer) {
        const contactTravelMm = tallest - (t.transfer.floorMm + t.transfer.fillThicknessMm);
        if (contactTravelMm < 0) return fail('Prefill contacts before the tallest crown.',e.id);
        const opening = d.top.holes[0]!.slice().reverse();
        const floor = d.base.holes[0]!.slice().reverse();
        if (difference([{outer: floor,holes: []}], [{outer: opening,holes: []}]).length)
          return fail('Cavity floor extends outside the opening.',e.id);
        // Close the negative space using the same exact inner facets in reverse winding.
        const cavity = buildFacetSolid(d.walls.slice(d.outerWallCount).map(w => w.slice().reverse()),
          { outer: opening, holes: [] }, t.heightMm, { outer: floor, holes: [] }, 0);
        try {
          const check = new (getOC().BRepCheck_Analyzer)(cavity.wrapped as never,true,false,false);
          try {
            if (!check.IsValid()) return fail('Invalid cavity geometry.', e.id);
          } finally { check.delete(); }
          const props = measureShapeVolumeProperties(cavity);
          try {
            const capacityMm3 = props.volume;
            if (!Number.isFinite(capacityMm3) || capacityMm3 <= 0) return fail('Invalid cavity capacity.',e.id);
            transfer = { opening, floor, capacityMm3, contactTravelMm, signedOverlapMm: pressMm - contactTravelMm };
          } finally { props.delete(); }
        } finally { cavity.delete(); }
      }
      contacts.push({ ...(transfer ? { transfer } : {}), entityId: e.id, geometryId: 'relief/' + e.id,
        penetrationMm: pocket ? 0 : Math.max(0, pressMm - tallest + t.heightMm) });
    }
    for (const { own, input } of pendingRuns)
      for (const run of draftRuns({ ...input, others:roots.filter((_,i) => i !== own) })) runs.push({ ...run, at:[-run.at[0],run.at[1]] });
    const gap = req.reviewLocalDraft || draftReview.length ? minimumRootGap(roots) : undefined;
    if (gap !== undefined && gap < reliefTargets.rootGapMm) return fail('Measured inter-feature gap is too small.');
    // Nest only in the immediate counter. Keep original CAD edges for exact shared vertices.
    floors.sort((a,b) => a.area - b.area);
    const exterior: Ring[] = [];
    for (const {outer} of roots) {
      const parent = floors.find(f => pointInRing(outer[0]!, f.ring));
      (parent?.children ?? exterior).push(outer);
    }
    const top = (outer: Ring, children: Ring[]): PolyFace => ({
      outer: at(outer,B), holes: children.map(child => at(child,B).reverse()),
    });
    for (const f of floors) faces.push(top(f.ring.slice().reverse(), f.children));
    const pads = offset(exterior.map(outer => ({ outer, holes: [] })), stampDefaults.backingEdgeClearanceMm);
    if (pads.length !== 1) return fail('Disconnected backing. Review spacing or add a silhouette.');
    let rim = pads[0]!.outer;
    if (req.reviewMount !== undefined) {
      if (req.reviewMount !== twistLock.revision || features.some(({t}) => t.mode === 'recessed'))
        return fail('Mount review requires raised V6.1 artwork.', undefined, 'unsupported');
      const settings = defaultStampSettings('deboss', twistLock.revision);
      if (B - twistLock.depth < settings.minRemainingMm) return fail('Insufficient web above the handle seat.');
      const seat = { circular:true, widthMm:twistLock.diameter, lengthMm:twistLock.diameter,
        depthMm:twistLock.depth, marginMm:settings.recess.marginMm };
      // The terminal faces are already in mirrored CAD coordinates.
      const backing = [{outer:rim,holes:[]}];
      const center = balancePoint(crowns,backing,{mirror:false,mode:'deboss'});
      if (!center) return fail('No pressing balance point.');
      const pose = {center, angleDeg:0 as const};
      const grew = !recessFits(backing,pose,seat);
      if (grew) {
        const grown = union(backing,recessPad(seat,center));
        if (grown.length !== 1 || !recessFits(grown,pose,seat))
          return fail('Review the backing at the pressing balance point.');
        rim = grown[0]!.outer;
      }
      reply.mountReview = {...pose,grew};
    }
    faces.push({ outer: at(rim,0).reverse(), holes: [] },
      top(rim,exterior));
    rim.forEach(([x,y],i) => {
      const [u,v] = rim[(i+1)%rim.length]!;
      faces.push({ outer: [[x,y,0],[u,v,0],[u,v,B],[x,y,B]], holes: [] });
    });
    let cutter: ReliefPreview['cutter'];
    if (req.cutter) {
      const settings = defaultCutterSettings();
      const backing = [{ outer: rim, holes: [] }];
      if (req.cutter.mode === 'locked') {
        const bore = req.cutter.bore;
        if (!Array.isArray(bore) || bore.length > 100000 ||
            !bore.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ||
            validateRegions([{outer: bore, holes: []}]).issues.length)
          return fail('Invalid locked cutter bore.');
        if (difference(offset(backing,settings.clearanceMm), [{outer: bore, holes: []}]).length)
          return fail('Backing violates locked cutter clearance.');
        cutter = { bore };
      } else if (req.cutter.mode === 'regenerate') {
        const c = silhouetteCutter(backing,settings);
        if (c.solids.length !== 1 || c.inner.length !== 1 || c.issues.length)
          return fail(c.issues[0]?.message ?? 'Review the cutter outline.');
        const body = buildPolySolid(c.solids[0]!.faces);
        try {
          const check = new (getOC().BRepCheck_Analyzer)(body.wrapped as never,true,false,false);
          try {
            if (!check.IsValid()) return fail('Invalid cutter solid.');
          } finally { check.delete(); }
          const m = polyMesh(c.solids[0]!.faces);
          cutter = { bore: c.inner[0]!.outer, mesh: {
            positions: m.positions, indices: m.indices,
          } };
        } finally { body.delete(); }
      } else return fail('Unknown cutter mode.');
    }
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
      // The display tessellator preserves the exact face list order. OCCT remains authoritative.
      const { positions, indices, faceGroups } = polyMesh(faces);
      const faceGeometry = new Uint32Array(indices.length / 3).fill(0xffffffff);
      for (let j = 0; j < faceGroups.length; j += 3) {
        const owner = owners[faceGroups[j+2]!];
        const start = faceGroups[j]! / 3;
        if (owner !== undefined) faceGeometry.fill(owner,start,start + faceGroups[j+1]! / 3);
      }
      const value = { ...reply, backing: rim, ...(draftReview.length ? { draftReview, draftRuns: runs } : {}), ...(gap === undefined ? {} : {otherRootGapMm: gap}), ...(cutter ? { cutter } : {}), contacts, volumeMm3, mesh: {
        positions, indices, faceGeometry,
      } };
      if (key) lastReview = key.length <= 8_000_000 && positions.byteLength + indices.byteLength + faceGeometry.byteLength <= 32_000_000
        ? {key,value:structuredClone(value)} : undefined;
      return value;
    } finally { solid.delete(); }
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Relief construction failed.');
  }
}
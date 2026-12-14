import { beforeAll, expect, test } from 'vitest';
import { reliefTargets } from '@charm-studio/defaults';
import type { ReliefEntity, ReliefRequest } from '@charm-studio/document';
import { setupOCCT } from './helpers';
import { reliefPreview } from '../src/occt/relief';

beforeAll(setupOCCT);
function square(id: string, x: number): ReliefEntity {
  return { id, treatmentId: id+'t', holes: [], outer: { id: id+'o',
    segments: [[x,0],[x+5,0],[x+5,5],[x,5]].map((p,i) => ({ id: id+i, start: [p[0]!,p[1]!] })) } };
}
function coupon(): ReliefRequest {
  const { crownMm, draftDeg, primaryMm, transferMm } = reliefTargets;
  return { projectId: 'coupon', revision: 3, pressMm: 3, artwork: {
    version: 1, entities: [square('a',1),square('b',8),square('c',15)],
    treatments: [
      { id: 'at', mode: 'raised', heightMm: primaryMm, crownMm, draftDeg },
      { id: 'bt', mode: 'hollow', heightMm: transferMm, crownMm, draftDeg },
      { id: 'ct', mode: 'recessed', heightMm: 1.25, crownMm, draftDeg: 3 },
    ],
  } };
}

test('mixed mirrored coupon has distinct crowns, pocket floor and nominal penetration', () => {
  const result = reliefPreview(coupon());
  expect(result.issues).toEqual([]);
  expect(result.contacts.map(c => c.penetrationMm)).toEqual([3,1,0]);
  expect(result.volumeMm3).toBeGreaterThan(500);
  const p = result.mesh!.positions;
  const xAt = (z: number) => new Set(p.filter((_,i) => i%3 === 0 && p[i+2] === z));
  expect(xAt(8)).toEqual(new Set([-6,-1]));
  expect(xAt(6)).toEqual(new Set([-13,-12.5,-8.5,-8]));
  expect(xAt(2.75)).toEqual(new Set([-20,-15]));
});
test('rejects backing breakthrough, closed cavities and invalid travel without a mesh', () => {
  for (const change of [(r: ReliefRequest) => r.pressMm = 5, (r: ReliefRequest) => r.artwork.treatments[2]!.heightMm = 3,
    (r: ReliefRequest) => r.artwork.treatments[1]!.crownMm = 3]) {
    const req = coupon();
    change(req);
    const result = reliefPreview(req);
    expect(result.issues).toHaveLength(1);
    expect(result.mesh).toBeUndefined();
  }
});
test('a regenerated bore accepts the original backing and rejects a shifted feature without moving the lock', () => {
  const req = coupon();
  const result = reliefPreview({ ...req, cutter: { mode: 'regenerate' } });
  expect(result.issues).toEqual([]);
  expect(result.cutter?.mesh?.indices.length).toBeGreaterThan(0);
  const bore = result.cutter!.bore;
  const original = structuredClone(bore);
  req.cutter = { mode: 'locked', bore };
  const locked = reliefPreview(req);
  expect(locked.issues).toEqual([]);
  expect(locked.cutter?.mesh).toBeUndefined();
  for (const segment of req.artwork.entities[2]!.outer.segments) segment.start[0] += 0.75;
  expect(reliefPreview(req).issues[0]?.message).toMatch(/locked cutter clearance/);
  expect(bore).toEqual(original);
});

test('excluded entities remain editable but never enter the solid or contact list', () => {
  const req = coupon();
  req.artwork.entities[2]!.excluded = true;
  const result = reliefPreview(req);
  expect(result.issues).toEqual([]);
  expect(result.contacts.map(c => c.entityId)).toEqual(['a','b']);
  req.artwork.entities.forEach(e => { e.excluded = true; });
  expect(reliefPreview(req).mesh).toBeUndefined();
});

test('explicit transfer uses actual drafted void and independent fill and travel', () => {
  const r = coupon();
  r.pressMm = 2.5;
  expect(reliefPreview(r).contacts[1]?.transfer).toBeUndefined();
  const t = r.artwork.treatments[1]!;
  t.transfer = { floorMm: 0, colour: 'blue', fillThicknessMm: 2 };
  const proof = reliefPreview(r);
  expect(proof.issues).toEqual([]);
  const fill = proof.contacts[1]!.transfer!;
  expect(fill.contactTravelMm).toBe(2);
  expect(fill.signedOverlapMm).toBe(0.5);
  const side = 4 - 4 * Math.tan(5 * Math.PI / 180);
  expect(fill.capacityMm3).toBeCloseTo(2 * (16 + 4 * side + side * side) / 3, 3);
  t.transfer.fillThicknessMm = 1.25;
  expect(reliefPreview(r).contacts[1]?.transfer?.signedOverlapMm).toBe(-0.25);
  t.transfer.fillThicknessMm = 4.25;
  expect(reliefPreview(r).issues[0]?.entityId).toBe('b');
  t.transfer.fillThicknessMm = 2;
  r.sheetThicknessMm = 2.5;
  expect(reliefPreview(r).issues[0]?.message).toMatch(/sheet/);
  t.mode = 'raised';
  expect(reliefPreview(r).issues[0]?.code).toBe('invalid');
});

test('source provenance cannot alter mirrored CAD, transfer measurements or cutter clearance', () => {
  const r = coupon();
  r.cutter = { mode: 'regenerate' };
  r.artwork.treatments[1]!.transfer = { floorMm: 0, colour: 'gold', fillThicknessMm: 1.8 };
  const reference = reliefPreview(r);
  expect(reference.issues).toEqual([]);
  expect(reference.cutter?.bore.length).toBeGreaterThan(2);
  for (const origin of ['trace','svg','text','shape','ai'] as const) {
    for (const entity of r.artwork.entities) entity.source = { origin };
    const proof = reliefPreview(r);
    expect(proof.issues).toEqual([]);
    expect(proof.contacts).toEqual(reference.contacts);
    expect(proof.volumeMm3).toBeCloseTo(reference.volumeMm3!, 7);
    expect(proof.cutter?.bore).toEqual(reference.cutter!.bore);
    expect(proof.contacts[1]!.transfer!.opening.every(([x]) => x < 0)).toBe(true);
  }
});

test('nested features share the immediate counter floor independent of order, with clearance and fill holds', () => {
  const r = coupon();
  r.backingMm = 5;
  const [frame, button, centre] = r.artwork.entities;
  const resize = (e: ReliefEntity, min: number, size: number) => {
    e.outer.segments.forEach((s,i) => { s.start = [min + (i === 1 || i === 2 ? size : 0), min + (i >= 2 ? size : 0)]; });
  };
  resize(frame!,0,32);
  resize(button!,5,22);
  resize(centre!,10,12);
  r.artwork.treatments[0]!.mode = 'hollow';
  const first = reliefPreview(r);
  expect(first.issues).toEqual([]);
  expect(first.volumeMm3).toBeGreaterThan(32*32*5);
  r.artwork.entities.reverse();
  expect(reliefPreview(r).volumeMm3).toBeCloseTo(first.volumeMm3!, 6);
  const t = r.artwork.treatments[1]!;
  t.transfer = { floorMm: 0, fillThicknessMm: 2, colour: 'pink' };
  expect(reliefPreview(r).issues[0]?.message).toMatch(/transfer volume/);
  centre!.excluded = true;
  expect(reliefPreview(r).contacts[0]?.transfer?.capacityMm3).toBeGreaterThan(0);
  resize(button!,0.7,22);
  expect(reliefPreview(r).issues[0]?.message).toMatch(/clearance/);
});

test('a short chamfer terminates above the counter floor at full positive draft', () => {
  const req = coupon();
  const entity = req.artwork.entities[0]!;
  req.artwork.entities = [entity];
  entity.holes = [{ id:'counter', segments:[[2,1],[2,3.9],[2.1,4],[5,4],[5,1]].map(([x,y],i) =>
    ({id:'corner'+i, start:[x!,y!]})) }];
  const result = reliefPreview(req);
  expect(result.issues).toEqual([]);
  expect(result.volumeMm3).toBeGreaterThan(0);
});

test('display triangles map to current contact IDs including exclusions and backing', () => {
  const r = coupon();
  r.artwork.entities[2]!.excluded = true;
  const result = reliefPreview(r);
  expect(result.issues).toEqual([]);
  const { faceGeometry, indices, positions } = result.mesh!;
  expect(faceGeometry.length).toBe(indices.length / 3);
  expect(new Set(faceGeometry)).toEqual(new Set([0,1,0xffffffff]));
  faceGeometry.forEach((owner,i) => {
    if (owner === 0xffffffff) return;
    const x = positions[indices[3*i]!*3]!;
    expect(result.contacts[owner]!.geometryId).toBe(x < -7 ? 'relief/b' : 'relief/a');
  });
});

test('sharp notch reductions are local, measured, and require explicit review', () => {
  const req = coupon();
  const entity = req.artwork.entities[0]!;
  req.artwork.entities = [entity];
  const points: [number,number][] = [[0,0],[20,0],[20,12],[10.02,12],[10,9],[9.98,12],[0,12]];
  entity.outer.segments = points.map((start,i)=>({id:'notch'+i,start}));
  const original = structuredClone(req.artwork);
  expect(!!reliefPreview(req).mesh).toBe(false);
  const preview = reliefPreview({...req,reviewLocalDraft:true});
  expect(preview.issues).toEqual([]);
  expect(preview.volumeMm3).toBeGreaterThan(0);
  expect(preview.draftReview?.some(r=>r.at[1]>=9 && r.actualDeg>0 && r.actualDeg<1)).toBe(true);
  for (const change of preview.draftReview ?? []) {
    expect(change.entityId).toBe(entity.id);
    expect(change.actualDeg).toBeGreaterThan(0);
    // The round fan on an unaffected corner is faceted. Its chord
    // differs slightly from nominal even on an unclamped rectangle.
    if (change.at[1] < 8) expect(change.actualDeg).toBeCloseTo(change.nominalDeg, 0);
  }
  expect(req.artwork).toEqual(original);
});

test('review groups changed facets into runs with kind, cause, local gap and a design-decision flag', () => {
  const req = coupon();
  const entity = req.artwork.entities[0]!;
  req.artwork.entities = [entity];
  const points: [number,number][] = [[0,0],[20,0],[20,12],[10.02,12],[10,9],[9.98,12],[0,12]];
  entity.outer.segments = points.map((start,i)=>({id:'notch'+i,start}));
  const preview = reliefPreview({...req,reviewLocalDraft:true});
  const rows = preview.draftReview ?? [], runs = preview.draftRuns ?? [];
  expect(runs.length).toBeGreaterThan(0);
  expect(runs.length).toBeLessThan(rows.length);
  // Every changed facet belongs to exactly one run of its own kind.
  expect(runs.reduce((n,r)=>n+r.faces,0)).toBe(rows.length);
  for (const r of runs) {
    expect(r.minDeg).toBeLessThanOrEqual(r.maxDeg);
    expect(r.kind === 'over' ? r.minDeg > 5 : r.maxDeg < 5).toBe(true);
    if (r.kind === 'over') expect(r.cause).toMatch(/over-draft/);
  }
  // The notch: one reduced run below the review threshold, flagged for a decision, with a small measured gap.
  const notch = runs.filter(r => r.kind === 'reduced' && r.at[1] >= 9);
  expect(notch.length).toBeGreaterThan(0);
  const worst = notch.reduce((a,b)=>a.minDeg<b.minDeg?a:b);
  expect(worst.minDeg).toBeLessThan(reliefTargets.reviewDecisionBelowDeg);
  expect(worst.decision).toBe(true);
  expect(worst.localGapMm).toBeDefined();
  expect(worst.localGapMm!).toBeLessThan(0.5);
  expect(runs.filter(r => r.kind === 'over').every(r => !r.decision)).toBe(true);
  // Strict mode never returns runs.
  expect(reliefPreview(req).draftRuns).toBeUndefined();
});

test('matched relief preview grows the backing at the mirrored crown and rechecks locked bores', () => {
  const r = coupon();
  r.artwork.entities = [square('a',6)];
  const plain = reliefPreview({...r,cutter:{mode:'regenerate'}});
  const request = {...r,reviewMount:'V6.1' as const};
  const matched = reliefPreview({...request,cutter:{mode:'regenerate'}});
  expect(matched.issues).toEqual([]);
  expect(matched.mountReview).toMatchObject({angleDeg:0,grew:true});
  expect(matched.mountReview?.center[0]).toBeCloseTo(-8.5,6);
  expect(matched.mountReview?.center[1]).toBeCloseTo(2.5,6);
  expect(matched.cutter?.bore).not.toEqual(plain.cutter!.bore);
  expect(reliefPreview({...request,cutter:{mode:'locked',bore:plain.cutter!.bore}}).issues[0]?.message).toMatch(/locked/);
  expect(reliefPreview({...request,backingMm:3.9}).issues[0]?.message).toMatch(/web/);
});

test('review travel refreshes contacts after transfer and invalidates on same-revision artwork edits', () => {
  const r = {...coupon(),reviewLocalDraft:true};
  r.artwork.treatments[1]!.transfer = {floorMm:0,colour:'blue',fillThicknessMm:2};
  const a = reliefPreview(r);
  structuredClone(a.mesh!,{transfer:[a.mesh!.positions.buffer as ArrayBuffer]});
  a.contacts.length = 0;
  const next = {...r,pressMm:1.5,revision:4};
  const b = reliefPreview(next);
  expect(b.mesh!.positions.length).toBeGreaterThan(0);
  expect(b.revision).toBe(4);
  expect(b.contacts.map(c=>c.penetrationMm)).toEqual([1.5,0,0]);
  expect(b.contacts[1]!.transfer!.signedOverlapMm).toBe(-0.5);
  expect(reliefPreview({...next,sheetThicknessMm:1}).issues).toHaveLength(1);
  next.artwork.entities[1]!.outer = square('b',1).outer;
  expect(reliefPreview(next).issues[0]?.message).toMatch(/conflict/);
});

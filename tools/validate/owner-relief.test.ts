/** Opt-in integration test. Capture both traces with BENCH_DUMP before running. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { bounds, difference, offset, balancePoint, mapRegions, recessFits } from '@charm-studio/contours';
import { defaultCutterSettings, defaultStampSettings, type ReliefArtwork } from '@charm-studio/document';
import { stampDefaults, toleranceDefaults, reliefTargets, twistLock } from '@charm-studio/defaults';
import { setupOCCT } from '../../packages/kernel/test/helpers';
import { reliefPreview } from '../../packages/kernel/src/occt/relief';
import { prepareTrace } from '../../apps/web/src/editor/prepareTrace';

beforeAll(setupOCCT);
for (const name of ['teddy-jumpsuit','baby-goat']) test(name, () => {
  const start = performance.now();
  const artwork: ReliefArtwork = JSON.parse(readFileSync(resolve(process.env.BENCH_DUMP ?? 'tools/validate/out','raw-'+name+'.json'),'utf8'));
  const before = structuredClone(artwork);
  const prepared = prepareTrace(artwork,stampDefaults.nominalLongestMm);
  expect(artwork).toEqual(before);
  expect(prepared.artwork.entities.map(e=>e.id)).toEqual(artwork.entities.map(e=>e.id));
  if (process.env.PROFILE_TRAVEL) {
    const r = {projectId:name,revision:1,artwork:prepared.artwork,reviewLocalDraft:true,pressMm:reliefTargets.travelMm};
    const begin = performance.now();
    const cold = reliefPreview(r);
    const built = performance.now();
    const repeat = reliefPreview({...r,pressMm:r.pressMm/2});
    console.log(name,{firstMs:built-begin,travelMs:performance.now()-built});
    expect(cold.issues).toEqual([]);
    expect(repeat.volumeMm3).toEqual(cold.volumeMm3);
    expect(repeat.contacts[0]?.penetrationMm).not.toEqual(cold.contacts[0]?.penetrationMm);
  }
  const result = reliefPreview({projectId:name, revision:1, pressMm:reliefTargets.travelMm,
    artwork:prepared.artwork, reviewMount:twistLock.revision, reviewLocalDraft:true, cutter:{mode:'regenerate'}});
  expect(result.issues).toEqual([]);
  expect(result.volumeMm3).toBeGreaterThan(0);
  expect(result.contacts.length).toBe(artwork.entities.filter(e=>!e.excluded).length);
  expect(result.otherRootGapMm).toBeGreaterThanOrEqual(reliefTargets.rootGapMm);
  const angles = (result.draftReview ?? []).map(r=>r.actualDeg);
  for (const angle of angles) expect(angle).toBeGreaterThan(0);
  for (const row of result.draftReview ?? []) expect(row.actualDeg).toBeLessThanOrEqual(row.nominalDeg + 1e-7);
  for (const {transfer} of result.contacts) if (transfer) {
    expect(transfer.capacityMm3).toBeGreaterThan(0);
    expect(difference([{outer:transfer.floor,holes:[]}],[{outer:transfer.opening,holes:[]}])).toEqual([]);
  }
  const backing = [{outer:result.backing!,holes:[]}];
  const cutter = result.cutter!;
  expect(cutter.mesh!.indices.length).toBeGreaterThan(0);
  expect(difference(offset(backing,defaultCutterSettings().clearanceMm),[{outer:cutter.bore,holes:[]}])).toEqual([]);
  const stamp = defaultStampSettings('deboss',twistLock.revision);
  const seat = {circular:true,widthMm:twistLock.diameter,lengthMm:twistLock.diameter,
    depthMm:twistLock.depth,marginMm:stamp.recess.marginMm};
  const crowns = prepared.artwork.entities.filter(e=>!e.excluded).map(e=>{
    const {outer,holes:original} = mapRegions([{outer:e.outer.segments.map(s=>s.start),
      holes:e.holes.map(h=>h.segments.map(s=>s.start))}],([x,y])=>[-x,y],true)[0]!;
    const t = prepared.artwork.treatments.find(t=>t.id===e.treatmentId)!;
    const holes = t.mode === 'hollow' ? [offset([{outer,holes:[]}],-t.crownMm)[0]!.outer.reverse()]
      : original;
    return {outer,holes};
  });
  const center = balancePoint(crowns,backing,{mirror:false,mode:'deboss'});
  const pose = center && {center,angleDeg:0};
  const span = (r:typeof backing) => {
    const b = bounds(r)!;
    return Math.max(b.max[0]-b.min[0],b.max[1]-b.min[1]);
  };
  console.log(name,{backingMm:span(backing),boreMm:span([{outer:cutter.bore,holes:[]}]),
    changes:angles.length, over:result.draftRuns?.filter(r=>r.kind==="over").length, decisions:result.draftRuns?.filter(r=>r.decision).length,
    seat:pose?.center, grew:result.mountReview?.grew, minAngle:angles.length ? Math.min(...angles) : "nominal",gapMm:result.otherRootGapMm,
    volume:result.volumeMm3,ms:performance.now()-start});
  expect(Math.abs(span(backing)-stampDefaults.nominalLongestMm)).toBeLessThanOrEqual(toleranceDefaults.criticalLinearMm);
  expect(result.mountReview?.center).toEqual(center);
  expect(pose && recessFits(backing,pose,seat)).toBe(true);
  expect(stamp.backingMm-seat.depthMm).toBeGreaterThanOrEqual(stamp.minRemainingMm);
},120000);

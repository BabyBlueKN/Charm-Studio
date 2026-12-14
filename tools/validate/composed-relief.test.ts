/** Opt-in CAD review only. Never writes printer jobs or accepts a design. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { beforeAll, expect, test, vi } from 'vitest';
import { deserializeShape, getOC, measureVolume, type Shape3D } from 'replicad';
import { bounds, type Ring, type P3 } from '@charm-studio/contours';
import { reliefTargets, stampDefaults, twistLock } from '@charm-studio/defaults';
import type { ReliefArtwork } from '@charm-studio/document';
import { setupOCCT } from '../../packages/kernel/test/helpers';
import * as faceted from '../../packages/kernel/src/occt/faceted';
import { reliefPreview } from '../../packages/kernel/src/occt/relief';
import { cutTwistLock, twistLockParts } from '../../packages/kernel/src/occt/twistLockParts';

beforeAll(setupOCCT);
const dir = process.env.BENCH_DUMP ?? 'tools/validate/out';
const flat = (ring:P3[]): Ring => ring.map(([x,y])=>[x,y]);
const span = (outer:Ring) => {
  const {min,max} = bounds([{outer,holes:[]}])!;
  return Math.max(max[0]-min[0],max[1]-min[1]);
};
function checkedVolume(shape: Shape3D) {
  const check = new (getOC().BRepCheck_Analyzer)(shape.wrapped as never,true,false,false);
  try {
    expect(check.IsValid()).toBe(true);
    const volume = measureVolume(shape);
    expect(volume).toBeGreaterThan(0);
    return volume;
  } finally { check.delete(); }
}

test('composed Bé jumpsuit, terminal faces and V6.1 matched geometry', () => {
  const raw = readFileSync(resolve(dir,'composed-jumpsuit.json'));
  const sha = createHash('sha256').update(raw).digest('hex');
  const artwork: ReliefArtwork = JSON.parse(raw.toString());
  const active = artwork.entities.filter(e=>!e.excluded);
  expect(active.some(e=>e.source?.origin==='text')).toBe(true);
  expect(active.some(e=>e.source?.origin==='shape')).toBe(true);
  const calls = vi.spyOn(faceted,'buildPolySolid');
  const result = reliefPreview({artwork,projectId:sha,revision:1,pressMm:reliefTargets.travelMm,
    reviewMount:twistLock.revision,cutter:{mode:'regenerate'}});
  const faces = calls.mock.calls.at(-1)?.[0];
  calls.mockRestore();
  expect(result.issues).toEqual([]);
  const B = stampDefaults.debossing.backingThicknessMm;
  const tops = faces!.filter(f=>f.outer.every(p=>p[2]===f.outer[0]![2] && p[2]>B));
  expect(tops).toHaveLength(active.length);
  const reflect = (r:P3[])=>flat(r).reverse().map(([x,y])=>[x===0 ? 0 : -x,y]);
  for (const [i,e] of active.entries()) {
    const face = tops[i]!;
    expect(reflect(face.outer)).toEqual(e.outer.segments.map(s=>s.start));
    const t = artwork.treatments.find(t=>t.id===e.treatmentId)!;
    if (t.mode==='hollow') expect(face.holes).toHaveLength(1);
    else expect(face.holes.map(reflect)).toEqual(e.holes.map(h=>h.segments.map(s=>s.start)));
  }
  const mount = result.mountReview!;
  const backing = result.backing!, bore = result.cutter!.bore;
  console.log({sha,contacts:tops.length,backing:span(backing),bore:span(bore),mount});
  // Orthographic projections use the exact planes passed to OCCT, never preview triangles.
  const path = (ring:Ring) => 'M'+ring.map(p=>p.map(n=>n.toFixed(4)).join(',')).join('L')+'Z';
  const view = (cx:number,sign:number,title:string) => `<text x="${cx}" y="84">${title}</text>
    <g transform="translate(${cx} 335) scale(${6*sign} -6)">
      <path fill="#e2ebef" d="${path(backing)}"/>
      <path fill="none" stroke="#677b88" stroke-width=".12" d="${path(bore)}"/>
      ${tops.map(f=>`<path fill="${f.outer[0]![2]===B+reliefTargets.primaryMm?'#173750':'#a94318'}" fill-rule="evenodd" d="${[f.outer,...f.holes].map(r=>path(flat(r))).join('')}"/>`).join('')}
    </g>`;
  writeFileSync(resolve(dir,'composed-review.svg'),`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="680" viewBox="0 0 1080 680">
    <rect width="1080" height="680" fill="white"/>
    <g font-family="Segoe UI, sans-serif" text-anchor="middle" fill="#173750" font-size="20">
    <text x="540" y="37" font-weight="bold">Bé · CAD contact review only · printing on hold</text>
    ${view(270,1,'Working face')}${view(810,-1,'Impression · one transfer')}
    <text x="540" y="590">Backing ${span(backing).toFixed(3)} mm · Bore ${span(bore).toFixed(3)} mm · ${tops.length} contact regions</text>
    <text x="540" y="624" font-size="17">Navy primary · Rust transfer rim · Fine outline cutter bore · No dough deformation model</text>
    <text x="540" y="654" font-size="14">Draft SHA-256 ${sha}</text></g></svg>`);
  const parts = twistLockParts(twistLock.revision);
  const handle = deserializeShape(parts.handle) as Shape3D;
  try { console.log({handleMm3:checkedVolume(handle)}); } finally {handle.delete();}
  const blank = faceted.buildPolySolid(faces!);
  try {
    const seated = cutTwistLock(blank,twistLock.revision,mount.center,mount.angleDeg);
    try {
      const volume = checkedVolume(seated);
      expect(volume).toBeLessThan(result.volumeMm3!);
      console.log({seatedMm3:volume,removedMm3:result.volumeMm3!-volume});
    } finally {seated.delete();}
  } finally {blank.delete();}
},240000);

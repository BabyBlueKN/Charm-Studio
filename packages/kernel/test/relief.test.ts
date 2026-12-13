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
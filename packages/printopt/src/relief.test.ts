import { expect, test } from 'vitest';
import type { ReliefArtwork, Treatment } from '@charm-studio/document';
import { reliefRegions } from './relief';

test('preserves physical cavity floors, backing and each distinct crown height', () => {
  const modes: Treatment['mode'][] = ['raised','hollow','recessed','raised'];
  const artwork: ReliefArtwork = {
    version: 1,
    treatments: modes.map((mode,i) => ({
      id: 't'+i, mode, heightMm: [4,2,1.25,2.35][i]!, draftDeg: 5, crownMm: 0.5,
    })),
    entities: modes.map((_,i) => ({ id: 'e'+i, treatmentId: 't'+i, holes: [],
      outer: { id: 'c'+i, segments: [[0,0],[3,0],[0,3]].map((p,j) =>
        ({ id: 's'+i+j, start: [p[0]!+i*5,p[1]!] })) } })),
  };
  expect(reliefRegions(artwork, 5).map(b => b.maxZ)).toEqual([3.75,4.8,5,7,7.35,9]);
  const bands = reliefRegions(artwork);
  expect(bands.map(b => b.maxZ)).toEqual([2.75,3.8,4,6,6.35,8]);
  expect(bands.map(b => b.minZ)).toEqual([0,...bands.slice(0,-1).map(b => b.maxZ)]);
  expect(bands[1]?.kind).toBe('engraved-detail');
  artwork.treatments[2]!.heightMm = 3;
  expect(() => reliefRegions(artwork)).toThrow(/backing/);
});
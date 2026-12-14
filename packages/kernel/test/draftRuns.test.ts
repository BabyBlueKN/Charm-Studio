import { expect, test } from 'vitest';
import { draftRuns, type RunInput } from '../src/occt/draftRuns';

test('first run sees adjacent features, including the interior of long segments', () => {
  const input: RunInput = { entityId:'rim', nominalDeg:5, heightMm:3, angles:[1],
    walls:[[[0,0,3],[0,0,0],[1,0,0]]], collisions:[], repaired:false, decisionBelowDeg:1,
    others:[{outer:[[-5,0.2],[5,0.2],[5,2],[-5,2]],holes:[]}] };
  expect(draftRuns(input)[0]).toMatchObject({localGapMm:0.2,decision:false});
  input.angles = [0.99];
  expect(draftRuns(input)[0]?.decision).toBe(true);
});

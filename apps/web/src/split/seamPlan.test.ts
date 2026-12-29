import { expect, it } from 'vitest';
import type { CutStep } from './recipe';
import { cutsHere, handJoints } from './seamPlan';

const flat = (part: string, n = 2): CutStep => ({ part, plane: { normal: [0, 0, 1], point: [0, 0, 0] }, at: null, made: Array.from({ length: n }, () => 1) });
const rejoin = (part: string, whole: string, gone: string[], gaps: string[][]): CutStep => ({ part, rejoin: { whole, gone, gaps, sizes: {} as never }, made: [1] });
const smooth = (part: string, even = false): CutStep => ({ part, smooth: { spots: [], ...(even && { triangles: [1] }) }, made: [1] }) as never;

it('finds the cut between two parts, with nothing beside it', () => {
  expect(handJoints([flat('0')], [['0.1', '0.2']])).toEqual([{ cut: expect.objectContaining({ n: 0, at: '0' }), two: ['0.1', '0.2'], sides: ['0.1', '0.2'], root: '0', stays: [] }]);
});
it('keeps a later cut on either side, and what else the same cut took off', () => {
  // An arm off the body, then the hand off the arm.
  const [arm] = handJoints([flat('0'), flat('0.2')], [['0.1', '0.2.1'], ['0.2.1', '0.2.2']]);
  expect(arm).toMatchObject({ root: '0', stays: [{ at: '0.2', pieces: ['0.2.2'], left: ['0.2.1'] }] });
  expect(arm!.not).toBeUndefined();
  // Both legs with one cut: the seam of one, the other leg stays.
  const legs = handJoints([flat('0', 3)], [['0.1', '0.2'], ['0.1', '0.3']]);
  expect(legs.map((l) => l.stays)).toEqual([[{ at: '0', pieces: ['0.3'], left: ['0.1', '0.2'] }], [{ at: '0', pieces: ['0.2'], left: ['0.1', '0.3'] }]]);
});
it('goes back to the whole when a cut beside it was made again since', () => {
  // A leg, an arm, then the leg again with the arm staying.
  const steps = [flat('0'), flat('0.1'), rejoin('0.1.1', '0', ['0.2'], [['0.1', '0.1.1']]), flat('0.1.1.1')];
  expect(cutsHere(steps).cuts.map((c) => c.at)).toEqual(['0.1', '0.1.1.1']);
  const [arm] = handJoints(steps, [['0.1.1.1.1', '0.1.2']]);
  expect(arm).toMatchObject({ cut: { at: '0.1' }, root: '0', stays: [{ at: '0.1.1.1', pieces: ['0.1.1.1.2'], left: ['0.1.1.1.1'] }] });
});
it('knows a part that was joined again under the name of the one on the other side', () => {
  // Low and top, a cap off the top, then the first cut again: joined, it goes by the name of the low one.
  const steps = [flat('0'), flat('0.1'), rejoin('0.2', '0', ['0.1.1'], [['0.1', '0.1.1']]), flat('0.2.1')];
  const [seam, cap] = handJoints(steps, [['0.2.1.1', '0.2.1.2'], ['0.2.1.1', '0.1.2']]);
  expect(seam).toMatchObject({ cut: { at: '0.2.1' }, root: '0', stays: [{ at: '0.1', pieces: ['0.1.2'], left: ['0.1.1'] }] });
  expect(cap).toMatchObject({ cut: { at: '0.1' }, sides: ['0.1.1', '0.1.2'], root: '0', stays: [{ at: '0.2.1', pieces: ['0.2.1.2'], left: ['0.2.1.1'] }] });
});
it('says no where a later cut goes across the seam, where work on a part would be lost, and to a locked part', () => {
  expect(handJoints([flat('0'), flat('0.1')], [['0.1.1', '0.2'], ['0.1.2', '0.2'], ['0.1.1', '0.1.2']]).map((j) => !!j.not)).toEqual([true, true, false]);
  expect(handJoints([flat('0'), smooth('0.1')], [['0.1.1', '0.2']])[0]!.not).toMatch(/would be lost/);
  // Evened by the cut itself, that is done again.
  expect(handJoints([flat('0'), smooth('0.1', true)], [['0.1.1', '0.2']])[0]!.not).toBeUndefined();
  expect(handJoints([smooth('0'), flat('0.1')], [['0.1.1', '0.1.2']])[0]!.not).toBeUndefined();
  expect(handJoints([flat('0')], [['0.1', '0.2']], (k) => k === '0.2')[0]!.not).toMatch(/locked/);
});

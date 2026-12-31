import { expect, it } from 'vitest';
import { atWork, doneSteps, doneWords, nextSteps, passedWords, type WorkStep } from './workSteps';

const run = (...said: [string | null, number][]): readonly WorkStep[] => said.reduce<readonly WorkStep[]>((s, [says, at]) => nextSteps(s, says, at), []);
it('each step gets its time when the next one starts, and the list starts anew after the work', () => {
  const s = run(['Repairing…', 0], ['Repairing…', 900], ['Fixing colors…', 4000], ['Simplifying…', 4100]);
  expect(s).toEqual([{ says: 'Repairing…', from: 0, to: 4000 }, { says: 'Fixing colors…', from: 4000, to: 4100 }, { says: 'Simplifying…', from: 4100 }]);
  // One that was over at once is not worth a line.
  expect(doneSteps(s).map((q) => q.says)).toEqual(['Repairing…']);
  expect(nextSteps(s, null, 9000)).toEqual([]);
});
it('a step that counts is one step, however many parts there are', () => {
  const s = run(['Looking at the model…', 0], ['Cutting off Hair (1 of 13)…', 2000], ['Cutting off Left shoe (2 of 13)…', 9000], ['Making the seams smooth…', 70_000]);
  expect(s).toHaveLength(3);
  expect(s[1]).toEqual({ says: 'Cutting off Left shoe (2 of 13)…', from: 2000, to: 70_000 });
  expect(passedWords(s[1]!.to! - s[1]!.from)).toBe('1 min 8 s');
});
it('tells work from what is asked, and says what is done without the count', () => {
  expect([atWork('Working on the plates…'), atWork('Choose your printer first.'), atWork(null)]).toEqual([true, false, false]);
  expect(doneWords('Making cut 2 of 3 again…')).toBe('Making cut again');
  expect(doneWords('Making the split at the new size, step 2 of 3…')).toBe('Making the split at the new size');
  expect(doneWords('Cutting off Left shoe (13 of 13)…')).toBe('Cutting off 13 parts');
  expect(doneWords('Repairing…')).toBe('Repairing');
});

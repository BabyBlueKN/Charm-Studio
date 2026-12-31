import { describe, expect, it } from 'vitest';
import { careBetter, cleanDecision, ruleAnswers, ruleEntry, tipLimit, type Decision, type RuleAnswer } from '../src';

const on = { printer: 'bambu-lab-a1', material: 'bambu-pla-basic' }, tip = (sample: number, size: number, came: RuleAnswer['came'], way = 'plain'): RuleAnswer => ({ sample, shape: 'tip', size, way, came }), of = (sample: number, shape: string, way: string, came: RuleAnswer['came']): RuleAnswer => ({ sample, shape, size: 4, way, came });
const kept = (answers: readonly RuleAnswer[], when = 1): Decision[] => answers.map((a, i) => ({ ...ruleEntry(a, on), when: when + i, app: '1.0.0' }));

describe('what the samples of the limits showed', () => {
  it('is kept as codes and numbers, for this printer and filament, the last answer to a sample', () => {
    const all = [...kept([tip(1, 0.8, 'good'), tip(2, 1.5, 'failed')]), ...kept([tip(1, 0.8, 'failed')], 10)];
    expect(all.every((d) => cleanDecision(d))).toBe(true);
    expect(ruleAnswers(all, on)).toEqual([tip(1, 0.8, 'failed'), tip(2, 1.5, 'failed')]);
    expect(ruleAnswers(all, { ...on, material: 'other' })).toEqual([]);
  });
  it('makes the limit for a tip stricter where a larger one fell, and never looser', () => {
    expect(tipLimit([], 1.6)).toBe(1.6);
    expect(tipLimit([tip(1, 0.8, 'good'), tip(2, 1.5, 'good'), tip(3, 3, 'good')], 1.6)).toBe(1.6);
    expect(tipLimit([tip(2, 1.5, 'failed'), tip(3, 3, 'good')], 1.6)).toBe(1.6);
    expect(tipLimit([tip(3, 3, 'failed')], 1.6)).toBeCloseTo(3.15);
    // One that fell with a joined foot says nothing about one without.
    expect(tipLimit([tip(4, 3, 'failed', 'foot')], 1.6)).toBe(1.6);
  });
  it('calls care better only beside the same shape without it, and when it was worse in none', () => {
    expect(careBetter([of(8, 'neck', 'care', 'good')])).toBeNull();
    expect(careBetter([of(7, 'neck', 'plain', 'rough'), of(8, 'neck', 'care', 'good')])).toBe(true);
    expect(careBetter([of(7, 'neck', 'plain', 'good'), of(8, 'neck', 'care', 'good')])).toBe(false);
    expect(careBetter([of(7, 'neck', 'plain', 'failed'), of(8, 'neck', 'care', 'good'), of(9, 'post', 'plain', 'good'), of(10, 'post', 'care', 'rough')])).toBe(false);
  });
});

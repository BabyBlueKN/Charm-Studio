import { describe, expect, it } from 'vitest';
import { estimate, learn, sameSituation, steadyMean, type Decision, type Setting } from '../src';

const width: Setting = { about: 'line-width', min: 0.5, max: 3, step: 0.1 };
const here = { kind: 'photo', sizeMm: 65 };
const kept = (values: number[], usual: number | number[] = 1, situation: Decision['situation'] = here): Decision[] =>
  values.map((v, i) => { const u = Array.isArray(usual) ? usual[i]! : usual; return { about: 'line-width', of: `p-${i}`, when: i, app: '1.0.0', situation, usual: u, proposed: u, kept: v }; });

describe('the estimate', () => {
  it('starts at the rule and moves with each decision; the rule counts as four', () => {
    expect(estimate([], 1, 0.1)).toBe(1);
    expect(estimate([1.5], 1, 0.1)).toBeCloseTo(1.1, 12);
    expect(estimate([1.5, 1.5, 1.5, 1.5], 1, 0.1)).toBeCloseTo(1.25, 12);
    expect(estimate(Array(12).fill(1.4), 1, 0.1)).toBeCloseTo(1.3, 12);
  });

  it('counts one odd value as no more than an unusual one', () => {
    // The middle is 1.4 and the others do not differ: 9 counts as 1.4 + 2 steps.
    expect(steadyMean([1.4, 1.4, 9, 1.4, 1.4], 0.1)).toBeCloseTo((4 * 1.4 + 1.6) / 5, 12);
    expect(steadyMean([1.4, 1.4, 0, 1.4, 1.4], 0.1)).toBeCloseTo((4 * 1.4 + 1.2) / 5, 12);
    // Values that differ by themselves are all counted as they are.
    expect(steadyMean([1.2, 1.4, 1.6], 0.1)).toBeCloseTo(1.4, 12);
  });

  it('does not depend on the order in which equal decisions came', () => {
    const v = [1.1, 1.7, 1.3, 1.9, 1.3];
    expect(steadyMean(v, 0.1)).toBe(steadyMean([...v].reverse(), 0.1));
  });
});

describe('what to start with', () => {
  it('is the rule until there are three decisions, and then a value in steps', () => {
    expect(learn([], width, here, 1)).toMatchObject({ value: 1, learned: false, from: 0, usually: null, test: null });
    expect(learn(kept([1.6, 1.6]), width, here, 1)).toMatchObject({ value: 1, learned: false, from: 2, usually: 1.6 });
    // (4 × 1 + 3 × 1.6) / 7 = 1.257
    expect(learn(kept([1.6, 1.6, 1.6]), width, here, 1)).toMatchObject({ value: 1.3, learned: true, from: 3 });
    // (4 × 1 + 6 × 1.4) / 10 = 1.24
    expect(learn(kept(Array(6).fill(1.4)), width, here, 1)).toMatchObject({ value: 1.2, learned: true, from: 6 });
  });

  it('guesses each decision from those before it only', () => {
    // Guesses: (4 + 1.6) / 5 = 1.12, then (4 + 3.2) / 6 = 1.2. The rule is 0.6 off each time.
    const { test } = learn(kept([1.6, 1.6, 1.6]), width, here, 1);
    expect(test!.tried).toBe(2);
    expect(test!.rule).toBeCloseTo(0.6, 12);
    expect(test!.learned).toBeCloseTo((0.48 + 0.4) / 2, 12);
  });

  it('stays at the rule for someone who keeps it, whatever the pictures were', () => {
    const usual = [0.8, 1.6, 1.1, 2, 0.9, 1.4];
    expect(learn(kept(usual, usual), width, here, 1)).toMatchObject({ value: 1, learned: false, from: 6, test: { rule: 0 } });
  });

  it('goes back to the rule once it is no longer better', () => {
    const before = kept(Array(6).fill(1.5));
    expect(learn(before, width, here, 1).learned).toBe(true);
    // It proposed 1.3 each time, and was put back.
    const after = Array.from({ length: 12 }, (_, i): Decision => ({ ...before[0]!, of: `q-${i}`, when: 100 + i, proposed: 1.3, kept: 1 }));
    expect(learn([...before, ...after], width, here, 1)).toMatchObject({ value: 1, learned: false });
  });

  it('does not confirm itself: a proposal left alone ten times, or forty, moves nothing', () => {
    const usual = (i: number) => [0.8, 1, 1.2, 0.9, 1.1][i % 5]!;
    const all = kept(Array(6).fill(1.6)), start = learn(all, width, here, 1);
    expect(start).toMatchObject({ value: 1.4, learned: true });
    for (const varied of [false, true]) {
      const more = [...all];
      for (let i = 0; i < 40; i++) {
        const u = varied ? usual(i) : 1, l = learn(more, width, here, u);
        more.push({ ...all[0]!, of: `left-${i}`, when: 100 + i, usual: u, proposed: l.value, kept: l.value });
        if (i === 9 || i === 39) expect(learn(more, width, here, 1), `${i + 1} left alone`).toMatchObject({ value: 1.4, learned: true, usually: expect.closeTo(1.6, 9) });
      }
    }
  });

  it('counts a proposal left alone a quarter, and one that was set whole', () => {
    expect(estimate([], 1, 0.1, [1.4])).toBeCloseTo((4 + 0.35) / 4.25, 12);
    expect(estimate([1.6, 1.6], 1, 0.1, [1.4, 1.4])).toBeCloseTo((4 + 3.2 + 0.7) / 6.5, 12);
    // Two that were set and three left alone say less than three decisions; four left alone make it three.
    const left = (n: number) => kept(Array(n).fill(1.4)).map((d, i) => ({ ...d, of: `l-${i}`, when: 50 + i, proposed: 1.4 }));
    expect(learn([...kept([1.8, 1.8]), ...left(3)], width, here, 1)).toMatchObject({ enough: false, learned: false });
    expect(learn([...kept([1.8, 1.8]), ...left(4)], width, here, 1)).toMatchObject({ enough: true, learned: true });
  });

  it('is hardly moved by one odd decision', () => {
    const calm = learn(kept([1.6, 1.6, 1.6, 1.6, 1.6, 1.6]), width, here, 1), odd = learn(kept([1.6, 1.6, 1.6, 3, 1.6, 1.6]), width, here, 1);
    expect([calm.value, odd.value, odd.learned]).toEqual([1.4, 1.4, true]);
  });

  it('stays inside the limits of the setting', () => {
    expect(learn(kept(Array(20).fill(9), 2), { ...width, max: 2.2 }, here, 2).value).toBe(2.2);
    expect(learn(kept(Array(20).fill(0.1), 0.8), width, here, 0.8).value).toBe(0.5);
    // No room at all: the rule.
    expect(learn(kept(Array(20).fill(9), 2), { ...width, max: 2 }, here, 2)).toMatchObject({ value: 2, learned: false });
  });

  it('uses the same situation when there are four of them, else all', () => {
    const photo = kept([1.6, 1.6, 1.6, 1.6]), drawing = kept([1.2, 1.2, 1.2], 1, { kind: 'drawing', sizeMm: 65 }).map((d, i) => ({ ...d, of: `d-${i}`, when: 50 + i }));
    const all = [...photo, ...drawing];
    expect(learn(all, width, here, 1).from).toBe(4);
    expect(learn(all, width, { kind: 'drawing', sizeMm: 65 }, 1).from).toBe(7);
    expect(sameSituation(here, { kind: 'photo', sizeMm: 80 })).toBe(true);
    expect(sameSituation(here, { kind: 'photo', sizeMm: 82 })).toBe(false);
    expect(sameSituation(here, { kind: 'photo' })).toBe(false);
  });

  it('counts the newest twenty only', () => {
    expect(learn([...kept(Array(30).fill(3)), ...kept(Array(20).fill(1.4)).map((d) => ({ ...d, of: `n${d.of}`, when: 100 + d.when }))], width, here, 1)).toMatchObject({ from: 20, usually: expect.closeTo(1.4, 9) });
  });

  it('leaves other kinds and decisions in words out, and gives the same result again', () => {
    const more = [...kept([1.6, 1.6, 1.6]), { ...kept([9])[0]!, about: 'other' }, { ...kept([1])[0]!, of: 'w', usual: 'a', proposed: 'a', kept: 'b' }];
    expect(learn(more, width, here, 1).from).toBe(3);
    expect(learn(more, width, here, 1)).toEqual(learn(more, width, here, 1));
  });
});

import { describe, expect, it } from 'vitest';
import { bestWays, cleanDecision, letGoAnswers, letGoEntries, ribsBetter, type LetGoAnswer } from '../src';

const on = { printer: 'bambu-lab-a1', material: 'bambu-pla-basic' }, a = (sample: number, way: string, easy: number, smooth: number, shape = 'ceiling', moved = false): LetGoAnswer => ({ sample, shape, way, easy, smooth, weak: 4, moved });
const kept = (l: LetGoAnswer[]) => l.flatMap((x, i) => letGoEntries(x, on).map((e) => cleanDecision({ ...e, when: 1000 + i, app: '1.0.0' })!));

describe('which support lets go', () => {
  it('keeps each answer as numbers and codes, and reads them back', () => {
    const l = [a(1, 'tree', 2, 3), a(2, 'gap', 5, 4)];
    expect(kept(l).every(Boolean)).toBe(true);
    expect(letGoAnswers(kept(l), on)).toEqual(l);
    expect(letGoAnswers(kept([...l, a(1, 'tree', 4, 4)]), on)[0]).toEqual(a(1, 'tree', 4, 4));
    expect(letGoAnswers(kept(l), { ...on, printer: 'another' })).toEqual([]);
    expect(letGoEntries(a(1, 'tree', 0, 6), on)).toEqual([]);
  });
  it('says nothing for the new way until both were tried on one shape', () => {
    expect(ribsBetter([])).toBeNull();
    expect(ribsBetter([a(2, 'gap', 5, 5)])).toBeNull();
    expect(ribsBetter([a(1, 'tree', 2, 2), a(5, 'points', 5, 5, 'arm')])).toBeNull();
  });
  it('calls it better only when it came off easier, left no rougher skin, and was good', () => {
    expect(ribsBetter([a(1, 'tree', 3, 4), a(2, 'gap', 5, 4)])).toBe(true);
    expect(ribsBetter([a(1, 'tree', 3, 5), a(2, 'gap', 5, 4)])).toBe(false);
    expect(ribsBetter([a(1, 'tree', 1, 1), a(2, 'gap', 3, 3)])).toBe(false);
    expect(ribsBetter([a(1, 'tree', 5, 5), a(2, 'gap', 5, 5)])).toBe(false);
    expect(ribsBetter([a(1, 'tree', 3, 4), a(2, 'gap', 5, 4), a(7, 'points', 5, 5, 'leaning', true)])).toBe(false);
  });
  it('leaves out what was held in another way than by our ribs', () => {
    expect(ribsBetter([a(1, 'tree', 3, 4), a(3, 'teeth', 5, 5)])).toBeNull();
    expect(ribsBetter([a(1, 'tree', 3, 4), a(2, 'points', 5, 4), a(5, 'touch', 1, 1, 'ceiling', true)])).toBe(true);
  });
  it('names the best sample of each shape, never one that moved, and nothing while only one was rated', () => {
    expect(bestWays([a(1, 'tree', 3, 4)])).toEqual([]);
    expect(bestWays([a(1, 'tree', 3, 4), a(3, 'teeth', 5, 5), a(4, 'wave', 5, 5, 'ceiling', true), a(6, 'bridge', 4, 4, 'flat')]).map((b) => b.sample)).toEqual([3]);
    expect(bestWays([a(1, 'tree', 3, 4), a(2, 'points', 4, 3)]).map((b) => b.sample)).toEqual([1, 2]);
  });
});

import { describe, expect, it } from 'vitest';
import { bestWays, cleanDecision, letGoAnswers, letGoEntries, ribsBetter, type LetGoAnswer } from '../src';

const on = { printer: 'bambu-lab-a1', material: 'bambu-pla-basic' }, a = (sample: number, way: string, easy: number, smooth: number, shape = 'ceiling', moved = false): LetGoAnswer => ({ sample, shape, way, easy, smooth, weak: 4, moved });
/** The test piece these answers were given for: each number with its own shape and way. */
const piece = (l: readonly LetGoAnswer[]) => { const out: { shape: string; way: string }[] = []; for (const x of l) out[x.sample - 1] = { shape: x.shape, way: x.way }; return Array.from(out, (x) => x ?? { shape: 'none', way: 'none' }); };
/** The seven samples of the first test piece, and the nine of the one after it: the same numbers, other samples. */
const BEFORE = [['ceiling', 'tree'], ['ceiling', 'gap'], ['ceiling', 'points'], ['arm', 'tree'], ['arm', 'points'], ['shell', 'gap'], ['leaning', 'points']].map(([shape, way]) => ({ shape: shape!, way: way! }));
const NOW = [['strands', 'tree'], ['strands', 'points'], ['strands', 'teeth'], ['strands', 'wave'], ['strands', 'touch'], ['flat', 'bridge'], ['flat', 'free'], ['flat', 'usual'], ['flat', 'lid']].map(([shape, way]) => ({ shape: shape!, way: way! }));
const kept = (l: LetGoAnswer[]) => l.flatMap((x, i) => letGoEntries(x, on).map((e) => cleanDecision({ ...e, when: 1000 + i, app: '1.0.0' })!));

describe('which support lets go', () => {
  it('keeps each answer as numbers and codes, and reads them back', () => {
    const l = [a(1, 'tree', 2, 3), a(2, 'gap', 5, 4)];
    expect(kept(l).every(Boolean)).toBe(true);
    expect(letGoAnswers(kept(l), on, piece(l))).toEqual(l);
    expect(letGoAnswers(kept([...l, a(1, 'tree', 4, 4)]), on, piece(l))[0]).toEqual(a(1, 'tree', 4, 4));
    expect(letGoAnswers(kept(l), { ...on, printer: 'another' }, piece(l))).toEqual([]);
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
  it('takes a rating only for the sample it was given for: those of the piece of before fill in nothing of the new one', () => {
    // Someone rated all seven samples of the first piece, the leaning one came loose. Kept the way it was written then: the code holds the number only.
    const old = BEFORE.flatMap(({ shape, way }, i) => letGoEntries({ sample: i + 1, shape, way, easy: way === 'tree' ? 2 : 5, smooth: way === 'tree' ? 3 : 4, weak: 4, moved: i === 6 }, on)
      .map((e) => cleanDecision({ ...e, of: `bambu-lab-a1-bambu-pla-b-sample-${i + 1}`, when: 100 + i, app: '1.0.0' })!));
    expect(old).toHaveLength(28);
    expect(letGoAnswers(old, on, BEFORE)).toHaveLength(7);
    // The new piece has other samples under the same numbers: no row is filled in, nothing is called best, and the sample that moved then says nothing now.
    expect(letGoAnswers(old, on, NOW)).toEqual([]);
    expect(bestWays(letGoAnswers(old, on, NOW))).toEqual([]);
    expect(ribsBetter(letGoAnswers(old, on, NOW))).toBeNull();
    // The new sample 3 is rated once: exactly that, with nothing of the old sample 3 in it.
    const three: LetGoAnswer = { sample: 3, ...NOW[2]!, easy: 3, smooth: 2, weak: 1, moved: false }, more = [...old, ...kept([three]).map((d) => ({ ...d, when: 500 }))];
    expect(letGoAnswers(more, on, NOW)).toEqual([three]);
    // The old ones stay kept, unused: the new answer has a code of its own, so it takes the place of none of them, and they still read as the piece of before.
    const codes = new Set(old.map((d) => d.of));
    expect(kept([three]).some((d) => codes.has(d.of))).toBe(false);
    expect(letGoAnswers(more, on, BEFORE)).toHaveLength(7);
    // An answer that names a number the piece does not have, or the way of another sample, is passed over.
    expect(letGoAnswers(kept([{ ...three, sample: 12 }, { ...three, sample: 4 }]), on, NOW)).toEqual([]);
  });
  it('keeps a code that says number, shape and way, and stays a code with long names and high numbers', () => {
    const long = { printer: 'bambu-lab-a1-mini-with-a-long-name', material: 'bambu-pla-basic' }, e = letGoEntries({ sample: 124, shape: 'strands', way: 'bridge', easy: 3, smooth: 3, weak: 3, moved: false }, long);
    expect(e[0]!.of).toBe('bambu-lab-a1-mini-with-a-s124-str-bridge');
    expect(e.every((x) => cleanDecision({ ...x, when: 1, app: '1.0.0' }))).toBe(true);
    expect(letGoEntries(a(1, 'tree', 3, 3), on)[0]!.of).not.toBe(letGoEntries(a(1, 'tree', 3, 3, 'strands'), on)[0]!.of);
    expect(letGoEntries(a(3, 'points', 3, 3), on)[0]!.of).not.toBe(letGoEntries(a(3, 'teeth', 3, 3), on)[0]!.of);
  });
  it('names the smoothest first of those that are equal, as where nothing had to come off', () => {
    // Nothing stands below 7, so "easy" is a full 5 there; the lid of 9 was a little hard to take off and left the part smooth.
    const l = [a(6, 'bridge', 3, 3, 'flat'), a(7, 'free', 5, 3, 'flat'), a(9, 'lid', 3, 5, 'flat'), a(8, 'usual', 5, 2, 'flat')];
    expect(bestWays(l).map((b) => b.sample)).toEqual([9, 7]);
    expect(bestWays([...l].reverse()).map((b) => b.sample)).toEqual([9, 7]);
  });
  it('names the best sample of each shape, never one that moved, and nothing while only one was rated', () => {
    expect(bestWays([a(1, 'tree', 3, 4)])).toEqual([]);
    expect(bestWays([a(1, 'tree', 3, 4), a(3, 'teeth', 5, 5), a(4, 'wave', 5, 5, 'ceiling', true), a(6, 'bridge', 4, 4, 'flat')]).map((b) => b.sample)).toEqual([3]);
    expect(bestWays([a(1, 'tree', 3, 4), a(2, 'points', 4, 3)]).map((b) => b.sample)).toEqual([1, 2]);
  });
});

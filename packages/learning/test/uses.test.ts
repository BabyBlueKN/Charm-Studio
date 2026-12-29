import { describe, expect, it } from 'vitest';
import { codeOf, COLOUR, HELD, habitOf, habits, holdLimit, learnColour, learnFactor, PARTS, readEvidence, type Decision, type Value } from '../src';

let n = 0;
const fact = (about: string, situation: Record<string, Value>, usual: Value, kept: Value, over: Partial<Decision> = {}): Decision => ({ about, of: `e-${++n}`, when: n, app: '1.0.0', situation, usual, proposed: usual, kept, from: 'slice', ...over });

describe('the evidence file', () => {
  const line = (over: object = {}) => JSON.stringify({ about: 'held-on-plate', situation: { case: 'fig-a', printer: 'n2s', brim: true }, usual: 'held', turnedOut: 'came-loose', from: 'print', source: 'plates/one.json', ...over });
  it('reads one fact from each line, and the same line twice is one entry', () => {
    const r = readEvidence(`${line()}\n\n${line()}\r\n${line({ situation: { case: 'fig-b' } })}\n`, 7, '1.0.0');
    expect(r.refused).toEqual([]);
    expect(r.facts.map((d) => [d.usual, d.kept, d.from, d.situation.brim, d.when])).toEqual([['held', 'came-loose', 'print', 'yes', 7], ['held', 'came-loose', 'print', undefined, 7]]);
    // Where it was read is not kept: it can hold names.
    expect(JSON.stringify(r.facts)).not.toContain('one.json');
    expect(readEvidence(line(), 99, '1.0.0').facts[0]!.of).toBe(r.facts[0]!.of);
  });
  it('leaves out guesses, what is not known, names and what has no source, and says which line', () => {
    const rows = ['{{', line({ from: 'guess' }), line({ from: 'used in the app' }), line({ source: '' }), line({ turnedOut: 'not known' }), line({ usual: null }), line({ situation: { model: 'My Figure' } }), line({ turnedOut: 5 })];
    expect(readEvidence(rows.join('\n'), 1, '1.0.0')).toEqual({ facts: [], refused: ['not-a-line', 'not-measured', 'not-measured', 'no-source', 'not-known', 'not-known', 'not-a-code', 'not-a-code'].map((why, i) => ({ line: i + 1, why })) });
  });
  it('leaves an unknown of the situation out, and keeps the fact', () => {
    expect(readEvidence(line({ situation: { case: 'a', material: 'not known' } }), 1, '1.0.0').facts[0]!.situation).toEqual({ case: 'a' });
  });
  it('gives different texts different codes', () => {
    expect(new Set(Array.from({ length: 5000 }, (_, i) => codeOf(`text ${i}`))).size).toBe(5000);
  });
});

describe('minutes and grams', () => {
  const at = { printer: 'n2s', colours: 'one' }, sliced = (figure: string, ratios: number[], over: Partial<Decision> = {}, where: Record<string, Value> = at) => ratios.map((r, i) => fact('print-minutes', { ...where, case: figure }, 40 + 10 * i, (40 + 10 * i) * r, over));
  it('learns that estimates are too low, from three figures on and only for that printer and number of colours', () => {
    const two = [...sliced('a', [1.3, 1.3]), ...sliced('b', [1.3])], three = [...two, ...sliced('c', [1.3, 1.3, 1.3])];
    expect(learnFactor(two, 'print-minutes', at)).toMatchObject({ factor: 1, learned: false, cases: 2 });
    const l = learnFactor(three, 'print-minutes', at);
    expect(l).toMatchObject({ learned: true, cases: 3, from: 6 });
    expect(l.factor).toBeGreaterThan(1.1);
    expect(l.factor).toBeLessThan(1.3);
    expect(l.test!.learned).toBeLessThan(l.test!.rule);
    expect(learnFactor(three, 'print-minutes', { ...at, colours: 'two' }).cases).toBe(0);
    expect(learnFactor([...three].reverse(), 'print-minutes', at)).toEqual(l);
  });
  it('stays with the estimate when figures disagree', () => {
    const l = learnFactor([...sliced('a', [1.4]), ...sliced('b', [0.7]), ...sliced('c', [1.35]), ...sliced('d', [0.75])], 'print-minutes', at);
    expect(l).toMatchObject({ factor: 1, learned: false });
    expect(l.test).not.toBeNull();
  });
  it('a figure with many plates counts no more than one with few, and a real print replaces its slice', () => {
    const base = [...sliced('b', [1]), ...sliced('c', [1]), ...sliced('d', [1])];
    expect(learnFactor([...base, ...sliced('a', Array(50).fill(1.5) as number[])], 'print-minutes', at).learned).toBe(false);
    const all = [...sliced('a', [1.2]), ...sliced('b', [1.2]), ...sliced('c', [1.2])], low = learnFactor(all, 'print-minutes', at).factor;
    expect(learnFactor([...all, ...sliced('a', [1.5], { from: 'print' })], 'print-minutes', at).factor).toBeGreaterThan(low);
  });
});

describe('will it hold on the plate', () => {
  const at = { printer: 'a1', material: 'pla', brim: 'no' }, print = (s: Record<string, Value>, came: string, over: Partial<Decision> = {}) => fact(HELD, { ...at, ...s }, 'held', came, { from: 'print', ...over });
  let n = 0;
  const one = (lever: number, came: string, over: Record<string, Value> = {}) => print({ case: `p-${++n}`, lever, ...over }, came, { when: ++n });
  it('tall thin arms without a brim came off, and with a brim they held: only the warning without a brim gets stricter', () => {
    // 2.5 and 2.9 are the usual limits, without and with a brim. The usual rule had said nothing of these.
    const all = [one(2.2, 'came-loose'), one(2.4, 'came-loose'), one(2.4, 'held', { brim: 'yes' }), one(2.8, 'held', { brim: 'yes' })];
    expect(holdLimit(all, at, 2.5)).toEqual({ limit: 2.4, learned: true, looser: null, loose: 2, held: 0, odd: 0 });
    expect(holdLimit(all, { ...at, brim: 'yes' }, 2.9)).toMatchObject({ limit: 2.9, learned: false, loose: 0, held: 2 });
    // At 3.0, as on the real plate, the usual warning was right already.
    expect(holdLimit([one(3, 'came-loose'), one(3, 'came-loose')], at, 2.5)).toMatchObject({ limit: 2.5, learned: false, loose: 2 });
  });
  it('needs several prints: one that came loose changes nothing, and one print counts once', () => {
    expect(holdLimit([], at, 2.5)).toEqual({ limit: 2.5, learned: false, looser: null, loose: 0, held: 0, odd: 0 });
    const first = one(2, 'came-loose');
    expect(holdLimit([first], at, 2.5)).toMatchObject({ limit: 2.5, learned: false, loose: 1 });
    expect(holdLimit([first, { ...first, when: first.when + 1, of: 'again' }], at, 2.5)).toMatchObject({ limit: 2.5, loose: 1 });
    // A single very low one does not draw it down with it.
    expect(holdLimit([one(1.2, 'came-loose'), first, one(2.3, 'came-loose')], at, 2.5).limit).toBe(2);
  });
  it('never gets looser by itself: enough prints that held only make the usual limit an offer, and never a looser one', () => {
    const bad = [one(2, 'came-loose'), one(2, 'came-loose')], good = (k: number, lever: number) => Array.from({ length: k }, () => one(lever, 'held'));
    expect(holdLimit([...bad, ...good(2, 2.2)], at, 2.5)).toMatchObject({ limit: 2, looser: null });
    expect(holdLimit([...bad, ...good(40, 2.2)], at, 2.5)).toMatchObject({ limit: 2, looser: 2.5 });
    // Those that stand wider say nothing about it, and those over the usual limit do not move that.
    expect(holdLimit([...bad, ...good(40, 1.5)], at, 2.5).looser).toBeNull();
    expect(holdLimit(good(40, 4), at, 2.5)).toMatchObject({ limit: 2.5, learned: false, looser: null, held: 40 });
    // After the yes only what came loose since then counts.
    const yes = n;
    expect(holdLimit([...bad, ...good(3, 2.2)], at, 2.5, yes + 100)).toMatchObject({ limit: 2.5, learned: false });
    expect(holdLimit([...bad, one(2.1, 'came-loose'), one(2.2, 'came-loose')], at, 2.5, yes)).toMatchObject({ limit: 2.2, loose: 2 });
  });
  it('is not moved by what was kept in the old measure, nor by a part that stood wide', () => {
    expect(holdLimit([print({ case: 'x', grip: 14 }, 'came-loose'), print({ case: 'y', gripLeast: 1, gripMost: 5 }, 'came-loose')], at, 2.5)).toMatchObject({ limit: 2.5, learned: false, loose: 2 });
    expect(holdLimit([one(0.5, 'came-loose'), one(0.6, 'came-loose')], at, 2.5)).toMatchObject({ limit: 2.5, odd: 2 });
  });
  it('is for the same printer, filament and brim, and only by prints', () => {
    const bad = [one(2, 'came-loose'), one(2, 'came-loose')];
    for (const other of [{ printer: 'x2d' }, { material: 'petg' }, { brim: 'yes' }]) expect(holdLimit(bad, { ...at, ...other }, 2.5).learned).toBe(false);
    expect(holdLimit(bad.map((b) => ({ ...b, from: 'slice' as const })), at, 2.5).learned).toBe(false);
  });
});

describe('which parts belong together', () => {
  const pair = (figure: string, usual: string, kept: string, over: Partial<Decision> = {}) => fact(PARTS, { a: 'body', b: 'sleeve', case: figure }, usual, kept, { from: 'hand-made', ...over });
  it('is used when it guesses figures it has not seen better than the plan', () => {
    const all = ['a', 'b', 'c', 'd'].map((f) => pair(f, 'apart', 'one-piece'));
    expect(habitOf(all, 'sleeve', 'body')).toEqual({ a: 'body', b: 'sleeve', choice: 'one-piece', learned: true, figures: 4, agree: 4, test: { learned: 4, rule: 0 } });
    expect(habitOf(all.slice(0, 2), 'body', 'sleeve').learned).toBe(false);
    expect(habits(all)).toHaveLength(1);
  });
  it('is not used where the plan is right already, or people choose now this, now that', () => {
    expect(habitOf(['a', 'b', 'c'].map((f) => pair(f, 'one-piece', 'one-piece')), 'body', 'sleeve').learned).toBe(false);
    expect(habitOf([pair('a', 'apart', 'one-piece'), pair('b', 'one-piece', 'apart'), pair('c', 'apart', 'one-piece'), pair('d', 'one-piece', 'apart')], 'body', 'sleeve')).toMatchObject({ choice: null, learned: false });
  });
  it('counts a figure once, by its newest choice', () => {
    expect(habitOf([pair('a', 'apart', 'one-piece'), pair('a', 'apart', 'one-piece'), pair('a', 'apart', 'apart')], 'body', 'sleeve')).toMatchObject({ figures: 1, choice: 'apart', learned: false });
  });
});

describe('which filament for which colour', () => {
  const chose = (model: string, [r, g, b]: number[], usual: string, kept: string) => fact(COLOUR, { r: r!, g: g!, b: b!, case: model }, usual, kept, { from: undefined });
  it('offers what was taken for the nearest colour of other models, from three models on', () => {
    const all = [chose('a', [250, 205, 180], 'beige-1', 'skin-2'), chose('b', [252, 208, 185], 'beige-1', 'skin-2'), chose('c', [248, 203, 182], 'beige-1', 'skin-2')];
    expect(learnColour(all, [251, 206, 183])).toEqual({ filament: 'skin-2', models: 3, test: { learned: 3, rule: 0, tried: 3 } });
    expect(learnColour(all, [20, 90, 200]).filament).toBeNull();
    expect(learnColour(all.slice(0, 2), [251, 206, 183]).filament).toBeNull();
  });
  it('leaves the rule alone where it was taken as it came', () => {
    expect(learnColour(['a', 'b', 'c'].map((m) => chose(m, [250, 205, 180], 'beige-1', 'beige-1')), [250, 205, 180]).filament).toBeNull();
  });
});

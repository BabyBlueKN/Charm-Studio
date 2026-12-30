/** The fuller answer after a print (W-72 b, c, g): parts, support, connectors, and what it really took. Made-up prints only. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrintFacts } from './learnedUse';

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
const { decisionsKept, forget, setLearning } = await import('./learning');
const { answerPrint, askAbout, cameOffBefore, canSayTook, estimateFactor, FACTS_VERSION, gapFromPrints, hardSupportBefore, movedInPrint, notePrintFacts, noteTook, partsFor, stopAsking, takeBack, usePrintAsk } = await import('./learnedUse');
const { entryWords, usedLines } = await import('./learnedLines');
const { byPrints, countIn, offWords, printsSay, useByPrints } = await import('../print/byPrints');
const { printEstimateDefaults } = await import('@charm-studio/defaults');

const FACTS = 'charm-studio:print-facts';
beforeEach(() => { setLearning(true); forget(); kept.clear(); stopAsking(); useByPrints.setState({ printers: [] }); });
const ask = () => usePrintAsk.getState().ask!;
const V = printEstimateDefaults.version;
const figure: PrintFacts = {
  printer: 'Test One', nozzle: 0.4, layerMm: 0.2, lever: 2.2, heightMm: 40, brim: false, support: true, estimate: { estimate: V, seconds: 6000, grams: 50, colours: 'two' },
  parts: [
    { name: 'Secret Left', lever: 2.2, heightMm: 40, brim: false, foot: false, material: 'PLA One', support: 'studio', way: 'simple', joints: [{ kind: 'peg', gapMm: 0.15, sizeMm: 5, lying: false }] },
    { name: 'Secret Right', lever: 1, heightMm: 12, brim: true, foot: false, material: 'PLA One', support: 'studio', way: 'simple', joints: [{ kind: 'peg', gapMm: 0.15, sizeMm: 5, lying: false }, { kind: 'pin', gapMm: 0.1, lying: true }] },
    { name: 'Secret Base', lever: 0.5, heightMm: 8, brim: false, foot: false, material: 'PLA Two', support: 'none', way: 'simple' },
  ],
};
const start = (id = 'fig', at = 1, facts = figure, whole = true): string => { notePrintFacts(id, facts); return askAbout({ id, name: 'Secret Figure', materials: ['PLA One', 'PLA Two'], at, whole })!; };
const words = () => decisionsKept().map((d) => `${d.about} ${d.kept}`).sort();

describe('what is known of a saved file', () => {
  it('the list from before is read, gets a version with the next file, and one from a newer app is left alone', () => {
    kept.set(FACTS, JSON.stringify([['old', { printer: 'Test One', lever: 1.4, brim: true }], 'broken']));
    askAbout({ id: 'old', name: '', materials: [], at: 1 });
    expect(ask().situation).toEqual({ printer: 'test-one', brim: 'yes', lever: 1.4 });
    notePrintFacts('new', { printer: 'Test Two' });
    const v = JSON.parse(kept.get(FACTS)!) as { version: number; prints: [string, PrintFacts][] };
    expect([v.version, v.prints.map(([s]) => s)]).toEqual([FACTS_VERSION, ['old', 'new']]);
    const later = JSON.stringify({ version: FACTS_VERSION + 1, prints: { other: 1 } });
    kept.set(FACTS, later);
    notePrintFacts('more', { printer: 'Test Two' });
    expect(kept.get(FACTS)).toBe(later);
  });
  it('a side of a design is not asked for the time of the whole design', () => {
    notePrintFacts('design', figure);
    askAbout({ id: 'design', name: '', materials: [], at: 1 });
    expect(canSayTook(ask())).toBe(true);
    askAbout({ id: 'design stamp', name: '', materials: [], at: 1 });
    expect([canSayTook(ask()), ask().facts.printer]).toEqual([false, 'Test One']);
  });
});

describe('an answer about parts', () => {
  it('only parts that it can be about are offered', () => {
    start();
    expect([partsFor(ask(), 'came-loose'), partsFor(ask(), 'support-hard'), partsFor(ask(), 'too-tight'), partsFor(ask(), 'well')]).toEqual([[0, 1, 2], [0, 1], [0, 1], []]);
  });
  it('replaces the answer for the whole print, keeps no name, and Undo takes back all of it', () => {
    const of = start();
    answerPrint('came-loose');
    expect(decisionsKept()).toHaveLength(1);
    answerPrint('came-loose', [1]);
    expect(decisionsKept().map((d) => d.situation)).toMatchObject([{ material: 'pla-one', brim: 'yes', lever: 1, heightMm: 12, nozzle: 0.4 }]);
    answerPrint('came-loose', [1, 2]);
    expect(decisionsKept().map((d) => [d.situation.lever, d.situation.case]).sort()).toEqual([[0.5, of], [1, of]]);
    answerPrint('support-hard', [0]);
    expect(words()).toEqual(['held-on-plate held', 'support-removal hard']);
    expect(JSON.stringify(decisionsKept())).not.toContain('ecret');
    expect(decisionsKept().every((d) => Object.keys(d.situation).length <= 8)).toBe(true);
    takeBack(of);
    expect(decisionsKept()).toEqual([]);
  });
  it('came out well speaks for support and connectors too; with two kinds of connector nobody knows which one was tight until the part is said', () => {
    start();
    answerPrint('well');
    expect(words()).toEqual(['connector-fit fits', 'connector-fit fits', 'held-on-plate held', 'print-surface smooth', 'stood-still firm', 'support-removal easy']);
    answerPrint('too-tight');
    expect(decisionsKept().find((d) => d.about === 'connector-fit')!.situation.gapMm).toBeUndefined();
    answerPrint('too-tight', [0]);
    expect(decisionsKept().find((d) => d.about === 'connector-fit')!.situation).toMatchObject({ connector: 'peg', gapMm: 0.15, lying: 'no', sizeMm: 5, material: 'pla-one' });
  });
  it('two prints that were too tight offer another gap, and Print says what was hard and what came off', () => {
    const peg = { printer: 'test-one', material: 'pla-one', nozzle: 0.4, connector: 'peg', lying: false };
    for (const at of [1, 2]) { start('fig', at); answerPrint('too-tight', [0]); if (at === 1) expect(gapFromPrints(peg, 0.15, [0, 0.6]).gapMm).toBeNull(); }
    expect(gapFromPrints(peg, 0.15, [0, 0.6])).toMatchObject({ gapMm: 0.2, says: 2 });
    start('other', 3);
    answerPrint('support-hard', [0]);
    start('third', 4);
    answerPrint('came-loose', [0]);
    const here = { printer: 'test-one', material: 'pla-one' };
    expect(hardSupportBefore({ ...here, support: 'studio' })).toEqual({ hard: 1, of: 1, better: null });
    expect(cameOffBefore({ ...here, lever: 2.6, holder: 'nothing' })).toMatchObject({ prints: 1 });
    expect(usedLines(decisionsKept()).map((l) => l.title)).toEqual(expect.arrayContaining(['How parts fit', 'Support after a print']));
    expect(decisionsKept().map((d) => entryWords(d, String))).toContain('Support: hard to remove');
    setLearning(false);
    expect([gapFromPrints(peg, 0.15, [0, 0.6]).gapMm, hardSupportBefore({ ...here, support: 'studio' }), cameOffBefore({ ...here, lever: 2.6, holder: 'nothing' })]).toEqual([null, null, null]);
  });
});

/** The first two real answers, given by the owner for an X2D with tree support of the slicer. The shapes and names are made up. */
describe('a part that moved higher up', () => {
  const tall = (name: string, lever: number, heightMm: number) => ({ name, lever, heightMm, brim: true, foot: false, material: 'PLA One', support: 'studio' as const, way: 'laid' });
  const print = (id: string, at: number, parts: ReturnType<typeof tall>[]) => { notePrintFacts(id, { printer: 'Bambu Lab X2D', nozzle: 0.4, layerMm: 0.2, support: true, parts }); askAbout({ id, name: 'Secret Figure', materials: ['PLA One'], at }); };
  const here = { printer: 'bambu-lab-x2d', material: 'pla-one', support: 'studio' };
  it('takes "shifted near the top" of a long part on a thin tip, and "came loose from its support" of one on two tips', () => {
    print('long', 1, [tall('Secret Tail', 14, 80), tall('Secret Block', 0.6, 20)]);
    answerPrint('shifted', [0]);
    print('bent', 2, [tall('Secret Curl', 7, 45), { ...tall('Secret Plate', 0.3, 5), support: 'none' as never }]);
    expect(partsFor(ask(), 'off-support')).toEqual([0]);
    answerPrint('off-support', [0]);
    expect(words()).toEqual(['stood-still off-support', 'stood-still shifted']);
    expect(decisionsKept().map((d) => d.situation).find((x) => x.lever === 14)).toEqual({ case: expect.any(String), printer: 'bambu-lab-x2d', nozzle: 0.4, material: 'pla-one', lever: 14, heightMm: 80, support: 'studio', way: 'laid' });
    expect(JSON.stringify(decisionsKept())).not.toContain('ecret');
    // The same shape again is known, whatever brim it has; laid flat it is not.
    expect(movedInPrint({ ...here, lever: 14, heightMm: 80 })).toEqual({ prints: 2, how: 'shifted' });
    expect(movedInPrint({ ...here, lever: 7, heightMm: 45 })).toEqual({ prints: 1, how: 'off-support' });
    expect(movedInPrint({ ...here, lever: 0.8, heightMm: 18 })).toBeNull();
    expect(cameOffBefore({ ...here, lever: 14, holder: 'nothing' })).toBeNull();
    expect(decisionsKept().map((d) => entryWords(d, String)).sort()).toEqual(['While printing: came loose from its support', 'While printing: shifted near the top']);
    expect(usedLines(decisionsKept())).toMatchObject([{ title: 'Standing still while it prints', text: 'Came loose from its support 1, shifted near the top 1, stood still 0. Print says so for a part like it.' }]);
  });
  it('takes both of one print, and that the rest came out well; another answer and Undo take all of it', () => {
    print('plate', 1, [tall('Secret Tail', 100, 100), tall('Secret Curl', 23, 23), tall('Secret Cap', 66, 66), tall('Secret Bun', 36, 36), { ...tall('Secret Tile', 0.2, 4), support: 'none' as never }]);
    const first = { a: 'shifted' as const, which: [0] };
    answerPrint('off-support', [1], { before: [first], rest: true });
    const all = decisionsKept(), of = ask().of;
    expect(all.map((d) => `${String(d.kept)} ${String(d.situation.lever)}`).sort()).toEqual(['firm 36', 'firm 66', 'off-support 23', 'shifted 100']);
    expect([new Set(all.map((d) => d.of)).size, new Set(all.map((d) => d.situation.case)).size]).toEqual([4, 1]);
    const at = (lever: number) => movedInPrint({ ...here, lever, heightMm: lever })?.how;
    expect([100, 23, 66, 36].map(at)).toEqual(['shifted', 'off-support', undefined, undefined]);
    // The rest was not all well after all.
    answerPrint('off-support', [1], { before: [first] });
    expect(decisionsKept().map((d) => d.kept).sort()).toEqual(['off-support', 'shifted']);
    takeBack(of);
    expect(decisionsKept()).toEqual([]);
  });
  it('keeps the measures of these parts beside how they came out, and nothing is worked out from them', () => {
    const measured = (lever: number, airPlaces: number) => ({ ...tall('Secret Part', lever, lever), airPlaces, airMm2: 1.234, legSlim: 1.8, legMm: 4, beside: 0.95, passes: 300 });
    print('plate', 1, [measured(100, 3), measured(23, 6), measured(66, 9), tall('Secret Cap', 30, 30)]);
    answerPrint('off-support', [1], { before: [{ a: 'shifted', which: [0] }], rest: true });
    const all = decisionsKept(), its = all.filter((d) => d.about === 'part-measures');
    expect(its.map((d) => `${String(d.kept)} ${String(d.situation.airPlaces)}`).sort()).toEqual(['firm 9', 'off-support 6', 'shifted 3']);
    expect(its.find((d) => d.kept === 'firm')!.situation).toEqual({ case: expect.any(String), lever: 66, heightMm: 66, airPlaces: 9, airMm2: 1.23, legSlim: 1.8, beside: 0.95, passes: 300 });
    expect(usedLines(all).find((l) => l.about === 'part-measures')).toMatchObject({ from: 3, text: 'Kept of 3 parts, to see later what makes one fall over. Nothing is changed by it yet.' });
    // Another answer takes the place of all of it.
    answerPrint('support-hard', [1]);
    expect(decisionsKept().some((d) => d.about === 'part-measures')).toBe(false);
    answerPrint('well');
    expect(decisionsKept().filter((d) => d.about === 'part-measures').map((d) => [d.kept, d.situation.lever]).sort()).toEqual([['firm', 100], ['firm', 23], ['firm', 66]]);
    takeBack(ask().of);
    expect(decisionsKept()).toEqual([]);
  });
  it('with something that moved nothing is said of how all of it held on the plate', () => {
    print('mixed', 1, [tall('Secret Tail', 14, 80), tall('Secret Curl', 7, 45)]);
    answerPrint('support-hard', [1], { before: [{ a: 'shifted', which: [0] }] });
    expect(words().sort()).toEqual(['stood-still shifted', 'support-removal hard']);
    answerPrint('support-hard', [1], { before: [{ a: { rough: 'on-top' }, which: [0] }] });
    expect(words().filter((w) => w.startsWith('held-on-plate'))).toHaveLength(1);
  });
});

describe('what it really took', () => {
  it('is asked only of a whole print that was worked out, and slips are not kept', () => {
    start('fig', 1, figure, false);
    expect(canSayTook(ask())).toBe(false);
    start();
    expect([noteTook({}), noteTook({ minutes: 1000 }), noteTook({ minutes: 110, grams: 0 })]).toEqual(['odd', 'odd', 'odd']);
    expect(decisionsKept()).toEqual([]);
    expect(noteTook({ minutes: 110 })).toBe('kept');
    expect(decisionsKept()).toMatchObject([{ about: 'print-minutes', usual: 100, kept: 110, situation: { printer: 'test-one', colours: 'two', estimate: V } }]);
  });
  it('typed again it takes the place of the first, stays beside the answer, and Undo takes back both', () => {
    const of = start();
    answerPrint('came-loose');
    noteTook({ minutes: 110, grams: 55 });
    noteTook({ minutes: 120, grams: 55 });
    answerPrint('well');
    expect(decisionsKept().filter((d) => d.about.startsWith('print-m')).map((d) => d.kept)).toEqual([120]);
    expect(words()).toContain('held-on-plate held');
    takeBack(of);
    expect(decisionsKept()).toEqual([]);
  });
  const took = (id: string, minutes: number, at = 1) => { start(id, at); noteTook({ minutes }); };
  it('three models that took longer correct the time of that printer after a yes, step by step; the weight stays', () => {
    const cost = { seconds: 6000, grams: 50, binGrams: 5, changes: 3, plates: 1, about: true, uses: [], colours: 'two' as const };
    took('a', 125);
    took('b', 125);
    // The same model once more is no new one.
    took('b', 125, 2);
    expect(offWords(printsSay('Test One', 'two'))).toBeNull();
    took('c', 125);
    const say = printsSay('Test One', 'two'), first = say.minutes.factor;
    expect([say.minutes.cases, say.grams.learned, first > 1.05 && first < 1.25]).toEqual([3, false, true]);
    expect(offWords(say)).toMatch(/^\d+ % longer$/);
    const now = byPrints(cost, () => say);
    expect(now).toMatchObject({ seconds: 6000 * first, grams: 50 });
    for (const id of ['d', 'e', 'f']) took(id, 125);
    expect(printsSay('Test One', 'two').minutes.factor).toBeGreaterThan(first);
    expect([printsSay('Test Two', 'two').minutes.factor, printsSay('Test One', 'one').minutes.factor]).toEqual([1, 1]);
    // Each plate says the same as all of them together.
    const plates = byPrints({ ...cost, plates: 2, each: [{ seconds: 4000, grams: 30 }, { seconds: 2000, grams: 20 }] }, () => ({ ...say, grams: { ...say.grams, factor: 1.1 } }));
    if ('problem' in plates) throw new Error(plates.problem);
    expect(plates.each!.reduce((n, p) => n + p.seconds, 0)).toBeCloseTo(plates.seconds);
    expect(plates.each!.reduce((n, p) => n + p.grams, 0)).toBeCloseTo(plates.grams);
    expect(plates.each![0]).toEqual({ seconds: 4000 * first, grams: 33 });
    // What the slicer worked out stays as it is.
    expect(byPrints({ ...cost, about: false }, () => say)).toMatchObject({ seconds: 6000 });
    countIn('Test One', true);
    expect([useByPrints.getState().printers, kept.get('charm-studio:estimate-by-prints')]).toEqual([['test-one'], '{"version":1,"printers":["test-one"]}']);
    countIn('Test One', false);
    expect(useByPrints.getState().printers).toEqual([]);
  });
  it('prints that contradict each other, and those of an older estimate, correct nothing', () => {
    for (const [id, m] of [['a', 130], ['b', 75], ['c', 128], ['d', 78]] as const) took(id, m);
    expect(estimateFactor('minutes', { printer: 'test-one', colours: 'two', estimate: V }).learned).toBe(false);
    forget();
    for (const id of ['a', 'b', 'c']) { start(id, 1, { ...figure, estimate: { ...figure.estimate!, estimate: V - 1 } }); noteTook({ minutes: 125 }); }
    expect(estimateFactor('minutes', { printer: 'test-one', colours: 'two', estimate: V }).learned).toBe(false);
  });
});

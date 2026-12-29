/** What other parts of the app ask of learning and tell it (W-72): made-up models and prints only. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { joinShared, LearningRecord, noShared, type Decision, type Shared } from '@charm-studio/learning';

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
const { decisionsKept, forget, learnedAnswer, LINE_SMOOTH, photoKey, setLearning, startValue, takeLearned } = await import('./learning');
const { answerPrint, askAbout, backToUsual, bringIn, cutHabits, estimateFactor, filamentFor, holdLimitFor, noteColour, noteCut, notePrintFacts, partCode, stopAsking, takeBack, usePrintAsk, wordCode } = await import('./learnedUse');
const { entryWords, fromWords, usedLines } = await import('./learnedLines');

beforeEach(() => { setLearning(true); forget(); kept.clear(); stopAsking(); localStorage.removeItem('charm-studio:hold-usual'); });
const print = (id: string, lever: number, answer: Parameters<typeof answerPrint>[0], now: number) => { notePrintFacts(id, { printer: 'Test One', lever, heightMm: 20, brim: false }); askAbout({ id, name: 'Secret Name', materials: ['PLA Basic', 'PLA Basic'], at: now }); return answerPrint(answer); };
const HERE = { printer: 'test-one', material: 'pla-basic', brim: 'no' } as const;

describe('how a print came out', () => {
  it('two prints that came loose without a warning make it stricter on that printer, one does not', () => {
    print('a', 2.3, 'came-loose', 1);
    expect(holdLimitFor(HERE, 2.5)).toMatchObject({ limit: 2.5, learned: false, loose: 1 });
    expect(usedLines(decisionsKept())[0]!.text).toBe('1 print came loose, 0 held. Not enough to change the warning.');
    print('b', 2.1, 'came-loose', 2);
    expect(holdLimitFor(HERE, 2.5)).toMatchObject({ limit: 2.3, learned: true, loose: 2 });
    expect(holdLimitFor({ ...HERE, printer: 'test-two' }, 2.5).limit).toBe(2.5);
    expect(usedLines(decisionsKept())[0]!.text).toBe('2 prints came loose, 0 held. The warning comes earlier now: TEST ONE without a brim.');
    setLearning(false);
    expect(holdLimitFor(HERE, 2.5).learned).toBe(false);
  });
  it('goes back to the usual warning only after a yes, and that can be taken back', () => {
    print('a', 2, 'came-loose', 1);
    print('b', 2, 'came-loose', 2);
    for (let i = 0; i < 4; i++) print(`g${i}`, 2.2, 'well', 10 + i);
    expect(holdLimitFor(HERE, 2.5)).toMatchObject({ limit: 2, looser: 2.5 });
    const undo = backToUsual(HERE, Date.now() + 1000);
    expect(holdLimitFor(HERE, 2.5)).toMatchObject({ limit: 2.5, learned: false });
    undo();
    expect(holdLimitFor(HERE, 2.5).limit).toBe(2);
  });
  it('the filament of the contact layers alone is not the material of the parts', () => {
    notePrintFacts('c', { printer: 'Test One', lever: 2, brim: false, contact: 'Bambu PETG HF' });
    const material = (id: string, materials: string[]) => { askAbout({ id, name: '', materials, at: 1 }); return usePrintAsk.getState().ask!.situation.material; };
    expect(material('c', ['Bambu PLA Basic', 'Bambu PETG HF'])).toBe('bambu-pla-basic');
    // Two materials of parts, and no contact known: it is left out as before.
    expect(material('other', ['Bambu PLA Basic', 'Bambu PETG HF'])).toBeUndefined();
  });
  it('every filament of Bambu Lab has a code of its own, also PLA Tough and PLA Tough+', () => {
    const file = JSON.parse(readFileSync(new URL('../../../../packages/catalog/data/bambu.json', import.meta.url), 'utf8')) as { filaments: { name: string }[] }, names = new Set(file.filaments.map((f) => f.name));
    expect(names).toContain('Bambu PLA Tough+');
    expect(new Set([...names].map(wordCode)).size).toBe(names.size);
  });
  it('without what the Print tab knows the answer is kept and moves nothing', () => {
    askAbout({ id: 'x', name: 'Secret Name', materials: [], at: 1 });
    expect(answerPrint({ rough: 'over-support' })).toMatch(/^print-surface\|p-/);
    expect(decisionsKept().map((d) => [d.about, d.kept, d.from])).toEqual(expect.arrayContaining([['held-on-plate', 'held', 'print'], ['print-surface', 'over-support', 'print']]));
    expect(holdLimitFor(HERE, 2.5).learned).toBe(false);
    expect([...kept.values()].join()).not.toContain('Secret');
  });
  it('one print has one answer: another one, also from the other device, takes its place as a whole, and Undo takes it away', () => {
    print('a', 12, 'well', 1);
    print('b', 12, 'well', 1);
    print('a', 12, 'came-loose', 1);
    expect(decisionsKept().map((d) => `${d.about} ${d.kept}`).sort()).toEqual(['held-on-plate came-loose', 'held-on-plate held', 'print-surface smooth']);
    // The same design saved and printed again is another print.
    print('a', 12, 'well', 2);
    expect(decisionsKept()).toHaveLength(5);
    takeBack(askAbout({ id: 'a', name: '', materials: [], at: 2 }));
    // The one the last answer took the place of is about another print, so it stays.
    expect([decisionsKept().length, usePrintAsk.getState().ask]).toEqual([3, null]);
    takeBack(null);
    expect(decisionsKept()).toHaveLength(3);
  });
  /** The phone, joined with this computer through `folder`. */
  const phone = () => {
    let text: string | null = null, folder: Shared = noShared;
    const r = new LearningRecord({ read: () => text, write: (t) => { text = t; } });
    const via = (take: (s: Shared) => boolean, answer: (s: Shared) => Shared | null) => { take(folder); const a = answer(folder); if (a) folder = joinShared(folder, a)!; };
    return { r, meet: () => { for (let i = 0; i < 2; i++) { via((s) => r.take(s), (s) => r.answer(s)); via(takeLearned, learnedAnswer); } } };
  };
  const said = (of: string, kept: string, when: number): Decision => ({ about: 'print-surface', of, when, app: '1.0.0', situation: { case: of }, usual: 'smooth', proposed: 'smooth', kept, from: 'print' });
  it('Undo takes back only what was answered here: the answer of the phone that won stays', () => {
    const p = phone();
    print('a', 12, 'came-loose', 1);
    const { of } = decisionsKept()[0]!;
    p.meet();
    p.r.keep(said(of, 'on-top', Date.now() + 5000));
    p.meet();
    expect(decisionsKept().map((d) => d.kept)).toEqual(['on-top']);
    takeBack(of);
    p.meet();
    expect([decisionsKept().map((d) => d.kept), p.r.decisions().map((d) => d.kept)]).toEqual([['on-top'], ['on-top']]);
  });
  it('Undo brings back what stood there before, on both, whether or not the phone heard of it', () => {
    for (const heard of [false, true]) {
      forget();
      const p = phone(), of = askAbout({ id: 'a', name: '', materials: [], at: 1 })!;
      p.r.keep(said(of, 'on-top', 1000));
      p.meet();
      expect(answerPrint('came-loose')).not.toBeNull();
      if (heard) p.meet();
      takeBack(of);
      expect(decisionsKept().map((d) => d.kept)).toEqual(['on-top']);
      p.meet();
      expect([decisionsKept().map((d) => d.kept), p.r.decisions().map((d) => d.kept)]).toEqual([['on-top'], ['on-top']]);
    }
  });
  it('Undo finds its own answer also when the record was shared after it was given', () => {
    const p = phone(), of = askAbout({ id: 'a', name: '', materials: [], at: 1 })!;
    answerPrint('well');
    p.meet();
    expect(p.r.decisions()).toHaveLength(2);
    takeBack(of);
    p.meet();
    expect([decisionsKept(), p.r.decisions()]).toEqual([[], []]);
  });
  it('a photo is for one answer: not for a newer one of the phone', () => {
    const p = phone(), of = askAbout({ id: 'a', name: '', materials: [], at: 1 })!, key = answerPrint('well');
    p.meet();
    expect(decisionsKept().map(photoKey)).toContain(key);
    p.r.keep(said(of, 'on-top', Date.now() + 5000));
    p.meet();
    expect(decisionsKept().map(photoKey)).toEqual([null]);
  });
  it('one figure for two printers waits twice, and each has its own answer', () => {
    notePrintFacts('fig a1', { printer: 'Test One' });
    notePrintFacts('fig x2', { printer: 'Test Two' });
    const [one, two] = ['fig a1', 'fig x2'].map((id) => { const of = askAbout({ id, name: 'Same figure', materials: [], at: 7 })!; answerPrint(id === 'fig a1' ? 'came-loose' : 'well'); return of; });
    expect(one).not.toBe(two);
    const now = () => decisionsKept().map((d) => `${d.situation.printer} ${d.kept}`).sort();
    expect(now()).toEqual(['test-one came-loose', 'test-two held', 'test-two smooth']);
    // The question about the second one is still open when the first is taken back.
    askAbout({ id: 'fig x2', name: 'Same figure', materials: [], at: 7 });
    takeBack(one!);
    expect([now(), usePrintAsk.getState().ask?.of]).toEqual([['test-two held', 'test-two smooth'], two]);
  });
  it('a side of a design finds the facts of the design; nothing is asked while learning is off', () => {
    notePrintFacts('d1', { lever: 3 });
    askAbout({ id: 'd1 stamps', name: '', materials: [], at: 1 });
    expect(usePrintAsk.getState().ask?.situation.lever).toBe(3);
    stopAsking();
    setLearning(false);
    askAbout({ id: 'd1', name: '', materials: [], at: 1 });
    expect(usePrintAsk.getState().ask).toBeNull();
  });
});

describe('cuts and colours', () => {
  it('takes a part from its name only when it is one part it knows', () => {
    expect(['Left arm colour', 'Face', 'Hair band colour', 'Hair', 'Face and arms colour', 'Rosalind', 'Pink, left 4 colour'].map(partCode)).toEqual(['left-arm', 'head', 'hair-band', 'hair', null, null, null]);
  });
  it('three figures that agree against the plan make a habit; names stay out', () => {
    for (const figure of ['One', 'Two']) noteCut({ figure, a: 'Arms', b: 'Face', was: 'one-piece', now: 'apart' });
    expect(cutHabits()).toEqual([]);
    noteCut({ figure: 'Three', a: 'Face', b: 'Arms', was: 'one-piece', now: 'apart' }, { figure: 'Three', a: 'Rosalind', b: 'Arms', was: 'one-piece', now: 'apart' });
    expect(cutHabits()).toMatchObject([{ a: 'arms', b: 'head', choice: 'apart', figures: 3 }]);
    setLearning(false);
    expect(cutHabits()).toEqual([]);
  });
  it('offers the filament taken for that colour on other models', () => {
    const rule = { productId: 'T1', colour: 'White' }, beige = { productId: 'T2', colour: 'Beige' }, all = [rule, beige];
    for (const m of ['1', '2', '3']) noteColour(m, [240, 200, 170], rule, beige);
    expect(filamentFor([238, 201, 172], all)).toBe(beige);
    expect(filamentFor([10, 20, 200], all)).toBeNull();
    expect(filamentFor([240, 200, 170], [rule])).toBeNull();
  });
});

describe('results from outside', () => {
  const line = (n: number, usual: number, turnedOut: number, more = {}) => JSON.stringify({ about: 'print-grams', situation: { case: `m-${n}`, printer: 'x2d', colours: 'more', estimate: 1 }, usual, turnedOut, from: 'slice', source: 'made up', ...more });
  it('never reach the start values of a picture', () => {
    const start = () => startValue(LINE_SMOOTH, { stroke: 'thin' }, 0);
    expect(bringIn([1, 2, 3, 4].map((n) => JSON.stringify({ about: LINE_SMOOTH.about, situation: { case: `p-${n}`, stroke: 'thin' }, usual: 0, turnedOut: 100, from: 'print', source: 'made up' })).join('\n'))).toMatchObject({ facts: [], kept: false });
    expect([start().value, decisionsKept()]).toEqual([0, []]);
  });
  it('are used for the same way of estimating only, once they are nearer, and read twice they count once', () => {
    const text = [line(1, 10, 13), line(2, 20, 27), line(3, 5, 6.4), line(4, 5, 9, { from: 'guess' })].join('\n');
    expect(bringIn(text)).toMatchObject({ kept: true, refused: [{ line: 4, why: 'not-measured' }] });
    bringIn(text);
    expect(decisionsKept()).toHaveLength(3);
    const at = { printer: 'x2d', colours: 'more', estimate: 1 } as const;
    expect(estimateFactor('grams', at).factor).toBeGreaterThan(1.1);
    expect(estimateFactor('grams', { ...at, estimate: 2 }).factor).toBe(1);
    expect(usedLines(decisionsKept())[0]!.text).toMatch(/^X2D: \d+ % more with three or more colours than the app works out\. From 3 models\.$/);
    const d = decisionsKept().find((e) => e.usual === 10)!;
    expect([entryWords(d, String), fromWords(d)]).toEqual(['Filament: 13 g, worked out 10 g', 'A sliced file']);
    forget(d.about, d.of);
    expect(decisionsKept()).toHaveLength(2);
  });
});

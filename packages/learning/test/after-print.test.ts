/** W-72 b and g: gaps and hints from what was said of real prints. All prints are made up. */
import { describe, expect, it } from 'vitest';
import { cameOff, FIT, hardSupport, HELD, holdLimit, learnGap, movedBefore, STOOD, SUPPORT, type Decision, type Value } from '../src';

let n = 0;
const said = (about: string, kept: Value, situation: Record<string, Value>, over: Partial<Decision> = {}): Decision => { const of = `p-${++n}x`; return { about, of, when: n, app: '1.0.0', situation: { case: of, printer: 'one', material: 'pla', ...situation }, usual: 'fits', proposed: 'fits', kept, from: 'print', ...over }; };

describe('a gap from prints', () => {
  const HERE = { printer: 'one', material: 'pla', nozzle: 0.4, connector: 'peg', lying: false }, RANGE = [0, 0.6] as const;
  const fit = (kept: string, gapMm: number, more: Record<string, Value> = {}): Decision => said(FIT, kept, { nozzle: 0.4, connector: 'peg', lying: 'no', gapMm, ...more });
  const learn = (list: Decision[], now = 0.15, here = HERE) => learnGap(list, here, now, RANGE);
  it('one print is too few, two that agree give one small step, and says how many', () => {
    expect(learn([])).toEqual({ gapMm: null, why: null, says: 0, against: 0, prints: 0 });
    expect(learn([fit('too-tight', 0.15)]).gapMm).toBeNull();
    expect(learn([fit('too-tight', 0.15), fit('too-tight', 0.15)])).toEqual({ gapMm: 0.2, why: 'too-tight', says: 2, against: 0, prints: 2 });
    expect(learn([fit('too-loose', 0.15), fit('too-loose', 0.15)])).toMatchObject({ gapMm: 0.1, why: 'too-loose' });
  });
  it('prints that contradict each other give nothing', () => {
    expect(learn([fit('too-tight', 0.15), fit('too-tight', 0.15), fit('too-loose', 0.15), fit('too-loose', 0.15)]).gapMm).toBeNull();
    expect(learn([fit('too-tight', 0.15), fit('too-tight', 0.15), fit('fits', 0.15), fit('fits', 0.15)])).toMatchObject({ gapMm: null, says: 2, against: 2 });
    // Four against one is a clear majority.
    expect(learn([...Array.from({ length: 4 }, () => fit('too-tight', 0.15)), fit('fits', 0.15)])).toMatchObject({ gapMm: 0.2, against: 1 });
  });
  it('one that fitted with the new gap speaks for it, one that was tight there too asks for more', () => {
    const tight = [fit('too-tight', 0.15), fit('too-tight', 0.15)];
    expect(learn([...tight, fit('fits', 0.2)])).toMatchObject({ gapMm: 0.2, against: 0 });
    expect(learn([...tight, fit('too-tight', 0.2)]).gapMm).toBe(0.25);
  });
  it('another printer, nozzle, filament, connector or way of lying says nothing about this one', () => {
    for (const other of [{ printer: 'two' }, { nozzle: 0.2 }, { material: 'petg' }, { connector: 'pin' }, { lying: 'yes' }] as Record<string, Value>[]) expect(learn([fit('too-tight', 0.15, other), fit('too-tight', 0.15, other)])).toMatchObject({ gapMm: null, prints: 0 });
  });
  it('several answers about one print are one say, and the gap stays within its range', () => {
    const of = { case: 'p-same' };
    expect(learn([fit('too-tight', 0.15, of), fit('too-tight', 0.15, of), fit('too-tight', 0.15, of)])).toMatchObject({ gapMm: null, prints: 1 });
    expect(learn([fit('too-loose', 0), fit('too-loose', 0)], 0).gapMm).toBeNull();
    expect(learn([fit('too-tight', 0.6), fit('too-tight', 0.6)], 0.6).gapMm).toBeNull();
    // Far off, it still goes no further than 0.15 at once.
    expect(learn([fit('too-tight', 0.5), fit('too-tight', 0.5)]).gapMm).toBe(0.3);
  });
  it('an answer without its gap, and one that was not a real print, are left out', () => {
    const { gapMm: _, ...rest } = fit('too-tight', 0.15).situation;
    expect(learn([said(FIT, 'too-tight', rest), said(FIT, 'too-tight', rest)]).prints).toBe(0);
    expect(learn([fit('too-tight', 0.15), { ...fit('too-tight', 0.15), from: 'slice' }]).prints).toBe(1);
  });
});

describe('a part like one that came off', () => {
  const off = (lever: number, more: Record<string, Value> = {}) => said(HELD, 'came-loose', { lever, brim: 'no', ...more }), held = (lever: number, more: Record<string, Value> = {}) => said(HELD, 'held', { lever, brim: 'no', ...more });
  const part = { printer: 'one', material: 'pla', lever: 2.2, holder: 'nothing' } as const;
  it('gets a hint after one print, with what held since', () => {
    expect(cameOff([], part)).toBeNull();
    expect(cameOff([off(2.2)], part)).toEqual({ prints: 1, helped: null });
    expect(cameOff([off(2.2), held(2.3, { brim: 'yes' })], part)).toEqual({ prints: 1, helped: 'brim' });
    expect(cameOff([off(2.2), off(2.2, { brim: 'yes' }), held(2.3, { brim: 'yes', foot: 'yes' })], part)).toMatchObject({ helped: 'foot' });
  });
  it('none for a wider part, on another printer, in another filament or with more to hold it', () => {
    const list = [off(2.4)];
    for (const other of [{ lever: 1.5 }, { printer: 'two' }, { material: 'petg' }, { holder: 'brim' as const }]) expect(cameOff(list, { ...part, lever: 2.4, ...other })).toBeNull();
  });
  it('none where as many like it held, and one that fell although it stood wide does not count', () => {
    expect(cameOff([off(2.2), held(2.2)], part)).toBeNull();
    expect(cameOff([off(2.2), off(2.2), held(2.2)], part)).toMatchObject({ prints: 2 });
    expect(cameOff([off(0.4)], { ...part, lever: 1 })).toBeNull();
  });
  it('one with a foot, or low with a brim, says nothing about the limit of the warning', () => {
    const at = { printer: 'one', material: 'pla', brim: 'yes' } as const, low = { brim: 'yes', heightMm: 5 };
    expect(holdLimit([off(2, low), off(2, low)], at, 2.9)).toMatchObject({ limit: 2.9, learned: false });
    expect(holdLimit([off(2, { brim: 'yes', foot: 'yes', heightMm: 30 }), off(2, { brim: 'yes', foot: 'yes', heightMm: 30 })], at, 2.9).learned).toBe(false);
    expect(holdLimit([off(2, { brim: 'yes', heightMm: 30 }), off(2, { brim: 'yes', heightMm: 30 })], at, 2.9).learned).toBe(true);
  });
});

describe('support that was hard to take off', () => {
  const took = (kept: string, support: string, more: Record<string, Value> = {}) => said(SUPPORT, kept, { support, ...more }), here = { printer: 'one', material: 'pla', support: 'studio' };
  it('is said with the kind that came off well, and not where as many were easy', () => {
    expect(hardSupport([], here)).toBeNull();
    expect(hardSupport([took('hard', 'studio')], here)).toEqual({ hard: 1, of: 1, better: null });
    expect(hardSupport([took('hard', 'studio'), took('hard', 'studio'), took('easy', 'studio'), took('easy', 'own')], here)).toEqual({ hard: 2, of: 3, better: 'own' });
    expect(hardSupport([took('hard', 'studio'), took('easy', 'studio')], here)).toBeNull();
    expect(hardSupport([took('hard', 'studio', { printer: 'two' })], here)).toBeNull();
    // Of a print without a word about its support nothing is known.
    expect(hardSupport([said(SUPPORT, 'hard', {})], here)).toBeNull();
  });
});

/** As two real prints on an X2D: a long one on a thin tip whose upper end shifted, and a bent one on two tips that came loose at the smaller one. The shapes are made up. */
describe('a part that moved while it printed', () => {
  const still = (kept: string, lever: number, heightMm: number, more: Record<string, Value> = {}) => said(STOOD, kept, { lever, heightMm, support: 'studio', ...more });
  const like = { printer: 'one', material: 'pla', lever: 9, heightMm: 70, support: 'studio' };
  it('is known again after one print, with what it did', () => {
    expect(movedBefore([], like)).toBeNull();
    expect(movedBefore([still('shifted', 9, 72)], like)).toEqual({ prints: 1, how: 'shifted' });
    expect(movedBefore([still('off-support', 6, 40)], like)).toEqual({ prints: 1, how: 'off-support' });
    // Nothing is said of the plate, so the warning of a brim does not change by it.
    expect(holdLimit([still('shifted', 2, 72), still('shifted', 2, 72)], { printer: 'one', material: 'pla', brim: 'no' }, 2.5)).toMatchObject({ limit: 2.5, loose: 0, held: 0 });
    expect(cameOff([still('shifted', 9, 72)], { ...like, holder: 'nothing' })).toBeNull();
  });
  it('not when it lies lower or wider, on another printer, in another filament, or with our own support', () => {
    for (const other of [{ heightMm: 25 }, { lever: 1.2 }, { printer: 'two' }, { material: 'petg' }, { support: 'own' }]) expect(movedBefore([still('shifted', 9, 72)], { ...like, ...other })).toBeNull();
    // The contact filament does not change whose support it is.
    expect(movedBefore([still('shifted', 9, 72)], { ...like, support: 'contact' })).not.toBeNull();
    // A wide one moved for another reason.
    expect(movedBefore([still('shifted', 0.6, 72)], like)).toBeNull();
  });
  it('not where as many like it stood still, and a low one that did says nothing about a tall one', () => {
    expect(movedBefore([still('shifted', 9, 72), still('firm', 9, 72)], like)).toBeNull();
    expect(movedBefore([still('shifted', 9, 72), still('firm', 9, 20), still('firm', 1, 72)], like)).toMatchObject({ prints: 1 });
  });
  it('several parts of one print: each that moved is known by itself, and one that stood still beside them is let be', () => {
    // Made up after a real plate: a long part on its tip, a small one on two tips, and two that stood on little too and came out.
    const plate = [['shifted', 100, 100], ['off-support', 23, 23], ['firm', 66, 66], ['firm', 36, 36]].map(([kept, lever, tall], i) => ({ ...still(String(kept), Number(lever), Number(tall), { case: 'plate' }), of: `plate-${i}` })), at = (tall: number) => movedBefore(plate, { ...like, lever: tall, heightMm: tall });
    expect([at(100), at(23), at(66), at(36)]).toEqual([{ prints: 1, how: 'shifted' }, { prints: 1, how: 'off-support' }, null, null]);
    // Whatever the order they were kept in.
    expect(movedBefore([...plate].reverse(), { ...like, lever: 100, heightMm: 100 })).toEqual({ prints: 1, how: 'shifted' });
    const loose = [5, 3].map((lever, i) => said(HELD, 'came-loose', { case: 'two', lever, brim: 'no' }, { of: `two-${i}` }));
    for (const all of [loose, [...loose].reverse()]) expect(cameOff(all, { printer: 'one', material: 'pla', lever: 3, holder: 'nothing' })).toMatchObject({ prints: 1 });
  });
});

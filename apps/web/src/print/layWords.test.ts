import { describe, expect, it } from 'vitest';
import { doneWords, helpedBy, lieWords, lightOf, sideWords, tiltWords, freedWords, troubleWords, wantsContact, wantsFoot, wantsOurs } from './layWords';
import type { Lying } from '../export/position';

const len = (mm: number): string => `${Math.round(mm)} mm`;
const lying = (l: Partial<Lying> = {}): Lying => ({ down: [0, 0, -1], stands: 'stands', why: null, air: [], ceilingMm2: 0, outMm: 0, footMm2: 41.4, heightMm: 9.8, low: true, seenMm2: 0, hiddenMm2: 0, costMm3: 0, ...l });
const air = (n: number): Lying['air'] => Array.from({ length: n }, () => ({ atMm: 5, aloneMm: 2, point: [0, 0, 5] as [number, number, number] }));

describe('Position for me in words', () => {
  it('fins count only for a part on its edge: laid another way a joined foot is not hidden by an old choice of fins', () => {
    const has = (h: Partial<Parameters<typeof helpedBy>[1]>) => ({ ours: false, contact: false, fins: false, asked: false, foot: false, left: null, ...h });
    // `fin_hold` stays "auto" and `joined_foot` is 1.
    const foot = helpedBy('foot', has({ asked: true, foot: true }));
    expect(foot).toBe('foot');
    expect(lightOf({ stands: 'foot', why: 'top', seenMm2: 0 }, foot)).toEqual({ light: 'green', word: 'Good, with a foot' });
    expect(troubleWords(lying({ stands: 'foot', why: 'top' }), len, null, foot)).toBeNull();
    expect(helpedBy('foot', has({ asked: true }))).toBeNull();
    // Fins that were asked for on either side are made also where a foot would do.
    expect(helpedBy('foot', has({ asked: true, fins: true, foot: true }))).toBe('foot');
    // On its edge with an old foot it is still told that its fins are missing.
    expect(helpedBy('fins', has({ asked: true, foot: true }))).toBe('short');
    expect(helpedBy('fins', has({ asked: true, fins: true, foot: true }))).toBe('fins');
    // A column that stands: it would fall, and its fins hold it.
    const column = helpedBy('falls', has({ asked: true, fins: true }));
    expect(lightOf({ stands: 'falls', why: 'top', seenMm2: 0 }, column)).toEqual({ light: 'yellow', word: 'On fins' });
    expect(troubleWords(lying({ stands: 'falls', why: 'top' }), len, null, column)).toMatch(/^It is tall on little\. Thin fins .*Not proven by a print\.$/);
    expect(helpedBy('falls', has({ asked: true }))).toBeNull();
    expect([helpedBy('fins', has({ ours: true, fins: true })), helpedBy('held', has({ contact: true, asked: true })), helpedBy('fins', has({}))]).toEqual(['ours', 'contact', null]);
  });
  it('says what touches the plate, not how wide a round bottom is just above it', () => {
    expect(lieWords(lying({ footMm2: 41, touchMm2: 5.4 }), len)).toBe('Upright on 5 mm², 10 mm high');
  });
  it('tells that a part was turned so that it needs no support, and what that costs', () => {
    const part = (lies: Partial<Lying>, was: Partial<Lying>, turned = true) => freedWords({ turned, was: lying(was), lies: lying(lies) }, len);
    expect(part({ heightMm: 27 }, { propped: true, heightMm: 24 })).toBe('Turned so that it needs no support; 3 mm higher than before.');
    expect(part({ heightMm: 20 }, { propped: true, heightMm: 24 })).toBe('Turned so that it needs no support.');
    expect(part({ propped: true }, { propped: true })).toBeNull();
    expect(part({}, {})).toBeNull();
    // What needs support there too is not said to need none.
    expect(part({ stands: 'held' }, { propped: true, stands: 'falls' })).toBeNull();
    expect(part({}, { propped: true }, false)).toBeNull();
  });
  it('does not call a part simply good that has support of ours below it', () => {
    expect(lightOf(lying({ propped: true }), 'smooth')).toEqual({ light: 'green', word: 'Good, on smooth support' });
  });
  it('has a word beside each color, and a helped part is never red', () => {
    const say = (stands: Lying['stands'], helped: Parameters<typeof lightOf>[1] = null, why: Lying['why'] = null) => lightOf({ stands, why, seenMm2: 0 }, helped);
    expect((['stands', 'foot', 'held', 'falls'] as const).map((s) => Object.values(say(s)))).toEqual([['green', 'Good'], ['yellow', 'Needs a foot'], ['yellow', 'Needs support'], ['red', 'May fall over']]);
    expect(say('foot', 'foot', 'top')).toEqual({ light: 'green', word: 'Good, with a foot' });
    expect(say('foot', 'foot', 'tip')).toEqual({ light: 'yellow', word: 'On little, with a foot' });
    expect([lightOf(lying({ seenMm2: 140 }), null), lightOf(lying({ stands: 'foot', why: 'top', seenMm2: 140 }), 'foot')]).toEqual([{ light: 'yellow', word: 'Rough below' }, { light: 'yellow', word: 'Rough below' }]);
    // A foot does not reach what begins in the air.
    expect(say('held', 'foot').light).toBe('yellow');
    expect(say('falls', 'foot').light).toBe('red');
    expect(say('falls', 'ours')).toEqual({ light: 'yellow', word: 'On our support' });
    // On its edge for fins: they hold by the sums only, so it is never called good.
    expect(say('fins')).toEqual({ light: 'yellow', word: 'Needs fins' });
    expect(say('fins', 'fins')).toEqual({ light: 'yellow', word: 'On fins' });
    expect(say('fins', 'foot')).toEqual({ light: 'yellow', word: 'Needs fins' });
    // They were asked for, but with these layers the sums say no: then it stands alone, and is not called held.
    expect(say('fins', 'short')).toEqual({ light: 'red', word: 'May fall over' });
    expect(say('stands', 'short')).toEqual({ light: 'green', word: 'Good' });
  });
  it('says of contact layers what they are for, and does not call it good', () => {
    const on = (l: Partial<Lying>) => lightOf(lying(l), 'contact');
    expect([on({ seenMm2: 140 }), on({ stands: 'held', air: air(2) })]).toEqual([{ light: 'yellow', word: 'On contact layers' }, { light: 'yellow', word: 'On contact layers' }]);
    expect([on({}).word, on({ stands: 'falls', why: 'neck' }).word]).toEqual(['Good', 'May fall over']);
    expect([lying(), lying({ seenMm2: 140 }), lying({ stands: 'held' }), lying({ stands: 'falls', seenMm2: 500 })].map(wantsContact)).toEqual([false, true, true, false]);
  });
  // Until 2027-01-01 a part that stood on smooth support was told "Needs support", with a button for the kind that is hard to take off.
  it('knows the smooth support that the page makes by itself', () => {
    const has = (left: number | null, h: Partial<Parameters<typeof helpedBy>[1]> = {}) => ({ ours: false, contact: false, fins: false, asked: false, foot: false, left, ...h });
    expect([helpedBy('held', has(0)), helpedBy('stands', has(0)), helpedBy('held', has(171)), helpedBy('held', has(null))]).toEqual(['smooth', 'smooth', 'partly', null]);
    // It holds no part that would tip over, and takes nothing from a foot.
    expect([helpedBy('falls', has(0)), helpedBy('foot', has(0, { foot: true })), helpedBy('fins', has(0, { asked: true, fins: true }))]).toEqual([null, 'foot', 'fins']);
    const held = lying({ stands: 'held', outMm: 10, seenMm2: 236 }), rough = lying({ seenMm2: 192 });
    expect([lightOf(held, 'smooth'), lightOf(rough, 'smooth'), lightOf(held, 'partly')]).toEqual([{ light: 'green', word: 'Good, on smooth support' }, { light: 'green', word: 'Good, on smooth support' }, { light: 'yellow', word: 'On smooth support' }]);
    expect(lightOf(lying(), 'smooth').word).toBe('Good');
    expect(troubleWords(held, len, null, 'partly', 171.2)).toBe('Smooth support stands below what hangs. 171 mm² hang over the part itself, where none can stand, and may come out rough.');
  });
  it('names the side that is down as on the figure', () => {
    expect(([[0, 0, -1], [0, 0, 1], [0, 1, 0], [0, -1, 0], [-1, 0, 0], [0, 0.7, -0.7], [0.5, 0, 0.85]] as const).map((d) => sideWords(d))).toEqual(['Upright', 'Upside down', 'Lies on its back', 'Lies on its front', 'Lies on its side', 'Tilted', 'Tilted, upside down']);
  });
  it('says how it lies in one line', () => {
    expect(lieWords(lying(), len)).toBe('Upright on 41 mm², 10 mm high');
    expect(lieWords(lying({ footMm2: 0.4, seenMm2: 139.2 }), len)).toBe('Upright on less than 1 mm², 10 mm high, 139 mm² of what you see hangs');
  });
  it('says why it needs help, and nothing when it needs none', () => {
    expect(troubleWords(lying(), len)).toBeNull();
    expect(troubleWords(lying({ stands: 'foot', why: 'tip' }), len)).toBe('It stands on little.');
    expect(troubleWords(lying({ stands: 'foot', why: 'top', seenMm2: 885 }), len)).toBe('It is top-heavy. What hangs comes out rough; no better side was found.');
    expect(troubleWords(lying({ seenMm2: 140 }), len)).toBe('What hangs comes out rough; no better side was found.');
    expect(troubleWords(lying({ seenMm2: 885 }), len, lying({ stands: 'held' }))).toBe('What hangs comes out rough. As it lay before it comes out cleaner, but needs our support.');
    expect(troubleWords(lying({ seenMm2: 885 }), len, lying({ stands: 'falls' }))).toBe('What hangs comes out rough. As it lay before it comes out cleaner, but may fall over.');
    // With a foot joined to it that is no trouble any more.
    expect(troubleWords(lying({ stands: 'foot', why: 'top', seenMm2: 140 }), len, null, 'foot')).toBe('What hangs comes out rough; no better side was found.');
    expect(troubleWords(lying({ stands: 'held', air: air(1) }), len)).toBe('One piece begins in the air.');
    expect(troubleWords(lying({ stands: 'held', air: air(4) }), len)).toBe('4 pieces begin in the air.');
    expect(troubleWords(lying({ stands: 'held', ceilingMm2: 228 }), len)).toBe('A ceiling of 228 mm² hangs over nothing.');
    expect(troubleWords(lying({ stands: 'held', ceilingMm2: 12, outMm: 10 }), len)).toBe('A piece of it sticks out 10 mm over nothing.');
    expect(troubleWords(lying({ stands: 'fins', why: 'tip' }), len)).toBe('It stands on its edge, tall on little. Thin fins beside it would hold it. Not proven by a print.');
    expect(troubleWords(lying({ stands: 'fins', why: 'tip' }), len, null, 'fins')).toBe('It stands on its edge, tall on little. Thin fins beside it hold it; bend them off after printing. Not proven by a print.');
    expect(troubleWords(lying({ stands: 'fins', why: 'tip' }), len, null, 'short')).toBe('It stands on its edge, tall on little. With the layers chosen here thin fins do not hold it, so none are made.');
    // How it lay before is named as it was: also where it stood on fins, or on a foot.
    expect((['fins', 'foot'] as const).map((stands) => troubleWords(lying({ seenMm2: 885 }), len, lying({ stands })))).toEqual(['fins', 'foot'].map((w) => `What hangs comes out rough. As it lay before it comes out cleaner, but ${w === 'fins' ? 'stands only on fins' : 'needs a foot'}.`));
    expect(troubleWords(lying({ stands: 'falls', why: 'neck' }), len)).toBe('On no side does it stand by itself: a thin neck carries it.');
    expect(troubleWords(lying({ stands: 'falls', why: 'top', heightMm: 97 }), len)).toBe('On no side does it stand by itself: 97 mm is too tall for its foot.');
  });
  it('says small spots in words, and offers help for them without calling the part bad', () => {
    const two = lying({ air: air(2), spotsMm2: 54 });
    expect(troubleWords(two, len)).toBe('2 small pieces begin in the air, 54 mm² in all: a little rough there, but it stands well.');
    expect(troubleWords(lying({ air: air(1), spotsMm2: 10 }), len)).toBe('One small piece begins in the air, 10 mm² wide: a little rough there, but it stands well.');
    expect(troubleWords({ ...two, seenMm2: 140 }, len)).toMatch(/stands well\. What hangs comes out rough/);
    expect([lightOf(two, null), lightOf(two, 'ours'), lightOf({ ...two, seenMm2: 140 }, null)]).toEqual([{ light: 'yellow', word: 'Small spots hang' }, { light: 'yellow', word: 'On our support' }, { light: 'yellow', word: 'Rough below' }]);
    // Our support under one that would need a foot or fins, or whose fins are too short, counts first.
    expect([lightOf(lying({ stands: 'foot', why: 'top' }), 'ours'), lightOf(lying({ stands: 'fins' }), 'ours')].map((l) => l.word)).toEqual(['On our support', 'On our support']);
    expect([wantsContact(two), wantsOurs(two), wantsOurs(lying()), wantsOurs(lying({ stands: 'held' }))]).toEqual([true, true, false, true]);
  });
  it('offers a wide foot to a tall part that nothing else would hold, and never calls it good', () => {
    const tall = lying({ stands: 'falls', why: 'top', heightMm: 71, wideFoot: true });
    expect([lightOf(tall, null), lightOf(tall, 'foot')]).toEqual([{ light: 'yellow', word: 'Needs a wide foot' }, { light: 'yellow', word: 'On a wide foot' }]);
    expect(troubleWords(tall, len)).toBe('71 mm is tall for what it stands on. A wide joined foot holds it by the sums; not proven by a print.');
    expect(troubleWords(tall, len, null, 'foot')).toBe('It is tall on little, so its foot is made wider and thicker. Not proven by a print.');
    expect([wantsFoot(tall), wantsFoot(lying({ stands: 'foot' })), wantsFoot(lying({ stands: 'falls' }))]).toEqual([true, true, false]);
    expect(lightOf(lying({ stands: 'falls', why: 'top' }), 'foot').word).toBe('May fall over');
  });
  it('says what a tilt gives and what it stands on, and calls it not proven', () => {
    const say = (face: [number, number], all: [number, number], way: 'back' | 'forward' = 'back') => tiltWords({ deg: 25, way, now: { face: face[0], all: all[0] }, then: { face: face[1], all: all[1] } });
    expect(say([160, 0], [400, 240])).toEqual({ offer: 'Tilted back 25°, almost nothing hangs at its face. It then stands on a wide foot.', now: 'Back 25°, almost nothing hangs at its face', stands: 'It stands on a wide foot under it that only touches it. Not proven by a print.' });
    expect(say([160, 64], [400, 430]).now).toBe('Back 25°, about 40 % as much hangs at its face, a little more elsewhere');
    // Where the whole figure gains more than its face, that is what is said.
    expect(say([0, 0], [300, 150], 'forward').now).toBe('Forward 25°, about 50 % as much hangs');
    expect(say([90, 80], [300, 150], 'forward').now).toBe('Forward 25°, about 50 % as much hangs');
  });
  it('says what was done', () => {
    const p = (turned: boolean, stands: Lying['stands'] = 'stands') => ({ turned, lies: { stands } });
    expect(doneWords([p(true), p(false), p(true, 'foot')], 1)).toBe('2 of 3 parts turned. 1 needs a look.');
    expect(doneWords([p(false), p(false)], 0)).toBe('No part had to be turned. All stand by themselves.');
    // One that stands but comes out rough is listed below too: the line counts it. One on smooth support is not listed, and does not stand by itself either.
    expect(doneWords([p(false), p(false, 'held')], 2)).toBe('No part had to be turned. 2 need a look.');
    expect(doneWords([p(false), p(false, 'held')], 0)).toBe('No part had to be turned.');
    expect(doneWords([p(true)], 0)).toBe('Turned.');
    expect(doneWords([p(false)], 0)).toBe('It lies well already.');
    expect(doneWords([p(false, 'falls')], 1)).toBe('No other way is better.');
  });
});

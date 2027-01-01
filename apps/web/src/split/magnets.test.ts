import { describe, expect, it } from 'vitest';
import type { Magnet } from '@charm-studio/mesh';
import type { PartThen } from './assembly';
import { allWords, buyLines, forAll, gluedJoints, gluedThrough, gluedWords, goOn, hasMagnets, insteadOf, magnetFor, magnetHolds, magnetLine, onlyTouch, pullWords, saveNote, wallWords, withJoints, type JointMagnets, type PegsHere } from './magnets';
import { chosenHere, jointKey, layoutOf, type CutStep } from './recipe';

const small: Magnet = { diameterMm: 5, thickMm: 2 }, large: Magnet = { diameterMm: 8, thickMm: 3 };
const pocket = (part: number) => ({ part, at: [0, 0, 0] as [number, number, number], way: [0, 0, 1] as [number, number, number], diameterMm: 5.2, depthMm: 2.3, magnetAt: [0, 0, 1] as [number, number, number], mark: part ? 'hidden' as const : 'seen' as const });
const magnets = (a: string, b: string, hold: JointMagnets['hold'], more: Partial<JointMagnets> = {}): JointMagnets => {
  const n = { two: 2, peg: 1, pin: 1, one: 1, none: 0 }[hold ?? 'none'], magnet = more.magnet ?? small;
  return { between: [a, b], parts: Array.from({ length: n }, () => [a, b]), at: [0, 0, 0], pull: 2, seat: false, magnet, pairs: Array.from({ length: n }, () => ({ magnet, pockets: [pocket(0), pocket(1)], gapMm: 0.4 })), hold, why: hold ? null : 'small-face', text: hold ? '' : 'The face is too small.', ...more };
};
const joint = (a: string, b: string, pegs = 1, why: PegsHere['why'] = null): PegsHere => ({ between: [a, b], pegs, why });
const plane = (part: string): CutStep => ({ part, plane: { normal: [0, 0, 1], point: [0, 0, 0] }, at: null });

describe('what a joint with magnets is said to have', () => {
  it('suggests a smaller magnet if the solid wall was already thin', () => {
    const thin = { key: 'a', mm: 0.6, thinBefore: true } as const;
    expect(wallWords({ thin }, () => 'A', () => true)).toMatch(/Try a smaller magnet\.$/);
  });
  it('in the list, also where none fit', () => {
    expect(magnetLine(magnets('a', 'b', 'two'), 0, 'off')).toBe('Two magnets in each part, 5 × 2 mm');
    expect(magnetLine(magnets('a', 'b', 'peg'), 1, null)).toBe('One magnet in each part, 5 × 2 mm, and a peg');
    expect(magnetLine(magnets('a', 'b', 'one'), 0, 'off')).toBe('One magnet in each part, 5 × 2 mm: the parts can turn');
    expect(magnetLine(magnets('a', 'b', 'one', { seat: true }), 0, 'off')).toBe('One magnet in each part, 5 × 2 mm');
    expect(magnetLine(magnets('a', 'b', null), 1, null)).toBe('No room for a 5 × 2 mm magnet: it has a glued peg instead');
  });
  it('where there is no room for them, what holds the joint after all: an eye keeps its seat, and that is no fault', () => {
    expect(magnetLine(magnets('a', 'b', null), 0, 'seated')).toBe('No room for a 5 × 2 mm magnet: it slides in already');
    expect(magnetLine(magnets('a', 'b', null), 0, 'held')).toBe('No room for a 5 × 2 mm magnet: other parts hold it already');
    expect(magnetLine(magnets('a', 'b', null), 0, 'no-room')).toBe('No room for a 5 × 2 mm magnet: only glue holds it');
    expect(['seated', 'held', 'lock'].map((why) => insteadOf(0, why as PegsHere['why']).says)).toEqual(['It slides in already, and is glued.', 'Other parts hold these two already.', 'There is no peg here either, so only glue holds these two.']);
    expect(insteadOf(2, null).says).toBe('So this joint has a glued peg instead.');
  });
  it('in its panel, with the hold as a weight that is worked out', () => {
    expect(magnetHolds(magnets('a', 'b', null))).toBe('The face is too small.');
    expect(magnetHolds(magnets('a', 'b', 'peg', { text: 'Only one fits.' }))).toBe('One magnet in each part. Only one fits. Glue the peg into one part only.');
    expect(pullWords(4.12)).toBe('Pulled straight off they hold about 420 g, sideways far less. Worked out, not measured.');
    expect(pullWords(14)).toContain('about 1.4 kg');
  });
  it('where its wall is too thin to print: in the list, and in one line with the part and what helps', () => {
    const thin = magnets('a', 'b', 'two', { thin: { key: 'b', mm: 0.62 } }), name = (k: string): string => k.toUpperCase();
    expect(magnetLine(thin, 0, 'off')).toBe('Two magnets in each part, 5 × 2 mm. The wall round it is thin');
    expect(wallWords(thin, name, () => false)).toBe('Only 0.6 mm of wall is left at one place round the magnet in B; it needs 1.2 mm to print well. Try a smaller magnet.');
    expect(wallWords(thin, name, (k) => k === 'b')).toMatch(/Try a thicker wall under Hollow\.$/);
    expect(wallWords({ thin: { key: 'a', mm: 0 } }, name, () => false)).toMatch(/^No wall is left at one place round the magnet in A;/);
    expect(wallWords(magnets('a', 'b', 'two'), name, () => true)).toBeNull();
  });
  it('to buy: one line for each size, nothing for a joint without', () => {
    const all = [magnets('a', 'b', 'two'), magnets('b', 'c', 'one'), magnets('c', 'd', null), magnets('d', 'e', 'peg', { magnet: large })];
    expect(buyLines(all)).toEqual(expect.arrayContaining(['6 round magnets of 5 × 2 mm (5 mm across, 2 mm thick)', '2 round magnets of 8 × 3 mm (8 mm across, 3 mm thick)']));
    expect(buyLines(all)).toHaveLength(2);
    expect([hasMagnets(all), hasMagnets([all[2]!]), hasMagnets(undefined)]).toEqual([true, false, false]);
    expect(saveNote(all, ['a', 'b', 'c', 'd', 'e'])).toMatch(/The magnets are not in it.*Not for children/);
    expect(saveNote([all[2]!], ['c', 'd'])).toBe('');
    expect([saveNote(all, ['c']) !== '', saveNote([all[0]!, all[2]!], ['c'])]).toEqual([true, '']); // one part saved alone
  });
});

describe('parts that glue holds together although magnets join them', () => {
  const none = new Map<string, PartThen>();
  it('are found through other parts, by the shortest way', () => {
    // Head and body by magnets; both are glued to the hair, and the long way round to an arm and a hand.
    const joints = [joint('head', 'body', 0), joint('head', 'hair'), joint('hair', 'body'), joint('head', 'arm'), joint('arm', 'hand'), joint('hand', 'body')], [g] = gluedThrough(joints, [magnets('head', 'body', 'two')], [], none);
    expect(g).toEqual({ between: ['head', 'body'], through: ['hair'] });
    expect(gluedWords(g!, (k) => k.toUpperCase())).toBe('HEAD and BODY will not come apart: HAIR is glued between them.');
    expect(gluedJoints(g!)).toEqual([jointKey('head', 'hair'), jointKey('hair', 'body')]);
  });
  it('are not found where the way round has magnets too, or a peg beside a magnet, or nothing', () => {
    const joints = [joint('head', 'body', 1), joint('head', 'hair'), joint('hair', 'body', 1)];
    expect(gluedThrough(joints, [magnets('head', 'body', 'peg'), magnets('hair', 'body', 'one')], [], none)).toEqual([]);
    expect(gluedThrough([joints[0]!, joints[1]!, joint('hair', 'body', 0, 'held')], [magnets('head', 'body', 'two')], [], none)).toEqual([]);
    // Refused there: a glued peg took its place.
    expect(gluedThrough(joints, [magnets('head', 'body', 'two'), magnets('hair', 'body', null)], [], none)).toHaveLength(1);
  });
  it('count a plug of their own as glued, but only where its cut is', () => {
    const cuts = [plane('0'), { part: '0.2', object: 'x' } as CutStep], then = new Map<string, PartThen>([['0.2.1', { key: '0.2.1', way: [0, 0, 0], clean: { filled: true, connectors: [{ kind: 'plug', areaMm2: 9, depthMm: 2, holeMm: 2.4, share: 0.5 }], why: null, supportMm3: null } }]]);
    const joints = [joint('0.1', '0.2.2', 0), joint('0.2.1', '0.2.2', 0, 'seated'), joint('0.1', '0.2.1')];
    expect(gluedThrough(joints, [magnets('0.1', '0.2.2', 'two')], cuts, then)).toEqual([{ between: ['0.1', '0.2.2'], through: ['0.2.1'] }]);
    // Round pins are glued as well (CX-57).
    const pins = { built: { kind: 'pin', on: '0.1', count: 2, widthMm: 6, lengthMm: 5 } } as const, bare = [joint('0.1', '0.2.2', 0), joint('0.2.1', '0.2.2', 0), joint('0.1', '0.2.1', 0)];
    expect(gluedThrough(bare.map((j, i) => (i ? { ...j, ...pins } : j)), [magnets('0.1', '0.2.2', 'two')], [], new Map())).toEqual([{ between: ['0.1', '0.2.2'], through: ['0.2.1'] }]);
  });
});

describe('parts that only touch, where glue would keep magnets from coming apart', () => {
  const none = new Map<string, PartThen>();
  it('are those that hold together by way of magnets and in no other way', () => {
    // The head comes off the body; the shell is pegged to the body and lies against the head.
    const joints = [joint('head', 'body', 0, 'off'), joint('shell', 'body'), joint('shell', 'head', 0, 'held')], head = magnets('head', 'body', 'two');
    expect(onlyTouch(joints, [head], [], none)).toEqual([['shell', 'head']]);
    // An arm on shell and body: held by glue already, so glue where it touches does no harm.
    expect(onlyTouch([...joints, joint('arm', 'body'), joint('arm', 'shell', 0, 'held')], [head], [], none)).toEqual([['shell', 'head']]);
    // Without magnets, or with none that fitted, glue goes where parts touch, as before.
    expect(onlyTouch(joints, [], [], none)).toEqual([]);
    expect(onlyTouch([joint('head', 'body'), ...joints.slice(1)], [magnets('head', 'body', null)], [], none)).toEqual([]);
  });
  it('are not those that only glue can hold', () => {
    // A bow that found no room for a peg and lies on the head alone: nothing else holds it.
    expect(onlyTouch([joint('head', 'body', 0, 'off'), joint('bow', 'head', 0, 'no-room')], [magnets('head', 'body', 'two')], [], none)).toEqual([]);
  });
});

describe('what holds the joints when a part is changed', () => {
  const magnet = magnetFor(small, false), pegs = { on: true, gapMm: 0.15, layout: 4, joints: { '0.1|0.2': magnet, '0.2|0.3': { mode: 'off' as const }, '0.1|0.4': { widthMm: 6 } } }, parts = new Set(['0.1', '0.2', '0.3', '0.4']);
  it('goes on with the parts that come of it, whichever of them meets the other', () => {
    expect(goOn(pegs, new Map([['0.2', ['0.2.1', '0.2.2']]]), parts)).toEqual({ ...pegs, joints: { ...pegs.joints, '0.1|0.2.1': magnet, '0.1|0.2.2': magnet, '0.2.1|0.3': { mode: 'off' }, '0.2.2|0.3': { mode: 'off' } } });
    // Both parts of a joint changed in one step.
    expect(goOn(pegs, new Map([['0.1', ['0.1.1']], ['0.4', ['0.4.1']]]), parts).joints).toMatchObject({ '0.1.1|0.4.1': { widthMm: 6 }, '0.1.1|0.2': magnet });
  });
  it('and lets go of what was chosen for the parts of a cut that was taken back, and of nothing else', () => {
    const cut = goOn(pegs, new Map([['0.2', ['0.2.1', '0.2.2']]]), parts), again = goOn({ ...cut, joints: { ...cut.joints, '0.1|0.2.1': { mode: 'off' } } }, new Map([['0.2', ['0.2.1']]]), parts);
    expect(again.joints).toEqual({ ...pegs.joints, '0.1|0.2.1': magnet, '0.2.1|0.3': { mode: 'off' } });
    // A joint of a part that is long gone is not given on again.
    expect(goOn(pegs, new Map([['0.2', ['0.2.1']]]), new Set(['0.2', '0.3', '0.4'])).joints).not.toHaveProperty(['0.1|0.2.1']);
  });
  it('keeps the places of automatic pegs without making them a choice, and leaves joints that were not cut as they were', () => {
    const peg = { at: [0, 0, 0], way: [0, 0, 1] } as never, placed = new Map([['0.1|0.2', [peg]], ['0.3|0.4', [peg]]]), automatic = { on: true, gapMm: 0.15, all: 'dowel' as const };
    const cut = goOn(automatic, new Map([['0.1', ['0.1.1', '0.1.2']]]), parts, placed);
    expect(cut).toEqual({ ...automatic, joints: { '0.1.1|0.2': { shared: [peg] }, '0.1.2|0.2': { shared: [peg] } } });
    expect(Object.values(cut.joints!).some(chosenHere)).toBe(false);
    // Made smooth, not cut: nothing is to be kept, and an empty choice would take the round pins chosen for all from the joint.
    expect(goOn(automatic, new Map([['0.1', ['0.1.1']]]), parts, placed)).toEqual(automatic);
    // Nor where the places could not be kept.
    expect(goOn(automatic, new Map([['0.1', ['0.1.1', '0.1.2']]]), parts, placed, [], true)).toEqual(automatic);
    expect([undefined, null, {}, { shared: [peg] }, { mode: 'off' as const }, { widthMm: 6, shared: [peg] }, magnet].map(chosenHere)).toEqual([false, false, false, false, true, true, true]);
  });
  it('is the very same when nothing was chosen, so that a split without is kept as it always was', () => {
    const plain = { on: true, gapMm: 0.15 };
    expect(goOn(plain, new Map([['0', ['0.1', '0.2']]]), new Set(['0']))).toBe(plain);
    // The layout an old split was kept with stays.
    expect(goOn({ ...plain, layout: 1, joints: { '0.1.1|0.2': { mode: 'off' } } }, new Map([['0.1', ['0.1.1', '0.1.2']]]), new Set(['0.1', '0.2']))).toEqual({ ...plain, layout: 1 });
  });
});

describe('choosing magnets', () => {
  const base = { on: true, gapMm: 0.15 }, layouts = { peg: 4, magnet: 1 };
  it('changes joints and tells what they were, so that it can be taken back', () => {
    const one = withJoints({ ...base, joints: { 'a|b': { mode: 'off' } } }, { 'a|b': magnetFor(small, false), 'b|c': magnetFor(large, true) }, layouts);
    expect(one.pegs.joints).toEqual({ 'a|b': { mode: 'magnet', magnet: small }, 'b|c': { mode: 'magnet', magnet: large, hold: 'one' } });
    expect(one.pegs).toMatchObject({ layout: 4, magnets: { layout: 1, roomMm: 0.1 } });
    expect(one.was).toEqual({ 'a|b': { mode: 'off' }, 'b|c': null });
    const back = withJoints(one.pegs, one.was, layouts);
    expect(back.pegs.joints).toEqual({ 'a|b': { mode: 'off' } });
    // Without magnets nothing about them is kept that was not there: pegs by hand are saved as they always were.
    expect(withJoints(base, { 'a|b': { mode: 'off' } }, layouts).pegs).toEqual({ ...base, layout: 4, joints: { 'a|b': { mode: 'off' } } });
  });
  it('leaves the other joints of an older split as they were laid out, and gives this one back whole', () => {
    const pegs = { ...base, layout: 2 }, cuts = [{ part: '0' }, { part: '0.1' }] as never as CutStep[], newer = { peg: 13, magnet: 1 };
    const one = withJoints(pegs, { '0.1.1|0.1.2': { mode: 'on' } }, newer, cuts).pegs;
    expect(one).toEqual({ ...base, layout: 13, older: { layout: 2, cuts: ['0', '0.1'], but: ['0.1.1|0.1.2'] }, joints: { '0.1.1|0.1.2': { mode: 'on' } } });
    expect(['0.1.1|0.1.2', '0.1.2.1|0.1.1', '0.1.1|0.2'].map((k) => layoutOf(one, k))).toEqual([13, 13, 2]);
    const back = withJoints(one, { '0.1.1|0.1.2': null }, newer, cuts).pegs;
    expect(back).toEqual({ ...base, layout: 13, older: { layout: 2, cuts: ['0', '0.1'] } });
    expect(layoutOf(back, '0.1.1|0.1.2')).toBe(2);
  });
  it('for all joints leaves those that need none, those in a seat, and those set to none', () => {
    const joints = [joint('a', 'b'), joint('b', 'c', 0, 'no-room'), joint('c', 'd', 0, 'held'), joint('d', 'e', 0, 'seated'), joint('e', 'f', 0, 'off'), joint('f', 'g', 0, 'seated')];
    const chosen = { [jointKey('e', 'f')]: { mode: 'off' as const }, [jointKey('f', 'g')]: magnetFor(small, true) };
    const got = forAll(joints, chosen, false);
    expect(got.ask.map((j) => j.between.join(''))).toEqual(['ab', 'bc', 'fg']);
    expect(got).toMatchObject({ seated: 1, held: 1, none: 1 });
    expect(forAll(joints, chosen, true).ask.map((j) => j.between.join(''))).toEqual(['ab', 'bc', 'de', 'fg']);
    expect(allWords([{ magnet: small }, { magnet: small }, { magnet: large }], [{ name: 'Tail and Body', text: 'The face is too small.' }], got)).toEqual([
      'Magnets in 3 joints: 2 with 5 × 2 mm and 1 with 8 × 3 mm.', 'Tail and Body: The face is too small.', '1 joint needs none: other parts hold there already.', '1 joint slides in already.', '1 joint you set to none stays so.',
    ]);
    expect(allWords([], [], { seated: 0, held: 0, none: 0 })).toEqual(['No joint took a magnet.']);
    // The same reason once.
    expect(allWords([{ magnet: small }], [{ name: 'Claw 1 and Body', text: 'The face is too small.' }, { name: 'Eye and Head', text: 'A hole is in the way.' }, { name: 'Claw 2 and Body', text: 'The face is too small.' }], { seated: 0, held: 0, none: 0 })).toEqual([
      'Magnets in 1 joint: 5 × 2 mm.', 'Claw 1 and Body; Claw 2 and Body: The face is too small.', 'Eye and Head: A hole is in the way.',
    ]);
    // And what holds them instead, for one and for several.
    const seated = insteadOf(0, 'seated'), text = 'The face is too small.';
    expect(allWords([], [{ name: 'Claw 1 and Body', text, instead: seated }, { name: 'Claw 2 and Body', text, instead: seated }, { name: 'Tail and Shell', text, instead: insteadOf(1, null) }], { seated: 0, held: 0, none: 0 })).toEqual([
      'No joint took a magnet.', 'Claw 1 and Body; Claw 2 and Body: The face is too small. They slide in already, and are glued.', 'Tail and Shell: The face is too small. So this joint has a glued peg instead.',
    ]);
  });
});

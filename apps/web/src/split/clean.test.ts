import { describe, expect, it } from 'vitest';
import { cleanWords, colourName, connectorLine, pullWords, cutUnits, ownSeats, groupWords, holdsItself, skippedWords, unitsOf, tapered } from './clean';
import type { PartClean } from './worker';

const plug: PartClean = { filled: true, connectors: [{ kind: 'plug', areaMm2: 200, depthMm: 5, holeMm: 5.4, share: 0.8 }], why: null, supportMm3: 0.2 };
const bars: PartClean = { filled: false, connectors: [{ kind: 'bars', areaMm2: 20, depthMm: 2, holeMm: 2.4, share: 0.3 }, { kind: 'bars', areaMm2: 20, depthMm: 2, holeMm: 2.4, share: 0.3 }], why: null, supportMm3: 21 };

describe('words for a clean split', () => {
  it('says what each part got, and how much support it needs', () => {
    expect(connectorLine(plug)).toBe('Slides in · needs next to no support, under 0.01 cm³');
    expect(connectorLine({ ...plug, supportMm3: 0 })).toBe('Slides in · stands on it with no support');
    expect(connectorLine({ ...plug, connectors: [{ ...plug.connectors[0]!, kind: 'seat' }], supportMm3: 0 })).toBe('Slides in · stands on it with no support');
    expect(cleanWords([{ ...plug, filled: false, connectors: [{ ...plug.connectors[0]!, kind: 'seat' }] }], true, true, 0, null)).toBe('Split off. The object got a back that slides in.');
    expect(connectorLine({ ...plug, supportMm3: null })).toBe('Slides in · support not estimated');
    // What had to stay on the other part is said first.
    expect(connectorLine({ ...plug, supportMm3: 0, leftMm2: 140 })).toBe('About 1.4 cm² of it stayed on the other part, because it would not come off in one piece. Split it in two, such as front and back, to take all of it · Slides in · stands on it with no support');
    // What was not chosen and came along is said too, after that.
    expect(connectorLine({ ...plug, supportMm3: 0, cameMm2: 230 })).toBe('A piece that hung on by it alone came off with it (about 2.3 cm² of it shows) · Slides in · stands on it with no support');
    expect(connectorLine({ ...plug, supportMm3: 0, leftShare: 0.14 })).toBe('About 14 % of what you see of it stayed on the other part, in its color, because it would come loose on its own. Touch up the color there · Slides in · stands on it with no support');
    expect(connectorLine({ ...plug, supportMm3: 0, behindMm3: 17 })).toBe('The hollow behind its lip was filled, so that it is one piece. From the front it looks the same · Slides in · stands on it with no support');
    expect(connectorLine({ ...plug, supportMm3: 0, tookMm2: 230 })).toBe('What goes round it came off with it, such as a band or a ribbon (about 2.3 cm²). You can split it off afterwards · Slides in · stands on it with no support');
    expect(connectorLine({ ...plug, supportMm3: 0, leftMm2: 140, tookMm2: 230 })).toMatch(/^About 1\.4 cm².* · What goes round it.* · Slides in · stands/);
    expect(connectorLine(bars)).toBe('Raised bars · needs about 0.02 cm³ of support');
    expect(connectorLine({ ...bars, supportMm3: 3 })).toBe('Raised bars · needs next to no support, under 0.01 cm³');
    expect(connectorLine({ filled: false, connectors: [], why: 'no-room', supportMm3: null })).toBe('No connector: no room behind it');
    expect(connectorLine({ filled: false, connectors: [], why: 'held', supportMm3: null })).toBe('No connector: held from all around');
    // Pegs put where the body has room: how many, and never that it stands on them.
    const peg = { kind: 'peg' as const, areaMm2: 65, depthMm: 4, holeMm: 4.4, share: 0.03 };
    expect(connectorLine({ filled: false, connectors: [], why: 'apart', supportMm3: null })).toBe('Flat face, no peg: glue it, or add holes for loose pegs under Connectors');
    // One that catches straight off tells the way of the hand; not where a loose peg leads it another way, and not one that goes straight.
    const flat = { filled: false, connectors: [], why: 'apart' as const, supportMm3: null, way: [0, 1, 0] as [number, number, number] }, aside = [0, 0.8, 0.6] as [number, number, number];
    expect(pullWords({ ...flat, aside }, 'Hair')).toBe('Pull Hair off a little to the side, the way it moves apart here.');
    expect(pullWords({ ...flat, aside }, 'Hair', [0, -0.8, -0.6])).not.toBeNull();
    expect([pullWords({ ...flat, aside }, 'Hair', [0, 1, 0]), pullWords(flat, 'Hair'), pullWords(undefined, 'Hair')]).toEqual([null, null, null]);
    expect(connectorLine({ filled: true, connectors: [{ ...peg, placed: 2 }], why: null, supportMm3: null })).toBe('2 pegs to hold it in place · support not estimated');
    expect(connectorLine({ filled: true, connectors: [{ ...peg, placed: 1 }], why: null, supportMm3: null })).toBe('Peg to hold it in place · support not estimated');
    expect(cleanWords([{ filled: false, connectors: [{ ...peg, placed: 2 }], why: null, supportMm3: null }], true, true, 0, null)).toBe('Split off. The object got 2 pegs to hold it in place.');
    expect(cleanWords([{ filled: false, connectors: [{ ...peg, placed: 1 }], why: null, supportMm3: null }, plug], false, true, 0, null)).toBe('Split off. Both objects got a connector.');
    // On those, or in a tapered seat, it gets no loose peg as well; on a taper, or on a peg in the middle of its face, that is worked out from its shape.
    const by = (k: Partial<PartClean['connectors'][number]>): PartClean => ({ ...plug, connectors: [{ ...peg, ...k }] });
    expect([by({ placed: 2 }), by({ kind: 'seat' }), by({}), plug, bars, undefined].map(holdsItself)).toEqual([true, true, false, false, false, false]);
    expect([by({ kind: 'seat' }), plug, bars, undefined].map(tapered)).toEqual([true, true, false, false]);
    // A flat seat is said after the rest, and only when one was made.
    expect(connectorLine({ ...plug, supportMm3: 0, seat: true })).toBe('Slides in · stands on it with no support · flat seat');
    expect(connectorLine({ ...plug, supportMm3: 0, seat: false })).toBe('Slides in · stands on it with no support');
    expect(connectorLine({ filled: false, connectors: [], why: 'no-room', supportMm3: 4, seat: true })).toBe('No connector: no room behind it · flat seat to lie on');
  });
  it('says that a small part got a flat back, and whether it sits in a seat', () => {
    const flat = (how: 'seat' | 'glue' | 'deep', supportMm3: number, more: object = {}): Parameters<typeof connectorLine>[0] => ({ ...plug, supportMm3, connectors: [{ ...plug.connectors[0]!, kind: 'seat', flat: how, ...more }] });
    expect(connectorLine(flat('deep', 0))).toBe('Deep flat back · stands on it with no support');
    expect(connectorLine(flat('deep', 0, { leanDeg: 25 }))).toBe('Slanted back · stands on it with no support');
    expect(connectorLine(flat('deep', 0, { short: true }))).toBe('Flat back, less deep as there is little room behind it · stands on it with no support');
    expect(connectorLine(flat('seat', 0))).toBe('Flat back in a shallow seat · stands on it with no support');
    expect(connectorLine(flat('glue', 2))).toBe('Flat back to glue on · needs next to no support, under 0.01 cm³');
    expect(cleanWords([flat('seat', 0)], true, true, 0, null)).toBe('Split off. The small part got a flat back, so it lies flat to print.');
    expect(holdsItself(flat('glue', 0))).toBe(true);
  });
  it('tells what happened after the split', () => {
    expect(cleanWords([plug], true, true, 0, null)).toBe('Split off. The hidden sides are filled and the object got a back that slides in.');
    expect(cleanWords([{ ...plug, filled: false }], true, true, 1, null)).toBe('Split off. The object got a back that slides in. One object lies in the surface, so it was left as cut.');
    expect(cleanWords([plug, bars], true, true, 0, null)).toBe('Split off. The hidden sides are filled and both objects got a connector to stand on.');
    expect(cleanWords([plug], true, false, 0, null)).toBe('Split off. The hidden sides are filled.');
    // An object in the surface that got a flat seat is not called left as cut; one beside it that got none still is.
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 1, null, 1)).toBe('Split off. The object got a back that slides in. It lies in the surface, so it got a flat seat to lie on.');
    // Seats are counted as the objects in the surface are: each piece by itself. Two patches of one colour are one part, and two objects.
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 2, null, 2)).toBe('Split off. The object got a back that slides in. 2 objects lie in the surface, so they got a flat seat to lie on.');
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 2, null, 1)).toBe('Split off. The object got a back that slides in. One object lies in the surface, so it got a flat seat to lie on. One object lies in the surface, so it was left as cut.');
    // Never more seats said than there are, and none without the count of them.
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 1, null)).toBe('Split off. The object got a back that slides in. One object lies in the surface, so it was left as cut.');
    expect(cleanWords([{ ...plug, filled: false, seat: true }, { ...bars, seat: true }, bars], true, true, 3, null, 2)).toBe('Split off. All 3 objects got a connector to stand on. 2 objects lie in the surface, so they got a flat seat to lie on. One object lies in the surface, so it was left as cut.');
    expect(cleanWords([{ filled: false, connectors: [], why: 'small', supportMm3: null }], true, true, 0, null)).toBe('Split off. The object got no connector: too small for one.');
    expect(cleanWords([plug], true, true, 0, 'There is nothing to fill here.')).toBe('Split off, but it could not be filled and connected: There is nothing to fill here.');
  });

  it('says which colors could not be cut out', () => {
    const why = 'The parts would not have been what you chose, so nothing was cut. Choose a little more or less and try again.';
    // Named by colour, not by a number: once the parts are made they are numbered again.
    expect(skippedWords([{ index: 2, why, colours: [{ rgb: [230, 120, 30] }] }])).toBe('The orange part could not be cut out, so it stays with the rest: The parts would not have been what you chose.');
    expect(skippedWords([{ index: 0, why, colours: [{ rgb: [20, 20, 20] }] }, { index: 3, why: 'It is too thin.' }])).toBe('The black part could not be cut out, so it stays with the rest: The parts would not have been what you chose. One color could not be cut out, so it stays with the rest: It is too thin.');
  });

  it('names colors as people say them', () => {
    const names = [[220, 40, 40], [230, 120, 30], [240, 220, 40], [40, 200, 60], [40, 90, 220], [120, 60, 200], [240, 120, 180], [110, 70, 30], [10, 10, 10], [128, 128, 128], [250, 250, 250], [40, 190, 200]].map(colourName);
    expect(names).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'black', 'gray', 'white', 'turquoise']);
  });

  it('says what the grouping by color did', () => {
    expect(groupWords(undefined)).toBe('');
    expect(groupWords({ nested: 0, merged: 0, whole: 0 })).toBe('');
    expect(groupWords({ nested: 4, merged: 1, whole: 2 })).toBe(' 2 small things of several colors, such as the eyes, are not split by their colors: they come off together as one part, each whole. One patch is too small to be a part and goes with the color around it.');
  });

  it('says which colors went with another to stay within the part limit', () => {
    const white = [250, 250, 250], yellow = [240, 220, 40], pink = [220, 40, 170], blue = [40, 90, 220], red = [220, 40, 40], dark = [180, 20, 20];
    expect(groupWords({ nested: 0, merged: 0, whole: 0, limited: [] })).toBe('');
    expect(groupWords({ nested: 0, merged: 0, whole: 0, limited: [{ from: white, to: yellow }] })).toBe(' To stay within the part limit, the white goes with the yellow part. Raise the part limit to keep it apart.');
    expect(groupWords({ nested: 0, merged: 0, whole: 0, limited: [{ from: white, to: yellow }, { from: pink, to: blue, body: true }, { from: dark, to: red }] }))
      .toBe(' To stay within the part limit, the white goes with the yellow part, the pink stays on the body and one shade of red goes with the other red part. Raise the part limit to keep them apart.');
    expect(groupWords({ nested: 0, merged: 1, whole: 1, limited: [{ from: pink, to: blue, body: true }] }))
      .toBe(' One small thing of several colors, such as an eye, is not split by its colors: it comes off whole. One patch is too small to be a part and goes with the color around it. To stay within the part limit, the pink stays on the body. Raise the part limit to keep it apart.');
  });
});

describe('the review of a split by color', () => {
  it('makes one part of each color but the body, joins and leaves on the body as asked', () => {
    expect(unitsOf(4)).toEqual([{ members: [1], left: false }, { members: [2], left: false }, { members: [3], left: false }]);
    expect(unitsOf(5, { leave: [4], joins: [[3, 1]] })).toEqual([{ members: [1, 3], left: false }, { members: [2], left: false }, { members: [4], left: true }]);
    // One colour of a joined part left on the body takes the part with it.
    expect(unitsOf(4, { leave: [3], joins: [[1, 3]] })).toEqual([{ members: [1, 3], left: true }, { members: [2], left: false }]);
    expect(unitsOf(1)).toEqual([]);
  });

  it('names a color that could not be cut out as it was listed, also after colors were joined or left on the body', () => {
    // Blue is the body; then red, green, black, and the eyes (shown white).
    const groups = [{ rgb: [40, 90, 220] }, { rgb: [220, 40, 40] }, { rgb: [40, 200, 60] }, { rgb: [10, 10, 10] }, { rgb: [250, 250, 250], whole: true }];
    const say = (index: number, plan?: { leave: number[]; joins: number[][] }) => skippedWords([{ index, why: 'It is too thin.', colours: cutUnits(groups, plan)[index]?.colours }]);
    expect(say(1)).toBe('The green part could not be cut out, so it stays with the rest: It is too thin.');
    // Red left on the body: the first that is cut is green now. Before, a part was 'One colour' as soon as anything was left or joined.
    expect(say(0, { leave: [1], joins: [] })).toBe('The green part could not be cut out, so it stays with the rest: It is too thin.');
    expect(say(1, { leave: [1], joins: [] })).toBe('The black part could not be cut out, so it stays with the rest: It is too thin.');
    // Joined: all its colours are named, and the small things of several colours as that.
    expect(say(0, { leave: [], joins: [[1, 3]] })).toBe('The joined part (red and black) could not be cut out, so it stays with the rest: It is too thin.');
    expect(say(1, { leave: [2], joins: [[1, 3]] })).toBe('The part of small things of several colors could not be cut out, so it stays with the rest: It is too thin.');
    expect(say(1, { leave: [], joins: [[2, 4]] })).toBe('The joined part (green and the small things of several colors) could not be cut out, so it stays with the rest: It is too thin.');
    expect(cutUnits(groups, { leave: [2], joins: [[1, 3]] }).map((u) => u.members)).toEqual([[1, 3], [4]]);
  });
});

it('holds a part by its own connector on what it was cut out of, and on nothing that came off before or was cut out of it', () => {
  // A flower off first, then the hair with a peg, then a ribbon out of the hair; the body was made smooth since.
  const flower = { key: '0.1' }, sits = { as: '0.2.1', from: '0.2' }, hair = { key: '0.2.1', sits }, body = { key: '0.2.2.1' }, ribbon = { key: '0.2.1.1' }, rest = { key: '0.2.1.2', sits };
  expect(ownSeats([flower, hair, body])).toEqual([['0.2.1', '0.2.2.1']]);
  expect(ownSeats([flower, ribbon, rest, body])).toEqual([['0.2.1.2', '0.2.2.1']]);
  expect(ownSeats([flower, body])).toEqual([]);
});

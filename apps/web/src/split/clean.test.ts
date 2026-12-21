import { describe, expect, it } from 'vitest';
import { cleanWords, colourName, connectorLine, groupWords, skippedWords } from './clean';
import type { PartClean } from './worker';

const plug: PartClean = { filled: true, connectors: [{ kind: 'plug', areaMm2: 200, depthMm: 5, holeMm: 5.4, share: 0.8 }], why: null, supportMm3: 0.2 };
const bars: PartClean = { filled: false, connectors: [{ kind: 'bars', areaMm2: 20, depthMm: 2, holeMm: 2.4, share: 0.3 }, { kind: 'bars', areaMm2: 20, depthMm: 2, holeMm: 2.4, share: 0.3 }], why: null, supportMm3: 21 };

describe('words for a clean split', () => {
  it('says what each part got, and how much support it needs', () => {
    expect(connectorLine(plug)).toBe('Plug · needs next to no support, under 0.01 cm³');
    expect(connectorLine({ ...plug, supportMm3: 0 })).toBe('Plug · stands on it with no support');
    expect(connectorLine({ ...plug, supportMm3: null })).toBe('Plug · support not estimated');
    expect(connectorLine(bars)).toBe('Rectangles · needs about 0.02 cm³ of support');
    expect(connectorLine({ ...bars, supportMm3: 3 })).toBe('Rectangles · needs next to no support, under 0.01 cm³');
    expect(connectorLine({ filled: false, connectors: [], why: 'no-room', supportMm3: null })).toBe('No connector: no room behind it');
    expect(connectorLine({ filled: false, connectors: [], why: 'held', supportMm3: null })).toBe('No connector: held from all around');
    // A flat seat is said after the rest, and only when one was made.
    expect(connectorLine({ ...plug, supportMm3: 0, seat: true })).toBe('Plug · stands on it with no support · flat seat');
    expect(connectorLine({ ...plug, supportMm3: 0, seat: false })).toBe('Plug · stands on it with no support');
    expect(connectorLine({ filled: false, connectors: [], why: 'no-room', supportMm3: 4, seat: true })).toBe('No connector: no room behind it · flat seat to lie on');
  });
  it('tells what happened after the split', () => {
    expect(cleanWords([plug], true, true, 0, null)).toBe('Split off. The hidden sides are filled and the object got a plug to stand on.');
    expect(cleanWords([{ ...plug, filled: false }], true, true, 1, null)).toBe('Split off. The object got a plug to stand on. One object lies in the surface, so it was left as cut.');
    expect(cleanWords([plug, bars], true, true, 0, null)).toBe('Split off. The hidden sides are filled and both objects got a connector to stand on.');
    expect(cleanWords([plug], true, false, 0, null)).toBe('Split off. The hidden sides are filled.');
    // An object in the surface that got a flat seat is not called left as cut; one beside it that got none still is.
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 1, null, 1)).toBe('Split off. The object got a plug to stand on. It lies in the surface, so it got a flat seat to lie on.');
    // Seats are counted as the objects in the surface are: each piece by itself. Two patches of one colour are one part, and two objects.
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 2, null, 2)).toBe('Split off. The object got a plug to stand on. 2 objects lie in the surface, so they got a flat seat to lie on.');
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 2, null, 1)).toBe('Split off. The object got a plug to stand on. One object lies in the surface, so it got a flat seat to lie on. One object lies in the surface, so it was left as cut.');
    // Never more seats said than there are, and none without the count of them.
    expect(cleanWords([{ ...plug, filled: false, seat: true }], true, true, 1, null)).toBe('Split off. The object got a plug to stand on. One object lies in the surface, so it was left as cut.');
    expect(cleanWords([{ ...plug, filled: false, seat: true }, { ...bars, seat: true }, bars], true, true, 3, null, 2)).toBe('Split off. All 3 objects got a connector to stand on. 2 objects lie in the surface, so they got a flat seat to lie on. One object lies in the surface, so it was left as cut.');
    expect(cleanWords([{ filled: false, connectors: [], why: 'small', supportMm3: null }], true, true, 0, null)).toBe('Split off. The object got no connector: too small for one.');
    expect(cleanWords([plug], true, true, 0, 'There is nothing to fill here.')).toBe('Split off, but it could not be filled and connected: There is nothing to fill here.');
  });

  it('says which colours could not be cut out', () => {
    const why = 'The parts would not have been what you chose, so nothing was cut. Choose a little more or less and try again.';
    // Named by colour, not by a number: once the parts are made they are numbered again.
    expect(skippedWords([{ index: 2, why, rgb: [230, 120, 30] }])).toBe('The orange part could not be cut out, so it stays with the rest: The parts would not have been what you chose.');
    expect(skippedWords([{ index: 0, why, rgb: [20, 20, 20] }, { index: 3, why: 'It is too thin.' }])).toBe('The black part could not be cut out, so it stays with the rest: The parts would not have been what you chose. One colour could not be cut out, so it stays with the rest: It is too thin.');
  });

  it('names colours as people say them', () => {
    const names = [[220, 40, 40], [230, 120, 30], [240, 220, 40], [40, 200, 60], [40, 90, 220], [120, 60, 200], [240, 120, 180], [110, 70, 30], [10, 10, 10], [128, 128, 128], [250, 250, 250], [40, 190, 200]].map(colourName);
    expect(names).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'black', 'grey', 'white', 'turquoise']);
  });

  it('says what the grouping by colour did', () => {
    expect(groupWords(undefined)).toBe('');
    expect(groupWords({ nested: 0, merged: 0, ignored: 0 })).toBe('');
    expect(groupWords({ nested: 4, merged: 1, ignored: 2 })).toBe(' 2 small things of several colours, such as an eye, are not split and stay with the rest. One patch is too small to be a part and goes with the colour around it.');
  });
});

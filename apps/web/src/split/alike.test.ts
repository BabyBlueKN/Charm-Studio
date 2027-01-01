import { describe, expect, it } from 'vitest';
import { alikeOf, byPlace } from './alike';

const box = (mm: number) => ({ min: [0, 0, 0] as [number, number, number], max: [mm, mm / 2, mm / 3] as [number, number, number] });
const item = (id: string, name: string, more = {}) => ({ id, name, kind: 'colour' as const, given: name, ...more });
const flowers = [item('a', 'Yellow, left'), item('hair', 'Hair'), item('b', 'Yellow, left 2'), item('c', 'Yellow, top')];
const boxes = { a: box(9), b: box(13), c: box(8), hair: box(60), dress: box(80), e: box(9), f: box(9) };

describe('parts of a plan that look alike', () => {
  it('get one line from three on, wherever they are in the list', () => {
    expect(alikeOf(flowers, boxes)).toEqual([{ name: 'Yellow, 3 pieces', at: [0, 2, 3] }]);
    expect(alikeOf(flowers.slice(0, 3), boxes)).toEqual([]);
  });
  it('leave out what is much larger, another color, and what has a name of its own', () => {
    expect(alikeOf([...flowers, item('dress', 'Yellow, front')], boxes)[0]!.at).toEqual([0, 2, 3]);
    expect(alikeOf([...flowers.slice(0, 3), item('e', 'Pink, top'), item('f', 'Left eye')], boxes)).toEqual([]);
    expect(alikeOf([...flowers.slice(0, 3), item('c', 'Yellow, top', { given: 'Yellow, right' })], boxes)).toEqual([]);
  });
  it('leave out what a person changed or locked, what may come out rough, and what has no skin of its own', () => {
    for (const more of [{ locked: true }, { own: true }, { drawn: { points: [], groove: false } }]) expect(alikeOf([...flowers.slice(0, 3), item('c', 'Yellow, top', more)], boxes)).toEqual([]);
    expect(alikeOf(flowers, boxes, (k) => k === 3)).toEqual([]);
    expect(alikeOf(flowers, { ...boxes, b: null })).toEqual([]);
    // Not measured yet: the line is there from the start.
    expect(alikeOf(flowers, {})[0]!.at).toEqual([0, 2, 3]);
  });
});

it('a part called after its color and place has no name to look for, one with a name has', () => {
  for (const n of ['Yellow, left', 'Yellow, left 3', 'Pink, back 12']) expect(byPlace(n)).toBe(true);
  for (const n of ['Head', 'Body', 'Left arm', 'Yellow bow', 'Hair, left']) expect(byPlace(n)).toBe(false);
});

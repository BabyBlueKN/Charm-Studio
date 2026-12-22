import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@charm-studio/core';
import { added, inserted, lastRemoved, LEAST_LOOP, moved, NO_HISTORY, recorded, redone, removed, same, shut, undone, type DotHistory, type DotLoop } from './dotEdit';

const P = (x: number): Vec3 => [x, 0, 0];
const start: DotLoop = { part: null, points: [], closed: false };
const three = (): DotLoop => added(added(added(start, 'a', P(1)), 'a', P(2)), 'a', P(3));

describe('editing the dots of Draw dots', () => {
  it('adds, moves, puts one in between and takes one away, without changing the dots it was given', () => {
    const l = three(), before = l.points.map((p) => [...p]);
    expect(l).toMatchObject({ part: 'a', closed: false });
    expect(moved(l, 1, P(9)).points).toEqual([P(1), P(9), P(3)]);
    expect(inserted(l, 0, P(1.5)).points).toEqual([P(1), P(1.5), P(2), P(3)]);
    expect(removed(l, 0).points).toEqual([P(2), P(3)]);
    expect(l.points).toEqual(before);
  });

  it('puts a dot on the closing line of a loop after the last dot', () => {
    const loop = shut(three())!;
    expect(inserted(loop, 2, P(0.5))).toEqual({ part: 'a', points: [P(1), P(2), P(3), P(0.5)], closed: true });
  });

  it('a closed loop stays closed while it has enough dots, and opens when it has too few', () => {
    const loop = shut(added(three(), 'a', P(4)))!;
    expect(removed(loop, 1)).toMatchObject({ closed: true, points: [P(1), P(3), P(4)] });
    expect(removed(removed(loop, 1), 0)).toMatchObject({ closed: false, points: [P(3), P(4)] });
    expect(shut(added(start, 'a', P(1)))).toBeNull();
    expect(LEAST_LOOP).toBe(3);
  });

  it('takes the last dot away as before: a closed loop is opened first', () => {
    const loop = shut(three())!;
    expect(lastRemoved(loop)).toEqual({ ...loop, closed: false });
    expect(lastRemoved(three()).points).toEqual([P(1), P(2)]);
    expect(removed(added(start, 'a', P(1)), 0)).toEqual({ part: null, points: [], closed: false });
  });

  it('leaves the dots as they are for a dot that is not there', () => {
    const l = three();
    expect(moved(l, 5, P(0))).toBe(l);
    expect(inserted(l, -1, P(0))).toBe(l);
    expect(removed(l, 3)).toBe(l);
  });

  it('takes each edit back and makes it again, one step at a time', () => {
    let h: DotHistory = NO_HISTORY, now = start;
    const edit = (next: DotLoop) => { h = recorded(h, now); now = next; };
    edit(three());
    edit(moved(now, 1, P(8)));
    edit(inserted(now, 1, P(8.5)));
    edit(shut(now)!);
    edit(removed(now, 0));
    const seen: DotLoop[] = [now];
    for (let r = undone(h, now); r; r = undone(h, now)) { ({ history: h, dots: now } = r); seen.push(now); }
    expect(seen.map((l) => l.points.length)).toEqual([3, 4, 4, 3, 3, 0]);
    expect(seen[1]!.closed).toBe(true);
    expect(seen[3]!.points).toEqual([P(1), P(8), P(3)]);
    expect(now).toEqual(start);
    for (let r = redone(h, now); r; r = redone(h, now)) ({ history: h, dots: now } = r);
    expect(same(now, seen[0]!)).toBe(true);
    expect(h.future).toEqual([]);
  });

  it('a new edit after a step back cannot be undone into what was taken back', () => {
    let h = recorded(NO_HISTORY, start), now = three();
    const r = undone(h, now)!;
    ({ history: h, dots: now } = r);
    expect(h.future).toHaveLength(1);
    h = recorded(h, now);
    expect(h.future).toEqual([]);
    expect(redone(h, now)).toBeNull();
  });

  it('keeps no more steps than it may', () => {
    let h = NO_HISTORY;
    for (let i = 0; i < 12; i++) h = recorded(h, added(start, 'a', P(i)), 5);
    expect(h.past.map((l) => l.points[0]![0])).toEqual([7, 8, 9, 10, 11]);
  });
});

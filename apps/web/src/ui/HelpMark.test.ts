import { describe, expect, it } from 'vitest';
import { placeHelp } from './HelpMark';

const mark = (left: number, top: number) => ({ left, top, right: left + 32, bottom: top + 32 });
const size = { width: 260, height: 90 }, room = { width: 1024, height: 768 };

describe('where the text of a help mark goes', () => {
  it('under the mark, in the middle of it', () => expect(placeHelp(mark(400, 100), size, room)).toEqual({ left: 286, top: 138 }));
  it('over it at the foot of the window', () => expect(placeHelp(mark(400, 720), size, room)).toEqual({ left: 286, top: 624 }));
  it('inside the window at its sides', () => {
    expect(placeHelp(mark(990, 100), size, room).left).toBe(1024 - 260 - 8);
    expect(placeHelp(mark(0, 100), size, room).left).toBe(8);
  });
  it('inside a window with room neither over nor under it', () => expect(placeHelp(mark(10, 40), { width: 260, height: 180 }, { width: 390, height: 200 })).toEqual({ left: 8, top: 12 }));
});

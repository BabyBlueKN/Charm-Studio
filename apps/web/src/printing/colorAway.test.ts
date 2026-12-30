import { describe, expect, it } from 'vitest';
import { awayChoices, awayNumber, awayOf, setAway } from './colorAway';

describe('a color on a plate of its own', () => {
  it('is looked for where the two plates then share no filament', () => {
    expect(awayChoices([[1, 2], [3, 4], [1, 2]], 3)).toEqual([3]);
    // What both need is changed on both: a plate more, and nothing saved.
    expect(awayChoices([[1, 2], [1, 3]], 3)).toEqual([]);
    expect(awayChoices([[1, 2, 3], [1, 2, 4]], 3)).toEqual([]);
  });
  it('is not for one painted part, or for parts of one color, which have plates of their own anyway', () => {
    expect(awayChoices([[1, 2], [3], [4]], 3)).toEqual([]);
    expect(awayChoices([], 3)).toEqual([]);
  });
  it('moves the fewest parts, names the same two plates once, and tries no more than asked for', () => {
    expect(awayChoices([[1, 2], [1, 3], [4, 5]], 3)).toEqual([4]);
    expect(awayChoices([[1, 2], [3, 4], [5, 6]], 3)).toEqual([1, 3, 5]);
    expect(awayChoices([[1, 2], [3, 4], [5, 6]], 1)).toEqual([1]);
  });
  it('is kept for each model by the filament, and is off once that is not printed any more', () => {
    const red = { productId: 'a', colour: 'Red' }, blue = { productId: 'a', colour: 'Blue' };
    setAway('model 1', blue);
    expect([awayOf('model 1'), awayOf('model 2')]).toEqual([blue, null]);
    expect([awayNumber(awayOf('model 1'), [red, blue]), awayNumber(awayOf('model 1'), [red]), awayNumber(null, [red])]).toEqual([2, 0, 0]);
    setAway('model 1', null);
    expect(awayOf('model 1')).toBeNull();
  });
});

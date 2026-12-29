import { describe, expect, it } from 'vitest';
import { generateDefaults } from '@charm-studio/defaults';
import { dollars, lasted, secondsLeft, spentUsd } from './money';
import { figureIn, shareAt } from './pictures';
import { tallFor, wholeHeight } from './size';
import { drawWishes, readWishes, wishesCheck } from './wishes';

const start = '2026-12-28T10:00:00Z', at = (minutes: number) => Date.parse(start) + 60_000 * minutes;

describe('money', () => {
  it('counts from the start of the computer, and never rounds down', () => {
    expect(spentUsd({ pricePerHour: 0.6, startedAt: start }, at(30))).toBeCloseTo(0.3);
    expect(spentUsd({ pricePerHour: null, startedAt: start }, at(30))).toBeNull();
    expect([0, 0.2, 0.2001, 0.3].map(dollars)).toEqual(['$0.00', '$0.20', '$0.21', '$0.30']);
  });
  it('leaves time to remove the computer before the limit', () => {
    expect(secondsLeft({ pricePerHour: 0.6, startedAt: start }, 0.5, at(20))).toBeCloseTo(30 * 60 - generateDefaults.reserveSeconds);
    expect(secondsLeft({ pricePerHour: 0.6, startedAt: start }, 0.5, at(49))).toBeLessThan(0);
    // Without a price no limit can be kept.
    expect(secondsLeft({ pricePerHour: null, startedAt: start }, 0.5, at(1))).toBeLessThan(0);
  });
  it('says times in words', () => expect([4.4, 60, 312, 3720].map(lasted)).toEqual(['4 s', '1 min', '5 min 12 s', '1 h 2 min']));
});

/** A picture of 40 by 100: a figure from row 20 to row 90 on the ground that is given. */
function picture(ground: (x: number, y: number) => number[]): Uint8ClampedArray {
  const p = new Uint8ClampedArray(4 * 40 * 100);
  for (let y = 0; y < 100; y++) for (let x = 0; x < 40; x++) p.set(x >= 15 && x < 25 && y >= 20 && y < 90 ? [200, 60, 60, 255] : ground(x, y), 4 * (y * 40 + x));
  return p;
}
describe('where the figure stands in a picture', () => {
  it('finds it on a plain ground, on a nearly plain one and on none', () => {
    for (const ground of [() => [250, 250, 250, 255], (x: number) => [240 + (x % 5), 244, 238, 255], () => [0, 0, 0, 0]]) expect(figureIn(picture(ground), 40, 100)).toEqual({ top: 0.2, bottom: 0.9 });
    // A single grain does not make it taller.
    const grain = picture(() => [250, 250, 250, 255]);
    grain.set([0, 0, 0, 255], 4 * (5 * 40 + 20));
    expect(figureIn(grain, 40, 100)?.top).toBe(0.2);
  });
  it('finds none in front of a room, or in an empty picture', () => {
    expect(figureIn(picture((x, y) => [(37 * x + 91 * y) % 256, (53 * y) % 256, 90, 255]), 40, 100)).toBeNull();
    expect(figureIn(new Uint8ClampedArray(4 * 40 * 100).fill(255), 40, 100)).toBeNull();
  });
  it('makes the whole taller when the height ends below the top', () => {
    expect(wholeHeight({ measure: 'height', sizeMm: 90, upTo: shareAt(0.1) })).toBeCloseTo(100);
    expect(wholeHeight({ measure: 'height', sizeMm: 90, upTo: 1 })).toBe(90);
  });
  it('works out the height from a width or a depth, whichever way the file lies, and keeps it below the most', () => {
    const lying = { size: [1, 2, 0.5], up: 'y' as const }, standing = { size: [1, 0.5, 2], up: 'z' as const };
    for (const file of [lying, standing]) {
      expect(tallFor({ measure: 'width', sizeMm: 40, upTo: 1 }, file, 300)).toEqual({ tallMm: 80, capped: false });
      expect(tallFor({ measure: 'depth', sizeMm: 40, upTo: 1 }, file, 300)).toEqual({ tallMm: 160, capped: false });
      expect(tallFor({ measure: 'height', sizeMm: 40, upTo: 0.8 }, file, 300)).toEqual({ tallMm: 50, capped: false });
      expect(tallFor({ measure: 'depth', sizeMm: 100, upTo: 1 }, file, 300)).toEqual({ tallMm: 300, capped: true });
    }
    expect(tallFor({ measure: 'depth', sizeMm: 40, upTo: 1 }, { size: [1, 2, 0], up: 'y' }, 300)).toBeNull();
  });
});

describe('wishes', () => {
  it('are given as text between quotes, each with its number', () => {
    const text = drawWishes('back', ['white "shoes"', 'no hat'], true);
    expect(text).toContain('1. "white \\"shoes\\""\n2. "no hat"');
    expect(text).toContain('new-back.png');
    expect(wishesCheck(['front', 'back'], ['no hat'])).toContain('front as it was, front as it is now; back as it was');
  });
  it('count as done only when the answer has the form that was asked for', () => {
    expect(readWishes('{"fits":["front","left"],"done":[true,"yes"],"unsure":["the back"]}', ['front', 'back'], 2)).toEqual({ fits: ['front'], done: [true, false], unsure: ['the back'] });
    for (const bad of ['', 'done', '{"fits":["front"],"done":[true],"unsure":[]}', '{"fits":"front","done":[true,true],"unsure":[]}']) expect(readWishes(bad, ['front'], 2)).toBeNull();
  });
});

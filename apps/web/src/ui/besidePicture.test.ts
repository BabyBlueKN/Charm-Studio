import { expect, it } from 'vitest';
import { besidePicture, freeSides } from './besidePicture';

const room = { left: 4, top: 4, right: 1200, bottom: 800, over: [] };

it('the sliders go beside the picture, on the side of the piece', () => {
  const whole = { left: 400, right: 800, top: 100, bottom: 700 };
  expect(besidePicture(room, whole, 500, 300)).toEqual([400 - 24 - 135, 262]);
  expect(besidePicture(room, whole, 700, 300)).toEqual([800 + 24 + 135, 262]);
});

it('they take the other side when that one is full, and neither when the picture fills the view', () => {
  expect(besidePicture(room, { left: 200, right: 800, top: 100, bottom: 700 }, 300, 300)).toEqual([959, 262]);
  expect(besidePicture(room, { left: 100, right: 1100, top: 0, bottom: 800 }, 300, 300)).toBeNull();
});

it('a size goes to the side away from a neighbour', () => {
  const box = (x0: number, x1: number, y0 = 0, y1 = 5) => ({ min: [x0, y0, 0] as [number, number, number], max: [x1, y1, 0] as [number, number, number] });
  expect(freeSides(box(0, 5), [box(10, 15)])).toEqual([false, true]);
  expect(freeSides(box(10, 15), [box(0, 5)])).toEqual([false, false]);
  expect(freeSides(box(0, 5), [box(0, 5, -8, -4)])).toEqual([true, false]);
  expect(freeSides(box(0, 5), [])).toEqual([false, false]);
});

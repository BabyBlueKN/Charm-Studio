import { describe, expect, it } from 'vitest';
import { colourGap, dimensionLines, shares, slideLabel } from '../src/index';

describe('the ground between two pieces', () => {
  it('is shared out from the widest step to the narrowest', () => {
    expect(shares(0.8)).toEqual([0.8, expect.closeTo(0.6, 9), 0.4, 0.2]);
    expect(shares(0.5, 2)).toEqual([0.5, 0.25]);
  });
});

describe('colourGap', () => {
  it('is 100 from black to white, 0 for the same and small for two blues', () => {
    expect(colourGap('#000000', '#ffffff')).toBeCloseTo(100, 0);
    expect(colourGap('#3157e0', '#3157e0')).toBe(0);
    expect(colourGap('#4f8cff', '#3157e0')).toBeLessThan(40);
    expect(colourGap('#f3c623', '#3157e0')).toBeGreaterThan(100);
  });
});

describe('slideLabel', () => {
  const view: [number, number] = [800, 600], size: [number, number] = [60, 20];
  it('takes the middle of the line when that is free', () => {
    expect(slideLabel([100, 300], [500, 300], size, view, [])).toEqual([300, 300]);
  });
  it('slides along the line, clear of a box over its middle', () => {
    const at = slideLabel([100, 300], [500, 300], size, view, [{ left: 250, right: 350, top: 250, bottom: 350 }])!;
    expect(at[1]).toBe(300);
    expect(Math.abs(at[0] - 300)).toBeGreaterThan(80);
  });
  it('stays in view when only one end of the line is', () => {
    const at = slideLabel([600, 300], [1400, 300], size, view, [])!;
    expect(at[0]).toBeLessThanOrEqual(768);
  });
  it('goes beside a line that is too short, off the piece', () => {
    const shape = { left: 290, right: 310, top: 270, bottom: 310 };
    const at = slideLabel([290, 315], [310, 315], size, view, [], shape)!;
    expect(at[1] - 10).toBeGreaterThanOrEqual(310);
  });
  it('rather covers the piece than what floats over the view, and is gone out of view', () => {
    const all = { left: 0, right: 800, top: 0, bottom: 600 };
    expect(slideLabel([290, 300], [310, 300], size, view, [], all)).toEqual([300, 300]);
    expect(slideLabel([2000, 300], [2100, 300], size, view, [])).toBeNull();
  });
});

it('a flat box has a width and a height and no third line', () => {
  expect(dimensionLines({ min: [0, 0, 7], max: [6, 4, 7] }).labels.map((l) => [l.axis, l.value])).toEqual([[0, 6], [1, 4]]);
});

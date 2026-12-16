/** Sharp corners of thick shapes are told apart from strokes that really are thin. */
import { describe, expect, it } from 'vitest';
import { cornerTips, normalize, rect, thinParts, type Region } from '../src/index';

const W = 0.5;
const poly = (...p: [number, number][]): Region => ({ outer: p, holes: [] });
const tipsOf = (rs: Region[]) => {
  const thin = thinParts(rs, W);
  return { thin: thin.length, tips: cornerTips(rs, thin, W).length };
};

describe('cornerTips', () => {
  it('a 60° corner of a thick triangle is only a tip', () => {
    expect(tipsOf([poly([0, 0], [6, 0], [3, 5.196])])).toEqual({ thin: 1, tips: 1 }); // the three tips hang together by slivers
  });
  it('a short hairline across a ring is found although the ring is one piece', () => {
    const ring: Region = { outer: rect(0, 0, 8, 8).outer, holes: [[[2, 2], [2, 6], [6, 6], [6, 2]]] };
    // The bar crosses a 0.8 mm gap between two thick arms of the same letter.
    expect(tipsOf(normalize([ring, rect(1.9, 3, 3.6, 5), rect(4.4, 3, 6.1, 5), rect(3.5, 3.9, 4.5, 4.2)]))).toEqual({ thin: 1, tips: 0 });
  });
  it('a long needle is a thin part', () => {
    expect(tipsOf([poly([0, 0], [3, 0], [1.5, 20])])).toEqual({ thin: 1, tips: 0 });
  });
  it('a short hairline between two thick parts is a thin part', () => {
    expect(tipsOf(normalize([rect(0, 0, 4, 4), rect(3.9, 1.8, 4.7, 2.1), rect(4.6, 0, 8, 4)]))).toEqual({ thin: 1, tips: 0 });
  });
  it('a thin tail on a thick part, and a stroke thin all over, are thin parts', () => {
    expect(tipsOf(normalize([rect(0, 0, 4, 4), rect(3.9, 1.8, 5.5, 2.1)]))).toEqual({ thin: 1, tips: 0 });
    expect(tipsOf([rect(0, 0, 20, 0.35)])).toEqual({ thin: 1, tips: 0 });
  });
});

/** Sharp corners of thick shapes are told apart from strokes that really are thin. */
import { describe, expect, it } from 'vitest';
import { analyzeWidths, cornerTips, crowdedGaps, difference, narrowGaps, normalize, rect, thinParts, type Region } from '../src/index';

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

describe('gaps between lines', () => {
  const G = 0.4;
  it('two bars too close together, a channel and a pinhole count', () => {
    expect(crowdedGaps([rect(0, 0, 4, 4), rect(4.2, 0, 8, 4)], G)).toHaveLength(1);
    expect(crowdedGaps(difference([rect(0, 0, 8, 4)], [rect(3.9, 1, 4.1, 5)]), G)).toHaveLength(1);
    expect(crowdedGaps([{ outer: rect(0, 0, 4, 4).outer, holes: [[[1.9, 1.9], [1.9, 2.1], [2.1, 2.1], [2.1, 1.9]]] }], G)).toHaveLength(1);
  });
  it('the end of a sharp notch does not, though the plain check finds it', () => {
    const notched = [poly([0, 0], [8, 0], [8, 6], [4, 1], [0, 6])];
    expect(narrowGaps(notched, G).length).toBeGreaterThan(0);
    expect(crowdedGaps(notched, G)).toEqual([]);
  });
  it('the note about close lines counts only gaps between lines, so a heart does not get one', () => {
    const heart = poly([0, 0], [8, 0], [8, 8], [4, 3], [0, 8]), bars = [rect(20, 0, 24, 4), rect(24.2, 0, 28, 4)];
    const check = (rs: Region[]) => analyzeWidths(rs, { minFeatureWidthMm: W, minGapMm: G }), note = (rs: Region[]) => check(rs).issues.filter((i) => i.code === 'narrow-gap').map((i) => i.message);
    expect(check([heart]).narrowGaps).toHaveLength(1);
    expect(note([heart])).toEqual([]);
    expect(note([heart, ...bars])).toEqual([expect.stringMatching(/^1 gap is narrower than 0\.4 mm/)]);
  });
  it('a long narrow notch does', () => {
    expect(crowdedGaps([poly([0, 0], [8, 0], [8, 8], [4.3, 8], [4, 1], [3.7, 8], [0, 8])], G)).toHaveLength(1);
  });
});

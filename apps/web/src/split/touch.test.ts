/** Colours touched up by hand (CX-66), as a step of a design. */
import { describe, expect, it } from 'vitest';
import { readRecipe, touchSizes, uncutSteps, type CutStep } from './recipe';

const read = (...cuts: unknown[]) => readRecipe({ version: 1, tallMm: 100, turns: 0, names: {}, cuts: structuredClone(cuts) });
const click = { lines: [[[1, 2, 3]]] }, stroke = { lines: [[[1, 2, 3], [2, 2, 3]], [[9, 2, 3]]], radiusMm: 2, eye: [0, -200, 10], to: 12 }, stripe = { ...click, fill: 0.03, to: 4 }, thin = { ...stripe, fill: 0.02, fine: 0.5 }, inside = { ...stroke, fill: 0.02, fine: 0.5, stay: 0.15 };
const touch = { part: '0', touch: { marks: [click, stroke, stripe, thin, inside], sizes: touchSizes() } } as unknown as CutStep, cut = { part: '0.2', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null };

describe('the step in a recipe', () => {
  it('is read back as it was, and leaves the model whole', () => {
    expect(read(touch, cut)?.cuts).toEqual([touch, cut]);
    expect(uncutSteps([touch])).toBe(true);
  });
  it('is refused when it is damaged', () => {
    const { marks, sizes } = (touch as { touch: { marks: object[]; sizes: object } }).touch;
    for (const bad of [null, {}, { marks: [], sizes }, { marks }, { marks, sizes: {} }, { marks: [{ lines: [] }], sizes }, { marks: [{ lines: [[]] }], sizes }, { marks: [{ lines: [[[1, 2]]] }], sizes }, { marks: [{ ...stroke, radiusMm: 0 }], sizes }, { marks: [{ ...stroke, fill: 0.02 }], sizes }, { marks: [{ ...inside, stay: 2 }], sizes }, { marks: [{ ...inside, fill: undefined }], sizes }, { marks: [{ ...click, fine: 0.5 }], sizes }, { marks: [{ ...thin, fine: 0 }], sizes }, { marks: [{ ...click, stay: 0.15 }], sizes }, { marks: [{ ...thin, turns: true }], sizes }, { marks: [{ ...stroke, eye: 'here' }], sizes }, { marks: [{ ...click, to: -1 }], sizes }, { marks: [{ ...click, to: 0.5 }], sizes }, { marks: [{ ...click, fill: 0 }], sizes }, { marks: [{ ...stroke, fill: 0.03 }], sizes }])
      expect(read({ part: '0', touch: bad }), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
  });
});

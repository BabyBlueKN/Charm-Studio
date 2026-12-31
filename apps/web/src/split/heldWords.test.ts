import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { howHeld, type PartSize } from '@charm-studio/mesh/howHeld';
import { heldOtherwise, whyHeld } from './heldWords';
import { CLEANUP, heightLikely, madeAnew, type CutStep } from './recipe';

const len = (mm: number, digits = 1): string => `${+mm.toFixed(digits)} mm`;
const joint = (size: PartSize, more: object = {}): Parameters<typeof whyHeld>[0] => ({ between: ['0.1', '0.2'], pegs: 0, why: null, size: { ...size, ...howHeld(size, splitterDefaults.heldBy), key: '0.1' }, ...more });
const flower: PartSize = { footMm2: 65, acrossMm: 12, highMm: 4, mm3: 175, share: 0.004 }, large: PartSize = { footMm2: 7300, acrossMm: 120, highMm: 40, mm3: 175000, share: 0.004 };

describe('why a part is held as it is', () => {
  it('says the size, the weight and what follows from them', () => {
    expect(whyHeld(joint(flower, { why: 'small' }), len)).toBe('12 mm wide, light: flat and glued.');
    expect(whyHeld(joint(flower, { why: 'seated' }), len, 'taper')).toBe('12 mm wide, light: small enough to glue, and it has a side of its own that slides in.');
    expect(whyHeld(joint(flower, { why: 'seated' }), len, 'ball')).toBe('12 mm wide, light: small enough to glue, and it has a ball in a hollow of its own.');
    expect(whyHeld(joint(large, { built: { kind: 'peg', count: 1 } }), len)).toBe('120 mm wide, 220 g: too wide for glue alone, so it has a peg.');
    expect(whyHeld(joint(large, { why: 'no-room' }), len)).toBe('120 mm wide, 220 g: too wide for glue alone, but it has no connector of its own here.');
    expect(whyHeld(joint(large, { why: 'plain' }), len)).toBe('120 mm wide, 220 g: a flat face, glued. Holes for loose pegs can be added.');
    expect(whyHeld({ ...joint(flower), size: undefined } as never, len)).toBeNull();
  });
  it('names the parts that another height holds in another way, and leaves out what was chosen by hand', () => {
    expect(heldOtherwise([joint(flower)], 1.2)).toEqual([]);
    expect(heldOtherwise([joint(flower)], 10)).toEqual([{ part: '0.1', flat: false }]);
    expect(heldOtherwise([joint(large)], 0.1)).toEqual([{ part: '0.1', flat: true }]);
    expect(heldOtherwise([joint(flower)], 10, () => true)).toEqual([]);
  });
});
describe('the height comes first', () => {
  it('asks when the file cannot be right or is only a guess', () => {
    const file = (tall: number, unitMm: number): boolean => heightLikely({ size: [tall / 2, tall / 2, tall], up: 'z', unitMm });
    expect([file(100, 1), file(0.1, 1000), file(2, 1000), file(1.9, 1000), file(100, 1000), file(800, 1), file(5, 1)]).toEqual([true, true, false, false, false, false, false]);
  });
  it('makes cuts anew, with connectors chosen again, or says that it cannot', () => {
    const cuts: CutStep[] = [
      { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: 18, end: { normal: [0, 1, 0], point: [0, 3, 1] }, made: [1, 2] },
      { part: '0.2', plane: { normal: [0, 0, 1], point: [1, 2, 3] }, at: null, seams: 18 },
    ];
    expect(madeAnew(cuts)).toEqual([
      { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP, end: { normal: [0, 1, 0], point: [0, 3, 1] } },
      { part: '0.2', plane: { normal: [0, 0, 1], point: [1, 2, 3] }, at: null },
    ]);
    expect(madeAnew([...cuts, { part: '0.1', repair: { places: [0], aroundMm: 2, fit: false } }])).toBeNull();
  });
});

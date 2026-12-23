import { describe, expect, it } from 'vitest';
import { layVerdict, layWords, touchWords } from './layWords';

const needs = (supportMm3: number, skinTouchedMm2: number, hiddenMm2 = 0) => ({ supportMm3, skinTouchedMm2, touchedMm2: skinTouchedMm2 + hiddenMm2 });

describe('what support does to a part, in words', () => {
  it('tells what shows from what is hidden', () => {
    expect(touchWords(needs(104_000, 4, 3700))).toBe('Support only touches faces that are hidden when the parts are together.');
    expect(touchWords(needs(6900, 860, 5))).toBe('Support touches 8.6 cm² of the surface that shows.');
    expect(touchWords(needs(8300, 63, 512))).toBe('Support touches 0.6 cm² of the surface that shows, and 5.1 cm² that is hidden when the parts are together.');
    expect(touchWords(needs(20, 3, 2))).toBeNull();
  });
  it('says why a part is turned when that takes more support', () => {
    expect(layWords(needs(15_100, 741, 251), needs(104_000, 40, 3700), true, false)).toBe('Turned so that support keeps off what shows: 104 cm³ of it, mostly hidden, instead of 15 cm³.');
    expect(layWords(needs(15_100, 741), needs(300, 0), true, false)).toBe('Turned: 0.3 cm³ of support instead of 15 cm³.');
    expect(layWords(needs(15_100, 741), needs(104_000, 40), true, true)).toBe('Stays as it stands, 15 cm³ of support. Turned it would be 104 cm³ of support, touching 0.4 cm² instead of 7.4 cm² that shows.');
    expect(layWords(needs(10, 0), needs(10, 0), false, false)).toBe('Stays as it stands, hardly any support.');
  });
  it('sums it up for all parts', () => {
    expect(layVerdict(needs(19_000, 1200), needs(20, 0))).toBe('Now hardly any support instead of 19 cm³. It leaves no marks where they show.');
    expect(layVerdict(needs(30_000, 2000), needs(113_000, 420, 4000))).toBe('113 cm³ of support, put where it is hidden. It touches 4.2 cm² that shows instead of 20 cm².');
    expect(layVerdict(needs(3000, 300), needs(3000, 300))).toBe('About 3.0 cm³ of support. No other way does much better. It touches 3.0 cm² that shows.');
    expect(layVerdict(needs(3, 0), needs(3, 0))).toBe('Hardly any support is needed.');
  });
});

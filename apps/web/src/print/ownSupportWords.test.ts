import { describe, expect, it } from 'vitest';
import type { CradleSaid } from '@charm-studio/bambu3mf';
import { lidWords, ribWords } from './ownSupportWords';

const said = (more: Partial<CradleSaid>): CradleSaid => ({ can: true, asked: true, made: null, ...more }) as CradleSaid;
describe('what the page says of thin ribs', () => {
  it('warns first when a part leans and a rib could only touch what shows', () => {
    const words = ribWords(said({ leans: 'shows' }), null);
    expect(words).toMatch(/^It leans, and a rib could only touch a face that shows, so nothing keeps it from tipping\./);
    expect(words).toContain('paint green');
  });
  it('warns when red is painted where the rib would hold', () => {
    expect(ribWords(said({ leans: 'red', red: true }), null)).toMatch(/^It leans, and it is painted red where a rib would keep it from tipping\./);
  });
  it('says nothing of it otherwise', () => {
    expect(ribWords(said({}), null)).not.toContain('tipping');
    expect(ribWords(said({ stay: { nubs: 2, grams: 0.2, footMm2: 40, touchMm2: 0.3 } }), null)).toMatch(/^One thin rib beside it against tipping/);
  });
});

describe('what the page says of the smooth support', () => {
  const lid = { grams: 2.2, minutes: 34, footMm2: 300, hangMm2: 250, heldMm2: 250, leftMm2: 0, lever: 0.4 };
  it('is one line when nothing more has to be known', () => {
    const words = lidWords(said({ lid }));
    expect(words).toMatch(/^Smooth support, made to lift off: /);
    expect(words.split('. ')).toHaveLength(1);
    expect(words).not.toMatch(/slicer|automatic/i);
  });
  it('says what hangs over the part itself, a tall narrow support, layers of other heights and red paint', () => {
    expect(lidWords(said({ lid: { ...lid, leftMm2: 69 } }))).toContain('69 mm² hang over the part itself and have nothing below: lay it another way or cut it.');
    expect(lidWords(said({ lid: { ...lid, leftMm2: 3 } }))).not.toContain('hang over the part itself');
    expect(lidWords(said({ lid: { ...lid, lever: 3 } }))).toContain('tall and narrow');
    expect(lidWords(said({ lid: { ...lid, layers: 'own' } }))).toContain('not one layer everywhere');
    expect(lidWords(said({ lid, red: true }))).toContain('painted it red');
  });
  it('says which kind it is and what the other one would cost', () => {
    expect(lidWords(said({ lid: { ...lid, kind: 'lid', other: { grams: 1.6, minutes: 21 } } }))).toBe('Smooth support, made to lift off: about 2.2 g, 34 min. On thin walls: about 1.6 g, 21 min.');
    expect(lidWords(said({ lid: { ...lid, kind: 'legs', other: { grams: 3.1, minutes: 52 } } }))).toBe('Smooth support on thin walls, made to lift off: about 2.2 g, 34 min. As a closed block: about 3.1 g, 52 min.');
  });
  it('says the time of one that would add hours, that it is left off, and what would still hang over the part itself', () => {
    const words = lidWords(said({ asked: false, lid: { ...lid, minutes: 230, grams: 33, leftMm2: 582, kind: 'lid', offered: true } }));
    expect(words).toBe('Smooth support would add about 33.0 g, 230 min, so it is not made by itself. Tick to use it. 582 mm² hang over the part itself and would still have nothing below.');
    expect(lidWords(said({ asked: false, lid: { ...lid, minutes: 230, kind: 'legs', offered: true } }))).toContain('on thin walls, so it is not made by itself');
  });
  it('says plainly when a part cannot be held, and never offers the support of the slicer', () => {
    const words = lidWords(said({ lid: { ...lid, not: 'no-room' } }));
    expect(words).toBe('Nothing can stand below what hangs here, so it has no support. Lay it another way or cut it.');
    expect(lidWords(said({}))).toBe('');
  });
});

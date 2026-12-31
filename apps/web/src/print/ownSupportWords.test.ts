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
  it('says plainly when a part cannot be held, and never offers the support of the slicer', () => {
    const words = lidWords(said({ lid: { ...lid, not: 'no-room' } }));
    expect(words).toBe('Nothing can stand below what hangs here, so it has no support. Lay it another way or cut it.');
    expect(lidWords(said({}))).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import type { CradleSaid } from '@charm-studio/bambu3mf';
import { ribWords } from './ownSupportWords';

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

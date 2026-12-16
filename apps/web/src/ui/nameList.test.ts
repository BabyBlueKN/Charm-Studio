import { describe, expect, it } from 'vitest';
import { MAX_NAMES, MAX_NAME_LETTERS, readNames } from './nameList';

describe('a list of names', () => {
  it('reads lines, commas, semicolons and tabs, and tidies spaces', () => {
    expect(readNames(' Mia \r\nLeo,Anna;  Mary   Jane\tBé Na\n\n,').names).toEqual(['Mia', 'Leo', 'Anna', 'Mary Jane', 'Bé Na']);
  });
  it('keeps a repeated name once and says so, also when its accents are typed another way', () => {
    expect(readNames('Leo\nMia\nLeo\nLeo\nZoé\nZoé')).toMatchObject({ names: ['Leo', 'Mia', 'Zoé'], repeated: ['Leo', 'Zoé'] });
  });
  it('leaves out names over the limits and reports them', () => {
    const r = readNames([...Array.from({ length: MAX_NAMES + 2 }, (_, i) => `N${i}`), 'x'.repeat(MAX_NAME_LETTERS + 1)].join('\n'));
    expect(r.names).toHaveLength(MAX_NAMES);
    expect(r.tooMany).toBe(2);
    expect(r.tooLong).toHaveLength(1);
  });
});

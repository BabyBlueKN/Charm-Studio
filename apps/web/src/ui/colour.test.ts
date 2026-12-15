import { describe, expect, it } from 'vitest';
import { parseHex } from './colour';

describe('colour codes', () => {
  it('reads the three ways people write one', () => {
    expect(['#E07B24', 'e07b24', ' #e07b24 ', '#0A8'].map(parseHex)).toEqual(['#e07b24', '#e07b24', '#e07b24', '#00aa88']);
  });
  it('refuses everything else', () => {
    for (const t of ['', '#', 'banana', '#12', '#12345', '#1234567', 'rgb(1,2,3)', '#xyzxyz']) expect(parseHex(t), t).toBeNull();
  });
});

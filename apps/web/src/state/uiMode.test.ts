import { describe, expect, it } from 'vitest';
import { parseUiMode, setUiMode, useUiMode } from './uiMode';

describe('simple and full mode', () => {
  it('starts simple, and for anything it does not know', () => {
    expect(parseUiMode(null)).toBe('simple');
    expect(parseUiMode('expert')).toBe('simple');
    expect(parseUiMode('full')).toBe('full');
  });
  it('switches', () => {
    setUiMode('full');
    expect(useUiMode.getState().mode).toBe('full');
    setUiMode('simple');
    expect(useUiMode.getState().mode).toBe('simple');
  });
});

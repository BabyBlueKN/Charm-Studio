import { describe, expect, it } from 'vitest';
import { modeOf, parseAppTab, setAppTab, setUiMode, useUiMode } from './uiMode';

describe('app tabs', () => {
  it('starts on Cookie Cutter, also for anything it does not know', () => {
    expect(parseAppTab(null)).toBe('cookie');
    expect(parseAppTab('expert')).toBe('cookie');
    expect(parseAppTab('sketch')).toBe('sketch');
  });
  it('reads the values stored before there were tabs', () => {
    expect(parseAppTab('simple')).toBe('cookie');
    expect(parseAppTab('full')).toBe('editor');
  });
  it('is simple on Cookie Cutter and Handles only, and switching keeps tab and mode together', () => {
    expect(modeOf('sketch')).toBe('full');
    expect(modeOf('handles')).toBe('simple');
    setAppTab('editor');
    expect(useUiMode.getState()).toEqual({ tab: 'editor', mode: 'full' });
    setUiMode('simple');
    expect(useUiMode.getState()).toEqual({ tab: 'cookie', mode: 'simple' });
  });
});

import { describe, expect, it } from 'vitest';
import { modeOf, parseAppTab, setAppTab, setUiMode, useUiMode, workspaceOf } from './uiMode';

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
    expect(useUiMode.getState()).toEqual({ tab: 'editor', mode: 'full', from: 'editor' });
    setUiMode('simple');
    expect(useUiMode.getState()).toEqual({ tab: 'cookie', mode: 'simple', from: 'cookie' });
  });
  it('shows on Print the work of the tab one comes from', () => {
    setAppTab('splitter');
    setAppTab('print');
    expect(useUiMode.getState()).toEqual({ tab: 'print', mode: 'simple', from: 'splitter' });
    expect(workspaceOf('print')).toBe('splitter');
    setAppTab('editor');
    setAppTab('print');
    expect(workspaceOf('print')).toBe('editor');
    // The Inventory belongs to none, and Print still shows the same work after it.
    setAppTab('inventory');
    expect(useUiMode.getState()).toEqual({ tab: 'inventory', mode: 'simple', from: 'editor' });
    setAppTab('print');
    expect(workspaceOf('print')).toBe('editor');
    // Nor do the Printers.
    setAppTab('printers');
    expect(useUiMode.getState()).toEqual({ tab: 'printers', mode: 'simple', from: 'editor' });
    expect(parseAppTab('printers')).toBe('printers');
  });
});

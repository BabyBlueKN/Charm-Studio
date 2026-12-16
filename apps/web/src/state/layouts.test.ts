import { describe, expect, it, vi } from 'vitest';
import { workspaceDefaults } from '@charm-studio/defaults';
import { BUILT_IN_LAYOUTS, parseLayouts, refuseLayoutName } from './layouts';

describe('saved layouts', () => {
  it('drops broken entries, clamps sizes and never shadows a built-in', () => {
    for (const raw of [null, '', '{', '{}', '"x"', '[null,1,{"name":"A"}]']) expect(parseLayouts(raw)).toEqual([]);
    const [l, ...rest] = parseLayouts(JSON.stringify([
      { name: ' Wide ', arrangement: { view: '2d', leftWidth: 9999, rightOpen: false, theme: 'dark' } },
      { name: 'wide', arrangement: {} },
      { name: 'default', arrangement: {} },
    ]));
    expect(rest).toEqual([]);
    expect(l).toMatchObject({ name: 'Wide', arrangement: { view: '2d', rightOpen: false, leftOpen: true, leftWidth: workspaceDefaults.panelWidthRangePx[1] } });
    expect(l!.arrangement).not.toHaveProperty('theme');
    expect(refuseLayoutName('  ')).toBeTruthy();
    expect(refuseLayoutName('artwork editing')).toBeTruthy();
    expect(refuseLayoutName('Mine')).toBeNull();
  });

  it('saves, applies, replaces and deletes a layout, and survives a reload', async () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
    try {
      vi.resetModules();
      const W = await import('./workspace');
      const L = await import('./layouts');
      W.setPrefs({ view: '2d', rightOpen: false, leftWidth: 300, printOpen: true, theme: 'dark', units: 'in', flatView: true, cubeCorner: 'top-left' });
      expect(L.saveLayout('Default')).toBe(false);
      expect(L.saveLayout('Mine')).toBe(true);
      L.applyLayout(BUILT_IN_LAYOUTS[1]!);
      expect(W.useWorkspace.getState()).toMatchObject({ view: 'split', leftOpen: true, rightOpen: true, leftWidth: workspaceDefaults.leftWidthPx, printOpen: false, theme: 'dark', units: 'in', flatView: true, cubeCorner: 'top-left' });
      vi.resetModules();
      const W2 = await import('./workspace');
      const L2 = await import('./layouts');
      const mine = L2.useLayouts.getState().saved[0]!;
      L2.applyLayout(mine);
      expect(W2.useWorkspace.getState()).toMatchObject({ view: '2d', rightOpen: false, leftWidth: 300, printOpen: true });
      expect(L2.matchesLayout(W2.useWorkspace.getState(), mine)).toBe(true);
      // The folded or open print strip is remembered like the other preferences.
      expect(W2.parsePrefs(data.get(W2.WORKSPACE_STORAGE_KEY)).printOpen).toBe(true);
      W2.setPrefs({ view: '3d' });
      L2.saveLayout('mine');
      expect(L2.useLayouts.getState().saved).toHaveLength(1);
      expect(L2.useLayouts.getState().saved[0]!.arrangement.view).toBe('3d');
      L2.deleteLayout('mine');
      expect(L2.parseLayouts(data.get(L2.LAYOUTS_STORAGE_KEY))).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

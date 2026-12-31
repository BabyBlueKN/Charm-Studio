import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultDetail } from '@charm-studio/render';
import { docStore, useApp } from './app';
import { replaceKeys, useKeyBindings } from './keyBindings';
import { saveLayout, useLayouts } from './layouts';
import { resetRibbon, RIBBON_GROUPS, setRibbon, useRibbon } from './ribbon';
import { applySettings, parseSettingsFile, SETTINGS_FILE_FORMAT, SETTINGS_FILE_MAX_BYTES, settingsFileName, settingsFileText } from './settingsFile';
import { parsePrefs, setPrefs, useWorkspace } from './workspace';

// The app state starts the geometry worker; these tests need only the settings.
vi.hoisted(() => {
  vi.stubGlobal('Worker', class { addEventListener() {} postMessage() {} terminate() {} });
});

const now = new Date('2026-12-15T09:00:00Z');
const file = (x: object) => JSON.stringify({ format: SETTINGS_FILE_FORMAT, version: 1, ...x });
const parts = (x: object) => {
  const r = parseSettingsFile(file(x));
  return r.ok ? r.parts : null;
};
const prefs = () => parsePrefs(JSON.stringify(useWorkspace.getState()));
const start = () => {
  setPrefs(parsePrefs(null));
  useApp.setState({ detail: defaultDetail() });
  replaceKeys({});
  resetRibbon();
  useLayouts.setState({ saved: [] });
};
beforeEach(start);

describe('settings file', () => {
  it('brings every setting back', () => {
    const groups = RIBBON_GROUPS.map((g) => g.id).reverse();
    setPrefs({ theme: 'dark', units: 'in', flatView: true, cubeCorner: 'bottom-right', leftWidth: 300, snap: { edges: false, points: true, spacing: false, inset: true, insetMm: 3 } });
    useApp.setState({ detail: { ...defaultDetail(), axes: true, grid: false } });
    replaceKeys({ fitAll: ['J'], undo: [] });
    setRibbon({ order: groups, hidden: ['measure'] });
    saveLayout('Wide');
    const text = settingsFileText(now);
    const before = { prefs: prefs(), detail: useApp.getState().detail, saved: useLayouts.getState().saved };
    start();
    const r = parseSettingsFile('\uFEFF' + text);
    expect(r.ok).toBe(true);
    if (r.ok) applySettings(r.parts);
    expect(prefs()).toEqual(before.prefs);
    expect(prefs().theme).toBe('dark');
    expect(useApp.getState().detail).toEqual(before.detail);
    expect(useKeyBindings.getState().overrides).toMatchObject({ fitAll: ['J'] });
    expect(useRibbon.getState()).toEqual({ order: groups, hidden: ['measure'], folded: groups.filter((g) => g !== 'shapes').reverse(), names: null });
    expect(useLayouts.getState().saved).toEqual(before.saved);
    expect(settingsFileName(now)).toBe('charm-studio-settings-2026-12-15.json');
  });

  it('holds settings only, and leaves the open design alone', () => {
    const project = docStore.project;
    useWorkspace.setState({ pieceSel: { stampId: 'secret-stamp', ids: ['secret-piece'] } });
    const text = settingsFileText(now);
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(['detail', 'format', 'keys', 'layouts', 'savedAt', 'toolbar', 'version', 'workspace']);
    expect(text).not.toMatch(/secret|pieceSel|project|rootIds|printer|pairing/i);
    const r = parseSettingsFile(text);
    if (r.ok) applySettings(r.parts);
    expect(docStore.project).toBe(project);
  });

  it('refuses a file that is not ours, and says that nothing was changed', () => {
    for (const text of ['', '{', 'null', '[]', '7', '{"format":"layerling-settings","version":1}', file({ version: 'x' }), file({ version: 0 }), ' '.repeat(SETTINGS_FILE_MAX_BYTES + 1)])
      expect(parseSettingsFile(text)).toEqual({ ok: false, problem: 'This is not a Charm Studio settings file. Nothing was changed.' });
    const why = (x: object) => {
      const r = parseSettingsFile(file(x));
      return r.ok ? '' : r.problem;
    };
    expect(why({ version: 2 })).toMatch(/newer version.*Nothing was changed/);
    expect(why({ designs: [1], workspace: { wallpaper: 'x' } })).toMatch(/no settings.*Nothing was changed/);
  });

  it('leaves out broken and unknown values and keeps what is in use', () => {
    setPrefs({ theme: 'dark' });
    const p = parts({
      workspace: { theme: 'pink', leftWidth: 'wide', rightWidth: 1e9, view: '2d', stepsOpen: 'no', snap: { edges: false, points: 3, insetMm: null }, path: 'x' },
      detail: { grid: false, axes: 'yes', other: true },
      keys: { nonsense: ['a'], fitAll: [5], undo: 'x' },
      toolbar: { order: 'view' },
      layouts: [{ name: '' }, 4],
      extra: {},
    })!;
    expect(Object.keys(p).sort()).toEqual(['detail', 'workspace']);
    expect(Object.keys(p.workspace!).sort()).toEqual(['rightWidth', 'snap', 'view']);
    expect(p.workspace!.snap).toEqual({ ...useWorkspace.getState().snap, edges: false });
    expect(p.workspace!.rightWidth).toBeLessThan(2000);
    expect(p.detail).toEqual({ grid: false });
    applySettings(p);
    expect(useWorkspace.getState().theme).toBe('dark');
  });

  it('adds layouts to the ones here, and the file wins for the same name', () => {
    saveLayout('Mine');
    saveLayout('Shared');
    applySettings(parts({ layouts: [{ name: 'shared', arrangement: { view: '2d' } }, { name: 'New', arrangement: {} }] })!);
    expect(useLayouts.getState().saved.map((l) => [l.name, l.arrangement.view])).toEqual([['Mine', '3d'], ['shared', '2d'], ['New', '3d']]);
  });
});

/** @vitest-environment node */
/** One tab for cookies and 3D models (W-82): a design is shown among its own tiles, whichever place was open. In a whole window without a browser. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentStore, Project } from '@charm-studio/document';
import type { DocTab } from './tabs';
import { browserHere, openWindow, type Win } from './windows.testing';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
let w: Win, joined: typeof import('./joined'), prefs: typeof import('./workspace').setPrefs, cookie: Project, box: Project, empty: () => Project;
const square = (h: number) => ({ outer: [[-h, -h], [h, -h], [h, h], [-h, h]] as [number, number][], holes: [] });
const place = (): string => { const { tab, from } = w.ui.useUiMode.getState(); return tab === from ? tab : `${tab} from ${from}`; };
const shown = (): DocTab => { const { tabs, active } = w.tabs.useTabs.getState(); return tabs.find((t) => t.key === active)!; };
const load = (p: Project): void => w.app.docStore.load(p);

describe('cookies and 3D models in one tab', () => {
  beforeEach(async () => {
    browserHere();
    w = await openWindow();
    joined = await import('./joined');
    prefs = (await import('./workspace')).setPrefs;
    const { commands, createProject, DocumentStore: Store } = w.doc;
    const design = (fill: (d: DocumentStore) => void): Project => { const d = new Store(createProject()); fill(d); return d.project; };
    empty = createProject;
    cookie = design((d) => commands.addCookieSet(d, { name: 'Square', artwork: { detail: [square(4)], silhouette: [square(20)], source: null } }));
    box = design((d) => commands.addPrimitive(d, 'box'));
  });

  it('names no tab that is not there', () => {
    const words = (on: boolean): string => JSON.stringify([...(['cookie', 'editor', 'splitter'] as const).map((s) => joined.placeWords(s, on)), joined.allToolsWords(on)]);
    expect(words(true)).not.toContain('Cookie Cutter');
    expect(joined.placeWords('cookie', false)).toMatchObject({ change: 'Change it in Cookie Cutter', go: 'Go to Cookie Cutter', make: 'Make something in Cookie Cutter first, then come back here.' });
    expect(joined.allToolsWords(false).open).toBe('Open 3D Imagine');
  });

  it('says what a design is by what is in it', () => {
    expect([cookie, box, empty()].map(joined.kindOf)).toEqual(['cookie', 'editor', null]);
  });

  it('switched off, a design opens where one is, as before', () => {
    load(box);
    expect(place()).toBe('cookie');
    w.ui.setAppTab('editor');
    load(cookie);
    expect(place()).toBe('editor');
  });

  it('switched on, a design that is opened brings its own place', () => {
    prefs({ joined: true });
    load(box);
    expect([place(), shown().spaces]).toEqual(['editor', ['editor']]);
    load(cookie);
    expect([place(), shown().spaces]).toEqual(['cookie', ['cookie']]);
    // Switching on while a cookie is open among the tools for 3D.
    prefs({ joined: false });
    joined.startAs('editor');
    prefs({ joined: true });
    expect(place()).toBe('cookie');
  });

  it('Print and the inventory stay open, and are then about the other design', () => {
    prefs({ joined: true });
    load(cookie);
    w.tabs.goToPlace('print');
    expect(place()).toBe('print from cookie');
    load(box);
    expect(place()).toBe('print from editor');
    w.tabs.goToPlace('inventory');
    load(cookie);
    expect(place()).toBe('inventory from cookie');
  });

  it('all tools on a cookie: it stays a cookie, and an empty design stays where it was begun', () => {
    prefs({ joined: true });
    load(cookie);
    w.tabs.openIn('editor');
    expect([place(), joined.isCookieTab(shown())]).toEqual(['editor', true]);
    load(cookie);
    expect(place()).toBe('editor');
    joined.startAs('editor');
    load(empty());
    expect([place(), w.tabs.rowOfTabs(w.tabs.useTabs.getState().tabs, 'cookie')]).toEqual(['editor', w.tabs.useTabs.getState().tabs]);
  });
});

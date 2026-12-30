/**
 * Saved layouts (W-12): a named arrangement of the workspace, i.e. which panels are open, their
 * widths, the view and the split ratio. Browser preferences, like the rest of the workspace; the
 * theme, the units, the view cube and the 2D snap settings are not part of a layout.
 */
import { create } from 'zustand';
import { parsePrefs, setPrefs, useWorkspace, type WorkspacePrefs } from './workspace';

export type Arrangement = Omit<WorkspacePrefs, 'theme' | 'snap' | 'units' | 'flatView' | 'cubeCorner' | 'cookieOnHover' | 'rulers' | 'joined' | 'clips'>;
export interface SavedLayout { name: string; arrangement: Arrangement }

export const LAYOUTS_STORAGE_KEY = 'charm-studio:layouts';
export const LAYOUT_NAME_MAX = 40;

const KEYS = ['view', 'leftOpen', 'rightOpen', 'leftWidth', 'rightWidth', 'listHeight', 'split', 'stepsOpen', 'printOpen'] as const satisfies readonly (keyof Arrangement)[];

/** The arrangement part of a set of preferences, and nothing else. */
export function arrangementOf(p: Arrangement): Arrangement {
  return Object.fromEntries(KEYS.map((k) => [k, p[k]])) as unknown as Arrangement;
}

const base = arrangementOf(parsePrefs(null));
export const BUILT_IN_LAYOUTS: readonly SavedLayout[] = [
  { name: 'Default', arrangement: base },
  // Split view with the object list and the properties open.
  { name: 'Artwork editing', arrangement: { ...base, view: 'split', leftOpen: true, rightOpen: true } },
];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isBuiltIn = (name: string) => BUILT_IN_LAYOUTS.some((l) => same(l.name, name));

/** Read stored layouts; broken entries are dropped and sizes are clamped. */
export function parseLayouts(raw: string | null | undefined): SavedLayout[] {
  if (!raw) return [];
  try {
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p)) return [];
    const out: SavedLayout[] = [];
    for (const x of p as Partial<SavedLayout>[]) {
      const name = typeof x?.name === 'string' ? x.name.trim().slice(0, LAYOUT_NAME_MAX) : '';
      if (!name || !x.arrangement || typeof x.arrangement !== 'object' || isBuiltIn(name) || out.some((l) => same(l.name, name))) continue;
      out.push({ name, arrangement: arrangementOf(parsePrefs(JSON.stringify(x.arrangement))) });
    }
    return out;
  } catch {
    return [];
  }
}

function stored(): SavedLayout[] {
  try {
    return parseLayouts(globalThis.localStorage?.getItem(LAYOUTS_STORAGE_KEY));
  } catch {
    return [];
  }
}

export const useLayouts = create<{ saved: SavedLayout[] }>(() => ({ saved: stored() }));

function save(saved: SavedLayout[]): void {
  useLayouts.setState({ saved });
  try {
    globalThis.localStorage?.setItem(LAYOUTS_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    /* private mode: the layouts last until the page closes */
  }
}

/** Why a name cannot be used; null when it can. */
export function refuseLayoutName(name: string): string | null {
  const v = name.trim();
  if (!v) return 'Type a name for this layout.';
  return isBuiltIn(v) ? `${v} is a built-in layout. Choose another name.` : null;
}

/** Keep the present arrangement under a name; a saved layout with that name is replaced. */
export function saveLayout(name: string): boolean {
  if (refuseLayoutName(name)) return false;
  const v = name.trim().slice(0, LAYOUT_NAME_MAX);
  const entry = { name: v, arrangement: arrangementOf(useWorkspace.getState()) };
  const { saved } = useLayouts.getState();
  save(saved.some((l) => same(l.name, v)) ? saved.map((l) => (same(l.name, v) ? entry : l)) : [...saved, entry]);
  return true;
}

export function deleteLayout(name: string): void {
  save(useLayouts.getState().saved.filter((l) => l.name !== name));
}

/** Add layouts from a settings file. One of the same name is replaced; the others stay. */
export function addLayouts(more: readonly SavedLayout[]): void {
  const { saved } = useLayouts.getState();
  save([...saved.filter((l) => !more.some((m) => same(m.name, l.name))), ...more]);
}

export function applyLayout(l: SavedLayout): void {
  setPrefs(l.arrangement);
}

export const matchesLayout = (p: Arrangement, l: SavedLayout): boolean => KEYS.every((k) => p[k] === l.arrangement[k]);

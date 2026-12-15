/**
 * The tool groups along the top of the 3D Editor: which show, and in what order. A browser
 * preference. A hidden group only leaves the bar; its tools stay in the menus and on their keys.
 */
import { create } from 'zustand';

export const RIBBON_GROUPS = [
  { id: 'shapes', label: 'Shapes' },
  { id: 'combine', label: 'Combine' },
  { id: 'copies', label: 'Mirror and copies' },
  { id: 'edges', label: 'Edges and walls' },
  { id: 'arrange', label: 'Arrange' },
  { id: 'measure', label: 'Measure' },
  { id: 'view', label: 'View' },
] as const;
export type RibbonGroup = (typeof RIBBON_GROUPS)[number]['id'];
export interface RibbonPrefs { order: RibbonGroup[]; hidden: RibbonGroup[] }
export const RIBBON_STORAGE_KEY = 'charm-studio:ribbon';

const ids = RIBBON_GROUPS.map((g) => g.id);
const known = (x: unknown): RibbonGroup[] => (Array.isArray(x) ? [...new Set(x)].filter((i): i is RibbonGroup => ids.includes(i as RibbonGroup)) : []);

/** Broken values give the defaults; groups added by a later version go to the end. */
export function parseRibbon(raw: string | null | undefined): RibbonPrefs {
  try {
    const p = (JSON.parse(raw ?? 'null') ?? {}) as Partial<Record<keyof RibbonPrefs, unknown>>;
    const order = known(p.order);
    return { order: [...order, ...ids.filter((i) => !order.includes(i))], hidden: known(p.hidden) };
  } catch {
    return { order: [...ids], hidden: [] };
  }
}

function stored(): RibbonPrefs {
  try {
    return parseRibbon(globalThis.localStorage?.getItem(RIBBON_STORAGE_KEY));
  } catch {
    return parseRibbon(null);
  }
}

export const useRibbon = create<RibbonPrefs>(() => stored());

export function setRibbon(next: RibbonPrefs): void {
  useRibbon.setState({ order: next.order, hidden: next.hidden });
  try {
    globalThis.localStorage?.setItem(RIBBON_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
export const resetRibbon = (): void => setRibbon(parseRibbon(null));

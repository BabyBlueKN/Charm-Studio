/**
 * The tool groups down the left of the 3D Editor: which show, in what order, and which are folded. A
 * browser preference. A hidden group is one button at the end; its tools stay in the menus and on their keys.
 * `names`: the wider tools with a word on each; without it they are one slim column (owner, 2026-12-24).
 */
import { create } from 'zustand';

export const RIBBON_GROUPS = [
  { id: 'shapes', label: 'Shapes' },
  { id: 'combine', label: 'Combine' },
  { id: 'copies', label: 'Mirror and copies' },
  { id: 'edges', label: 'Edges and walls' },
  { id: 'mechanical', label: 'Mechanical' },
  { id: 'arrange', label: 'Arrange' },
  { id: 'measure', label: 'Measure' },
] as const;
export type RibbonGroup = (typeof RIBBON_GROUPS)[number]['id'];
export interface RibbonPrefs { order: RibbonGroup[]; hidden: RibbonGroup[]; folded: RibbonGroup[]; names: boolean }
export const RIBBON_STORAGE_KEY = 'charm-studio:ribbon';

const ids = RIBBON_GROUPS.map((g) => g.id);
const known = (x: unknown): RibbonGroup[] => (Array.isArray(x) ? [...new Set(x)].filter((i): i is RibbonGroup => ids.includes(i as RibbonGroup)) : []);

/** Broken values give the defaults; groups added by a later version go to the end. */
export function parseRibbon(raw: string | null | undefined): RibbonPrefs {
  try {
    const p = (JSON.parse(raw ?? 'null') ?? {}) as Partial<Record<keyof RibbonPrefs, unknown>>;
    const order = known(p.order);
    return { order: [...order, ...ids.filter((i) => !order.includes(i))], hidden: known(p.hidden), folded: known(p.folded), names: p.names === true };
  } catch {
    return { order: [...ids], hidden: [], folded: [], names: false };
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

export function setRibbon(change: Partial<RibbonPrefs>): void {
  useRibbon.setState(change);
  const { order, hidden, folded, names } = useRibbon.getState(), next: RibbonPrefs = { order, hidden, folded, names };
  try {
    globalThis.localStorage?.setItem(RIBBON_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
export const resetRibbon = (): void => setRibbon(parseRibbon(null));

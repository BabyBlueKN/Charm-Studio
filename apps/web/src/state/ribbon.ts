/**
 * The tool groups down the left of the 3D Editor: which show, in what order, and which are folded. A
 * browser preference. A hidden group is one button at the end; its tools stay in the menus and on their keys.
 * `names`: the tools with a word on each, in a panel as wide as that of every other step (owner, 2026-12-29); false for one slim column of
 * pictures. Until one is chosen (null) it is the panel, but a design with a stamp, which shows its picture beside the 3D view, keeps the column.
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
export interface RibbonPrefs { order: RibbonGroup[]; hidden: RibbonGroup[]; folded: RibbonGroup[]; names: boolean | null }
export const RIBBON_STORAGE_KEY = 'charm-studio:ribbon';

const ids = RIBBON_GROUPS.map((g) => g.id);
/** Shapes are there at once; the rest is a line each, and opens under it. */
const FOLDED: RibbonGroup[] = ids.filter((id) => id !== 'shapes');
const known = (x: unknown): RibbonGroup[] => (Array.isArray(x) ? [...new Set(x)].filter((i): i is RibbonGroup => ids.includes(i as RibbonGroup)) : []);

/** Broken values give the defaults; groups added by a later version go to the end. */
export function parseRibbon(raw: string | null | undefined): RibbonPrefs {
  try {
    const p = (JSON.parse(raw ?? 'null') ?? {}) as Partial<Record<keyof RibbonPrefs | 'slim', unknown>>;
    const order = known(p.order);
    // What was folded in the column that everyone had before says nothing about the panel.
    const mine = p.names === true || p.slim !== undefined;
    return { order: [...order, ...ids.filter((i) => !order.includes(i))], hidden: known(p.hidden), folded: mine && Array.isArray(p.folded) ? known(p.folded) : [...FOLDED], names: p.names === true ? true : p.slim === true ? false : null };
  } catch {
    return { order: [...ids], hidden: [], folded: [...FOLDED], names: null };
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
  const { order, hidden, folded, names } = useRibbon.getState(), next = { order, hidden, folded, names: names === true, slim: names === false };
  try {
    globalThis.localStorage?.setItem(RIBBON_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
export const resetRibbon = (): void => setRibbon(parseRibbon(null));

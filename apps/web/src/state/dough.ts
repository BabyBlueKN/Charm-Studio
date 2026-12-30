/**
 * The dough helper (W-34): how thick the dough is rolled, and how much a recipe grows in the oven, from
 * one test cookie that was measured before and after baking. Kept in this browser only: it is about a
 * kitchen, not about a design, so it is in no design and no file. Nothing here changes a size.
 */
import { create } from 'zustand';
import { doughHelp, type DoughId } from '@charm-studio/defaults';
import { newId } from '@charm-studio/core';

export const DOUGH_KEY = 'charm-studio:dough';

/** One recipe. The sizes of its test cookie are null until they are typed. */
export interface Recipe { id: string; name: string; beforeMm: number | null; afterMm: number | null }
export interface DoughState {
  thickness: DoughId;
  /** "Size after baking" is on. */
  baking: boolean;
  recipes: readonly Recipe[];
  /** The recipe in use. */
  chosen: string | null;
}
const START: DoughState = { thickness: 'usual', baking: false, recipes: [], chosen: null };

// ---------------------------------------------------------------- the numbers

const inside = (v: number, [least, most]: readonly [number, number]) => v >= least && v <= most;

/** How many times as large a cookie is after baking; null until both sizes are known and make sense. */
export function growthOf(r: Pick<Recipe, 'beforeMm' | 'afterMm'>): number | null {
  if (r.beforeMm === null || r.afterMm === null) return null;
  const k = r.afterMm / r.beforeMm;
  return inside(k, doughHelp.growth) ? k : null;
}
/** The size after baking of a cookie cut at `cutMm`. One test cookie gives one number, so every size grows by the same share. */
export const bakedMm = (cutMm: number, growth: number): number => cutMm * growth;
/** What to cut for a cookie that is `bakedMm` after baking. */
export const cutMmFor = (baked: number, growth: number): number => baked / growth;
/** The test cookie was so much smaller or larger that it says little about this one. */
export function testIsFar(testMm: number, cutMm: number): 'smaller' | 'bigger' | null {
  return testMm * doughHelp.farFactor < cutMm ? 'smaller' : testMm > cutMm * doughHelp.farFactor ? 'bigger' : null;
}

export const doughMm = (id: DoughId): number => doughHelp.thicknesses.find((t) => t.id === id)!.mm;
/** Lines thinner than this may fade in dough of this thickness. */
export const leastLineMm = (dough: number): number => dough * doughHelp.lineShare;

/** The cutter: its wall under the rim has to be as high as the dough. `needMm`: the height that would do. */
export function cutterReach(dough: number, c: { heightMm: number; lipHeightMm: number }): { ok: boolean; needMm: number } {
  const needMm = dough + c.lipHeightMm;
  return { ok: c.heightMm >= needMm - 1e-9, needMm };
}
/** The picture: whether enough dough stays under it, or is there to fill it. */
export const pictureFits = (dough: number, depthMm: number): boolean => dough - depthMm >= doughHelp.spareMm - 1e-9;

// ---------------------------------------------------------------- the recipes

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The name as it is kept: without spaces around it, not too long, and with a number when another recipe has it. */
export function recipeName(wanted: string, others: readonly Pick<Recipe, 'name'>[]): string {
  const base = wanted.trim().slice(0, doughHelp.nameMax).trim() || 'My recipe';
  for (let i = 1, name = base; ; name = `${base.slice(0, doughHelp.nameMax - 5).trim()} ${++i}`) if (!others.some((o) => sameName(o.name, name))) return name;
}

const size = (v: unknown): number | null => (typeof v === 'number' && inside(v, doughHelp.testMm) ? v : null);
/** What was stored. A part that is damaged is left out; the rest stays, also more than `recipesMax`: that is for new ones only, and Undo may bring one back beside them. */
export function readDough(text: string | null): DoughState {
  let v: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) return START;
    v = parsed as Record<string, unknown>;
  } catch {
    return START;
  }
  const recipes: Recipe[] = [];
  for (const x of Array.isArray(v.recipes) ? (v.recipes as unknown[]) : []) {
    const r = (typeof x === 'object' ? x : null) as Partial<Record<keyof Recipe, unknown>> | null;
    if (typeof r?.id !== 'string' || !r.id || typeof r.name !== 'string' || !r.name.trim() || recipes.some((o) => o.id === r.id)) continue;
    recipes.push({ id: r.id, name: recipeName(r.name, recipes), beforeMm: size(r.beforeMm), afterMm: size(r.afterMm) });
  }
  return {
    thickness: doughHelp.thicknesses.find((t) => t.id === v.thickness)?.id ?? START.thickness,
    baking: v.baking === true,
    recipes,
    chosen: recipes.find((r) => r.id === v.chosen)?.id ?? recipes[0]?.id ?? null,
  };
}

function stored(): DoughState {
  try { return readDough(globalThis.localStorage?.getItem(DOUGH_KEY) ?? null); } catch { return START; }
}
export const useDough = create<DoughState>(() => stored());
/** The last change could not be stored: what is in use is newer than what is stored. */
let unsaved = false;

/** Changes what is stored now, which another window may have changed. False when this browser does not keep it. */
function change(edit: (s: DoughState) => Partial<DoughState>): boolean {
  const now = unsaved ? useDough.getState() : stored(), next = { ...now, ...edit(now) };
  useDough.setState(next);
  try {
    localStorage.setItem(DOUGH_KEY, JSON.stringify(next));
    unsaved = false;
  } catch {
    unsaved = true;
  }
  return !unsaved;
}

export const setThickness = (thickness: DoughId): boolean => change(() => ({ thickness }));
export const setBaking = (baking: boolean): boolean => change(() => ({ baking }));
export const chooseRecipe = (id: string): boolean => change((s) => (s.recipes.some((r) => r.id === id) ? { chosen: id } : {}));
export const recipeInUse = (s: Pick<DoughState, 'recipes' | 'chosen'>): Recipe | null => s.recipes.find((r) => r.id === s.chosen) ?? null;

/** A new recipe, which is then the one in use. */
export const addRecipe = (name: string, sizes: Partial<Pick<Recipe, 'beforeMm' | 'afterMm'>> = {}): boolean =>
  change((s) => {
    if (s.recipes.length >= doughHelp.recipesMax) return {};
    const r: Recipe = { id: newId(), name: recipeName(name, s.recipes), beforeMm: null, afterMm: null, ...sizes };
    return { recipes: [...s.recipes, r], chosen: r.id };
  });
export const editRecipe = (id: string, patch: Partial<Omit<Recipe, 'id'>>): boolean =>
  change((s) => ({ recipes: s.recipes.map((r) => (r.id === id ? { ...r, ...patch, ...(patch.name === undefined ? {} : { name: recipeName(patch.name, s.recipes.filter((o) => o.id !== id)) }) } : r)) }));

/** Deletes a recipe. What comes back puts it where it was, also when a new one took the last place; null when it was not there. */
export function deleteRecipe(id: string): (() => boolean) | null {
  const was = unsaved ? useDough.getState() : stored(), at = was.recipes.findIndex((r) => r.id === id), gone = was.recipes[at];
  if (!gone) return null;
  change((s) => {
    const recipes = s.recipes.filter((r) => r.id !== id);
    return { recipes, chosen: s.chosen === id ? (recipes[Math.min(at, recipes.length - 1)]?.id ?? null) : s.chosen };
  });
  return () => change((s) => (s.recipes.some((r) => r.id === id) ? {} : { recipes: [...s.recipes.slice(0, at), { ...gone, name: recipeName(gone.name, s.recipes) }, ...s.recipes.slice(at)], chosen: id }));
}

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === DOUGH_KEY || e.key === null) { unsaved = false; useDough.setState(stored()); } });

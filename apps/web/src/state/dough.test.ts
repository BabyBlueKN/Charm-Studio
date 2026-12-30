import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cutterDefaults, doughHelp } from '@charm-studio/defaults';
import { defaultCutterSettings } from '@charm-studio/document';
import { letterScale } from './setScale';
import { addRecipe, bakedMm, chooseRecipe, cutMmFor, cutterReach, deleteRecipe, DOUGH_KEY, doughMm, editRecipe, growthOf, leastLineMm, pictureFits, readDough, recipeInUse, recipeName, setBaking, setThickness, testIsFar, useDough } from './dough';

const kept = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('quota'); kept.set(k, v); }, removeItem: (k: string) => kept.delete(k) });
/** What a page that is opened now would show. */
const opened = () => readDough(kept.get(DOUGH_KEY) ?? null);

describe('the numbers', () => {
  it('grows and shrinks by the share of the test cookie, and back again', () => {
    const grows = growthOf({ beforeMm: 70, afterMm: 83 })!, shrinks = growthOf({ beforeMm: 60, afterMm: 57 })!;
    expect(bakedMm(70, grows)).toBeCloseTo(83, 9);
    expect(bakedMm(65.7, grows)).toBeCloseTo(77.901, 3);
    expect(cutMmFor(65, grows)).toBeCloseTo(54.819, 3);
    expect(bakedMm(100, shrinks)).toBeCloseTo(95, 9);
    for (const k of [grows, shrinks, 1]) for (const mm of [30, 65, 150]) expect(cutMmFor(bakedMm(mm, k), k)).toBeCloseTo(mm, 9);
  });
  it('says nothing without both sizes, or when they cannot be right', () => {
    expect(growthOf({ beforeMm: 70, afterMm: null })).toBeNull();
    expect(growthOf({ beforeMm: null, afterMm: 70 })).toBeNull();
    expect(growthOf({ beforeMm: 70, afterMm: 7 })).toBeNull();
    expect(growthOf({ beforeMm: 70, afterMm: 141 })).toBeNull();
    expect(growthOf({ beforeMm: 70, afterMm: 140 })).toBe(2);
  });
  it('names a test cookie of a very different size', () => {
    expect([testIsFar(40, 65), testIsFar(44, 65), testIsFar(65, 65), testIsFar(97, 65), testIsFar(98, 65)]).toEqual(['smaller', null, null, null, 'bigger']);
  });
  it('a cutter of the standard reaches through every thickness, a low one says what it needs', () => {
    const now = defaultCutterSettings();
    expect([now.heightMm, now.lipHeightMm, cutterDefaults.cuttingEdgeMm]).toEqual([17, 4, 0.5]);
    for (const t of doughHelp.thicknesses) expect(cutterReach(t.mm, now).ok, t.id).toBe(true);
    expect(cutterReach(10, { heightMm: 13.9, lipHeightMm: 4 })).toEqual({ ok: false, needMm: 14 });
    expect(cutterReach(10, { heightMm: 14, lipHeightMm: 4 }).ok).toBe(true);
  });
  it('the picture of a new stamp needs more than thin dough', () => {
    expect(doughHelp.thicknesses.map((t) => pictureFits(t.mm, 3))).toEqual([false, true, true]);
    expect([pictureFits(3, 1), pictureFits(3, 1.1), pictureFits(6, 4), pictureFits(6, 4.5)]).toEqual([true, false, true, false]);
    expect(doughHelp.thicknesses.map((t) => leastLineMm(t.mm))).toEqual([0.375, 0.75, 1.25]);
  });
  it('finds the letter height for a size when part of the stamp does not grow', () => {
    // 8 mm around letters that are 50 mm wide.
    const size = (k: number) => 8 + 50 * k, first = 40 / size(1), k = letterScale(40, size(1), first, size(first));
    expect(size(k)).toBeCloseTo(40, 9);
    expect(letterScale(58, 58, 1, 58)).toBe(1);
  });
});

describe('kept on this computer', () => {
  beforeEach(() => { kept.clear(); full = false; useDough.setState(readDough(null), true); });

  it('starts with the usual thickness, without the size after baking', () => {
    expect(opened()).toEqual({ thickness: 'usual', baking: false, recipes: [], chosen: null });
    expect(doughMm('usual')).toBe(6);
  });
  it('everything is there when the page is opened again', () => {
    setThickness('thick'); setBaking(true); addRecipe('Butter', { beforeMm: 70 }); editRecipe(useDough.getState().chosen!, { afterMm: 83 }); addRecipe('Ginger');
    expect(opened()).toEqual(useDough.getState());
    expect(opened()).toMatchObject({ thickness: 'thick', baking: true, recipes: [{ name: 'Butter', beforeMm: 70, afterMm: 83 }, { name: 'Ginger', beforeMm: null, afterMm: null }] });
    chooseRecipe(opened().recipes[0]!.id);
    expect(recipeInUse(opened())!.name).toBe('Butter');
    chooseRecipe('nothing');
    expect(recipeInUse(opened())!.name).toBe('Butter');
  });
  it('gives every recipe a name of its own', () => {
    addRecipe('Butter'); addRecipe(' butter '); addRecipe('  ');
    expect(opened().recipes.map((r) => r.name)).toEqual(['Butter', 'butter 2', 'My recipe']);
    editRecipe(opened().recipes[2]!.id, { name: 'BUTTER' });
    editRecipe(opened().recipes[0]!.id, { name: 'Butter' });
    expect(opened().recipes.map((r) => r.name)).toEqual(['Butter', 'butter 2', 'BUTTER 3']);
    const long = 'x'.repeat(60);
    expect(recipeName(long, [{ name: 'x'.repeat(doughHelp.nameMax) }]).length).toBeLessThanOrEqual(doughHelp.nameMax);
  });
  it('a deleted recipe comes back where it was, with its sizes, and is in use again', () => {
    for (const [name, afterMm] of [['A', 71], ['B', 82], ['C', 93]] as const) addRecipe(name, { beforeMm: 70, afterMm });
    const [, b, c] = opened().recipes;
    chooseRecipe(b!.id);
    const back = deleteRecipe(b!.id)!;
    expect(opened()).toMatchObject({ recipes: [{ name: 'A' }, { name: 'C' }], chosen: c!.id });
    addRecipe('B');
    back(); back();
    expect(opened().recipes.map((r) => [r.name, r.afterMm])).toEqual([['A', 71], ['B 2', 82], ['C', 93], ['B', null]]);
    expect(opened().chosen).toBe(b!.id);
    expect(deleteRecipe('nothing')).toBeNull();
  });
  it('Undo of a deletion loses no other recipe when all places are taken again', () => {
    for (let i = 1; i <= doughHelp.recipesMax; i++) addRecipe(`Dough ${i}`);
    const [first] = opened().recipes, back = deleteRecipe(first!.id)!;
    addRecipe('The last one');
    addRecipe('One too many');
    expect(opened().recipes).toHaveLength(doughHelp.recipesMax);
    back();
    const names = opened().recipes.map((r) => r.name);
    expect([names.length, names[0], names.at(-1)]).toEqual([doughHelp.recipesMax + 1, 'Dough 1', 'The last one']);
    // And it stays so with the next change, while a new one still finds no place.
    setThickness('thin');
    addRecipe('One too many');
    expect(opened().recipes.map((r) => r.name)).toEqual(names);
  });
  it('keeps what another window stored meanwhile', () => {
    addRecipe('Butter');
    const theirs = { ...opened(), recipes: [...opened().recipes, { id: 'x', name: 'Theirs', beforeMm: 60, afterMm: 66 }] };
    kept.set(DOUGH_KEY, JSON.stringify(theirs));
    setThickness('thin');
    expect(opened().recipes.map((r) => r.name)).toEqual(['Butter', 'Theirs']);
  });
  it('says so when the browser keeps nothing, and goes on', () => {
    full = true;
    expect(addRecipe('Butter')).toBe(false);
    expect(setBaking(true)).toBe(false);
    expect(useDough.getState()).toMatchObject({ baking: true, recipes: [{ name: 'Butter' }] });
    full = false;
    expect(setThickness('thin')).toBe(true);
    expect(opened()).toMatchObject({ thickness: 'thin', baking: true, recipes: [{ name: 'Butter' }] });
  });
  it('leaves out only what is damaged', () => {
    for (const text of ['', '{', '7', 'null', '[]', '{"recipes":7}']) expect(readDough(text).recipes, text).toEqual([]);
    expect(readDough(JSON.stringify({ thickness: 'huge', baking: 'yes', chosen: 'gone', recipes: [null, 3, { id: 'a' }, { id: 'b', name: 'B', beforeMm: 'x', afterMm: 80 }, { id: 'b', name: 'Twice' }, { id: 'c', name: 'C', beforeMm: 1e9, afterMm: -1 }] })))
      .toEqual({ thickness: 'usual', baking: false, chosen: 'b', recipes: [{ id: 'b', name: 'B', beforeMm: null, afterMm: 80 }, { id: 'c', name: 'C', beforeMm: null, afterMm: null }] });
  });
});

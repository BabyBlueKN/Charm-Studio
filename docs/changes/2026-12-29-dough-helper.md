## Changelog

### 2026-12-29 Dough helper for cookie cutters (W-34)

- A small card "Dough" with the stamp and the cutter, and a line under Size on the phone: how thick the dough is rolled, in three pictures (thin 3 mm, usual 6 mm, thick 10 mm), and what that means for this cutter: whether it reaches through, whether enough dough stays under the picture, and whether fine lines should show. The card is closed at first, with its value beside its name.
- "Size after baking", off at first: bake one cookie, type its size before and after, and the app says "Your cookie will be about 82 mm". Type the size you want, and one button changes the cutter. Nothing changes before it is pressed, and Undo takes it back. A name gets letters of the right height.
- Several recipes, each with a name; rename, and delete with Undo. The recipes and the thickness stay in this browser and are in no design and no file.
- The app says that it is an estimate until this cookie is baked and measured, that nothing is known before a test cookie, and when the test cookie was much smaller or bigger than this one.
- No size of the standard changes. The limits (`doughHelp`) are advice and first guesses: 2 mm of dough under the picture, and lines of at least an eighth of the thickness. They are to be corrected after the first real cookies (C4).

## Test results

### 2026-12-29 Dough helper

- In work: this list is completed when the runs are finished.
- Types and lint pass. The 13 new unit tests (`dough.test.ts`: the numbers, saving and opening again, damaged storage, two windows, Delete with Undo) pass.
- The new browser tests (`dough.spec.ts`: 1280 px and 390 px, each in light and dark; recipes; a name) passed, before a last small change to when the lines are looked at. They are to be run again.
- Not finished yet: the unit tests of the app, and the older browser tests of the panels, the phone and the sizes.
- Not run: the whole test suite, slicing, a print, a bake.

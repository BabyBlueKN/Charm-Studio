## Changelog

### 2026-12-29 Dough helper for cookie cutters (W-34)

- A small card "Dough" with the stamp and the cutter, and a line under Size on the phone: how thick the dough is rolled, in three pictures (thin 3 mm, usual 6 mm, thick 10 mm), and what that means for this cutter: whether it reaches through, whether enough dough stays under the picture, and whether fine lines should show. The card is closed at first, with its value beside its name.
- "Size after baking", off at first: bake one cookie, type its size before and after, and the app says "Your cookie will be about 82 mm". Type the size you want, and one button changes the cutter. Nothing changes before it is pressed, and Undo takes it back. A name gets letters of the right height.
- Several recipes, each with a name; rename, and delete with Undo. The recipes and the thickness stay in this browser and are in no design and no file.
- The app says that it is an estimate until this cookie is baked and measured, that nothing is known before a test cookie, and when the test cookie was much smaller or bigger than this one.
- No size of the standard changes. The limits (`doughHelp`) are advice and first guesses: 2 mm of dough under the picture, and lines of at least an eighth of the thickness. They are to be corrected after the first real cookies (C4).

## Test results

### 2026-12-29 Dough helper

- Types and lint pass. The 13 new unit tests (`dough.test.ts`: the numbers, saving and opening again, damaged storage, two windows, Delete with Undo) pass.
- The six new browser tests (`dough.spec.ts`) pass: 1280 px and 390 px, each in light and dark, with axe; several recipes; a name. Until the button is pressed the size of the stamp and the undo steps stay as they were; the button is one undo step.
- Seen in the pictures and put right: the "?" of "Before" and "After" lay over the box of the number on the computer. The test looks for that now.
- The panel with nothing chosen would have been 1 px over its height limit, so the card is not there; it is with the stamp and the cutter.
- Labelled pictures: [computer](dough-helper/computer.png), [phone](dough-helper/phone.png).
- The older tests of the app, the panels, the phone and the sizes: their results are in the text of pull request 421.
- Found by the independent reading: a double click on "Make the cutter" could make the cookie far too large (160 mm for 120 mm asked), as the second click used the size from before the first. The button now waits until the new size is known; a test presses it twice, on the computer and on the phone.
- Not run: the full run of all tests, slicing, a print, a bake. Only a bake can prove the first guesses, and how well one test cookie predicts another size.

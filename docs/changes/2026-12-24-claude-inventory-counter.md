## Changelog

### 2026-12-24 - Inventory: what a print needs against what is left (W-71, second part)

- Before saving, each filament says "Needs ≈ 23 g, 310 g left": on Print, in the last step of Cookie Cutter and on the phone. "Take a full roll", "Needs a second roll" and "Not enough: ≈ 8 g short" are also said once over the save button. Saving is never stopped. The nearest colour of the same material that has enough is offered.
- It is never "enough" by a hair: where the estimate could be too low, it says "Tight: ≈ 23 g of 28 g left, check it in Bambu Studio". The margin depends on whether filaments change on the plate.
- Print: three filaments or more, one part after another, on a printer with two nozzles, say "over 110 g" with a warning, since that estimate is known to be far too low.
- "Saved, not printed yet": a saved file waits with its grams, each design once. "Printed" takes them off the filaments, "Did not finish" a share, both with Undo. What waits is counted in the next warning. With the folder on, it is the same on the phone and the computer (`saved-prints.json`).
- Filaments below 100 g are marked and named over the list; the number can be changed there.
- The estimate gives the grams of each filament. The time and weight of colour changes, by printer and nozzle, are those of W-70d (branch `claude/less-waste`), taken over word for word.
- The layers of the X2D count what the printer flushes by itself, so the grams of each filament and "Thrown away" are right there too.

## Test results

### 2026-12-24 - Inventory, the counter (W-71)

- Unit tests of the app, the tools and three packages: 1441 passed, 4 skipped. Types and lint are clean.
- After the margin was added: print orders, print look, Print tab and the counter 23 passed.
- Browser: `inventory-counter.spec.ts` 6 passed (computer, large letters with Verdana, phone, both themes, axe). Print, phone, My filaments, picker, quick reopen and Inventory: 45 passed. On the built app with its server and two browsers: 9 passed, one of them new (saved on the phone, "Printed" on the computer: taken off once, also in the file).
- Estimate against Bambu Studio 02.09.02.65, sliced and not printed: cookie sets on the A1 1 to 7 % too high in ten files. X2D in one colour 0 %, in two colours 8 % too low (before: 141 % too high). Painted figures, for each filament: large amounts up to 24 % too low, 17.9 g for 29.4 and 5.6 g for 13.3. The margins cover every one of these files.
- Known and not solved, but said in the app: a figure of three or more colours printed one part after another on the X2D needs far more than the estimate (307 g sliced, 107 g estimated), because the slicer flushes at every change. All parts together: 138 g sliced. The layers that the app reads from Bambu Studio have the right grams.
- The grams of each filament add 30 to 55 ms to making a file of 4,832 triangles.
- Not tried: a real phone, Safari, a real print weighed on a scale.

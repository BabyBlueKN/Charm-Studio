## Changelog

### 2026-12-23 - Print: how should the parts lie? (W-65, slice 6)

- **One choice for all parts of a split figure,** three names in one row: Best looking, Simple or Strong. Below it one short line says what the chosen one costs: support, marks where people look, wide layer lines, and the height of the tallest part. What the three do, with the costs of each, is behind the "?". All of it is an estimate.
- **Best looking** leans a rounded part so that wide layer lines leave the skin that people look at, and holds it with a support of our own that stands on the plate and touches hidden faces only. Where there are not enough of these it also holds the underside of the figure, and says so. Two eyes, arms or legs get the same, mirrored. A part leans only when that is clearly better: at least 1.5 cm² (about a thumbnail) and two fifths less of what spoils the look, after the price of the support and the height. A shell gets its brace or 45° support as before.
- **Simple** lays parts flat and firm. **Strong** lays a part so that its layers run along its thin places. When two come to the same, the page says so.
- **No choice lays a part so that it is likely to fall over.** Where nothing of ours holds it for a choice, it lies as for Simple.
- **One part by hand:** choose otherwise for one part under "Choose for one part". It is marked as chosen by hand, the choice for all leaves it alone, and one button gives it back.
- Each choice is one step to undo and is kept with the split. A split from before opens as it was and gives the same files until you choose.
- When a part would fall over however it is laid, the page says so.
- Cookie parts are not asked: the standard says how they lie.

## Test results

### 2026-12-23 - How the parts lie (W-65, slice 6)

- Simple shapes made in the tests: a rod with a thin neck is laid down for Strong, a box stays, a figure on a foot stands on it, a dome is not stood on its edge without its brace, a peg on a part is found as a narrow place, and skin that was painted anew or repaired counts as skin (`goalWay.test.ts`).
- The app's own code with both workers: nothing changes before a choice, one step to undo, a part by hand, kept and opened again to the same files (`goals.test.ts`). In Chrome the saved file is compared byte for byte before a choice, after undo, and after opening again (`e2e/print-ways.spec.ts`), and both themes, the keyboard, 1024 x 640 and Verdana are checked.
- Two real figures of 9 and 11 parts: all costs were known after 54 to 95 s and 83 to 127 s, on a busy computer.
- Support against Bambu Studio (A1, 0.2 mm Standard, PLA Basic, tree support), part by part, estimate and slice: 3.4 and 2.6 g, 2.0 and 2.0 g, 0.3 and 0.4 g for each of two arms. The estimate was fitted to these, so they do not prove it for other parts.
- On both figures Best looking came to the same as Simple. Strong lays one body and two arms down.
- **Not printed.** Whether a part stands, looks better or is stronger is not tested.

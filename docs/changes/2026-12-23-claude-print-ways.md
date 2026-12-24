## Changelog

### 2026-12-23 - Print: how should the parts lie? (W-65, slice 6)

- **One choice for all parts of a split figure:** Best looking, Simple or Strong. Each says what it does with these parts and what it costs: support, marks where people look, wide layer lines, and the height of the tallest part. All of it is an estimate.
- **Best looking** puts marks and wide lines where nobody looks, and gives a shell its brace or 45° support. **Simple** lays parts flat and firm. **Strong** lays a part so that its layers run along its thin places. When two come to the same, the page says so.
- **One part by hand:** choose otherwise for one part under "Choose for one part". It is marked as chosen by hand, the choice for all leaves it alone, and one button gives it back.
- Each choice is one step to undo and is kept with the split. A split from before opens as it was and gives the same files until you choose.
- When nothing we make holds a part the way it lies, the page says that it may fall over.
- Cookie parts are not asked: the standard says how they lie.

## Test results

### 2026-12-23 - How the parts lie (W-65, slice 6)

- Simple shapes made in the tests: a rod with a thin neck is laid down for Strong, a box stays, a figure on a foot stands on it, a dome is not stood on its edge without its brace, a peg on a part is found as a narrow place, and skin that was painted anew or repaired counts as skin (`goalWay.test.ts`).
- The app's own code with both workers: nothing changes before a choice, one step to undo, a part by hand, kept and opened again to the same files (`goals.test.ts`). In Chrome the saved file is compared byte for byte before a choice, after undo, and after opening again (`e2e/print-ways.spec.ts`), and both themes, the keyboard, 1024 x 640 and Verdana are checked.
- Two real figures of 9 and 11 parts: all costs were known after 54 to 95 s and 83 to 127 s, on a busy computer.
- Support against Bambu Studio (A1, 0.2 mm Standard, PLA Basic, tree support), part by part, estimate and slice: 3.4 and 2.6 g, 2.0 and 2.0 g, 0.3 and 0.4 g for each of two arms. The estimate was fitted to these, so they do not prove it for other parts.
- On both figures Best looking came to the same as Simple. Strong lays one body and two arms down.
- **Not printed.** Whether a part stands, looks better or is stronger is not tested.

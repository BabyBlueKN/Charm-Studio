## Changelog

### 2026-12-25 - Number boxes: what is typed right after another number is taken

- A number box showed the old number for about a millisecond after a new one was given, and was then drawn again. What was typed just then was added behind the old number (300, then 100, gave 300100, which was refused), so a figure could be opened at the size before. The box is now drawn once.

### 2026-12-25 - Touch up colours: what an independent review found

- **Bambu Studio project: each colour keeps its own filament** when another colour was touched up everywhere. Before, every colour after the one that was gone got its neighbour's filament, or the project could not be saved.
- **Done finishes the places that were clicked** and then closes; pressed once more, it leaves the rest. Before, clicks still waiting were dropped without a word.
- A click after Get your model ready changes one model, not two: what a plan is made on gets its colours when a plan asks for it.
- A design opened again looks for grooves on the shape before any touch, as it did when it was made.
- A place whose colour cannot be changed says so, not that the click was beside the model. The keyboard stays in the list of wrong patches.
- All sizes that decide what a touch takes are in `splitterDefaults` and kept with the design.

### 2026-12-25 - All stripes of a sleeve by one click, in two colours by turns (CX-69)

- **Touch up colours, Stripe: "All stripes, two colours by turns".** Owner, 2026-12-25, of the puffed sleeves of a figure: "the part on her shoulder should be 2 colors, purple and light pink". One click on a stripe gives it the first colour, the one beside it the second, and so on all the way round, each up to its grooves. Both colours can be chosen; without that the clicked stripe keeps its main colour and the others get what most of those beside it have. One step to undo.
- What it takes for a stripe: an area about as large as the clicked one, that meets its neighbour along a good part of its edge, and that is painted in the two colours or a mix of them. So a cuff, the chest, lace, hair and the dress beside a sleeve stay as they are (`packages/mesh/src/stripes.ts`, sizes in `splitterDefaults.fill.stripes`).

## Test results

### 2026-12-25 - Number boxes: what is typed right after another number is taken

- `mesh-size.spec.ts`, the figure of 1.9 m, failed on GitHub and here, on main as well: 3 of 6 times. The order of events in the browser showed why. After the change: 20 of 20 with that order looked at, and the whole file 4 times over without a failure (12 of 12).

### 2026-12-25 - Touch up colours: what an independent review found

- New: two kinds of step in `keptResults.test.ts` (from the store the same as anew, to the last bit), the next stripe after opening again, the filaments after a colour is gone, and three tests in `touchLeave.test.ts`. The sleeves, patches and strokes of `heal`, `fill` and `stripes` come out as before.
- How much faster a click is after Get your model ready was not measured.

### 2026-12-25 - All stripes of a sleeve by one click, in two colours by turns (CX-69)

- `fill.test.ts`: made-up sleeves of 10, 12 and 14 stripes, painted wrongly: after one click under 3.5 % of the stripes has the wrong colour, with the two colours chosen and with those it finds itself; the shape has no fault. `touch.spec.ts`: the switch and the second row of colours at four window sizes.
- Private figure of 829,518 triangles (not in the repository): one click on each of its two sleeves gives clean purple and light pink stripes in front, outside and behind; cuffs, chest and lace unchanged. 5 to 8 s for each click.
- **Tried and not taken: copying colours from the owner's reference picture.** The picture can be laid over the front of the model (outlines agree to 99.3 % after moving it locally), but its light and shade are colours too: shine became white and shade under the chin and the cuffs brown. It also shows 27 % of the skin only, and not the backs of the sleeves, where the wrong colours are. It may still serve to say which colour a whole area has.
- Typecheck, lint and build pass. Unit tests: 3,745 passed, 13 skipped. `touch.spec.ts`: 11 of 11 passed.
- Not tested: other figures with stripes. NOT printed.
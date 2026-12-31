## Changelog

### 2026-12-31 The plan says which parts may come out rough

- **Split it for me names the parts that are likely to come out rough, before anything is cut.** They hook into the parts beside them whichever way they come off, so their edges may tear. Each one has a small mark in the list, and a box above the list names them all.
- **"Leave these on"** takes them out of the plan with one press, and Undo brings them back. A single part can be ticked again in the list.
- **"How many parts?" leaves those on first** when fewer parts are wanted, the worst first, and only then joins others. Going back brings the same parts back. Under the slider it says "Left on:" with their names.
- The plan itself stays as it was: nothing is left on unless you press the button or move the slider. Parts you locked, renamed or changed stay as they are. That also holds for what you change while a new number of parts is still being worked out.
- A part without a mark can still come out rough: on six test figures the mark found 15 of 26 bad parts, and it also stood at 1 of 29 good ones. How it was tested is in `docs/research/HARD_PARTS.md`.

## Test results

### 2026-12-31 Parts that may come out rough

`packages/mesh/test/hardParts.test.ts` (4): a clasp round a column is told from an end and a slice that come off; the same for a larger print. `apps/web/src/split/hardParts.test.ts` (12, four of them for a name or a tick changed while a number is worked out or waits; these four fail without the repair): the button is one step, the slider goes down and back over the same parts, a drag is one step, what a person changed stays. `e2e/hard-parts.spec.ts` (1, with axe, light at 1280 px and dark at 768 px) on a doll made for the test, with a sash that hooks.

Ten signs were tried on 80 parts of six private figures that had been cut whole, and one was kept (`docs/research/HARD_PARTS.md`). The limit was chosen on the same figures. Looking a plan over takes about 2 s once and 0.3 s for each change, in the background. No print was made for this change.

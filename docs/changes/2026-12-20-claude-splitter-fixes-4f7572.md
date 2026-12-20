## Changelog

### 2026-12-20 - Split by colour and model check fixes from the lead's review of #173 (CX-35c)

- **The main colour is the rest, everywhere.** Split by colour now lists the colour that covers the most once the specks are gone first, the one the cleaning into parts treats as the rest. Before, when two colours swapped places after the specks were gone, an eye could be given a colour that was then cut off.
- **Two small patches that together are large enough to be a part stay one.** A patch that took a smaller one in is judged with it, by the area and edge they have together.
- **An eye is found also next to faces of a cut.** Whether a patch lies inside another no longer counts the edge it has along faces of a cut, which have no colour.
- **A colour that could not be cut out is named by its colour** ("The orange part could not be cut out…"): after the split the parts are numbered again, so the number from the list of colours could name a part that was made.
- **Check the model: "Show where" never stays at "Finding the places…".** When there is nothing to show it says so; a failure is said like any other, and a failure of the cutting library ends the model as elsewhere.
- **A change of size that is refused before anything changed (a flat model) keeps the model open**, with the reason; only a failure after the model began to change, or of the cutting library, closes it.
- **A click on the place of a drawn loop drops a late answer for the loop**, as drawing a new loop does.
- **Parts in one another after a split by colour are judged pair by pair**, with the same limit as after filling (0.01 mm³, or 0.1 % of the smaller part): slivers of rounding along many seams no longer add up to a refusal. What two shells shared is worked out once.
- Smoothing the rough places the check found says the right thing when none of them is on the surface any more.

- **After Codex review 1:**
  - **Colours that cannot be cut as shown are refused.** A colour mostly on places repaired or made smooth since the model was opened would be shared out between other parts when cut; split by colour now says so and asks to split first, then repair or smooth.
  - **Faces of cuts are never recoloured as specks.** The grouping now sees them however thin, so an eye on a cut part groups the same whether the cut across it is thin or wide.
  - **A part that is all faces of cuts gives no colours,** instead of an internal error.
  - **A colour that could not be cut out is named by the colour the list showed for it.** Previously it was named by its painted colour averaged per triangle, which could differ (white shown, "red" said). This also saves one full pass over the part per skipped colour.
  - **Background failures stay in their own lane.** When finding the places to show fails, only that is cleared; saving the parts at the same time stays busy. Opening another file that fails no longer leaves "Finding the places…" for ever.
- **After Codex review 2:**
  - **A colour that reads back as nothing is left out of the list.** A small colour only on repaired places, with faces of cuts all around it, could pass the check and come back with an empty choice. The other parts were made, but the saved steps could not be read again (1 part and no steps on reopening instead of 6 and 6).
  - **The check costs nothing on a model as opened.** When every triangle is one of the model as opened, each once and in order, a choice reads back exactly as made, so it is not checked; otherwise each colour's choice is read back once, without making it again.

## Test results

### 2026-12-20 - CX-35c, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 23 files, 235 tests. New: main colour first after specks; two small patches kept as one; an eye next to faces of a cut (these three fail on the code before); per-pair overlap (four blocks, three shallow seams pass, one deeper is found); colour names and skipped-colour wording.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 9.5 min.
- NOT TESTED in the browser: "There is nothing to show for this one", a refused change of size, a late loop answer after a click (state paths covered only by reading).

### 2026-12-20 - CX-35c after review 1, Windows

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 23 files, 238 tests. Three new tests (repaired main colour refused, eye grouped the same with a thin or wide cut face, a part of cut faces only) each fail on the code before this fix.
- NOT TESTED by an automated test: the background-failure and reopen paths and the skipped-colour name taken from the list (they need a worker that can be made to fail on cue; no such harness exists for the page state).

### 2026-12-20 - CX-35c after review 2, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 23 files, 239 tests. New: a red spot of 0.67 mm² on a repaired place, with faces of cuts around it, is left out and no colour comes back empty (fails on the code before). `rough.test.ts` "400 000 triangles in a few seconds" took 4.96 s once while other tests and a Chrome run were going on the same machine, and passed alone (10 of 10).
- PASS - Chrome `model-split clean-split`: 35 tests, 6.2 min.
- Follow-up, found by the review and there before this change: a colour only on the inside of a hollow part stops the cut with an internal error (`object.ts`); not changed here.

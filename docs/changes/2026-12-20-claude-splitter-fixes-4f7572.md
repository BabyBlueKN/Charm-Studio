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

## Test results

### 2026-12-20 - CX-35c, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 23 files, 235 tests. New: main colour first after specks; two small patches kept as one; an eye next to faces of a cut (these three fail on the code before); per-pair overlap (four blocks, three shallow seams pass, one deeper is found); colour names and skipped-colour wording.
- PASS - Chrome `model-split clean-split a11y tabs`: 44 tests, 9.5 min.
- NOT TESTED in the browser: "There is nothing to show for this one", a refused change of size, a late loop answer after a click (state paths covered only by reading).

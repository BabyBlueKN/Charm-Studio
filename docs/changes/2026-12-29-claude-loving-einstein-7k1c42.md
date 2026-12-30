## Changelog

### 2026-12-29 - Print: what the changes of color cost, and ways to save them (W-70d)

- One line under the orders says how many changes of color a painted plate has, what they cost in time and grams, and which part, and where it is clear which height, most of them are for. The parts and what is counted are behind its "?".
- The hints for another order and another way up show time and grams before and after. New: "Put this color on another plate", for painted parts that share no filament with the others. Nothing is done by itself, and each one has Undo.
- With "Fine" chosen, the page offers fine layers only on slopes that show, normal ones elsewhere, with the time won. Not where painted parts share a tower: their layers stay even.
- A way up is only offered when it needs no more support than now; before, 50 mm³ more was let through.
- The figures of the orders are worked out again after a part is left out of the plates.

## Test results

### 2026-12-29 - What the changes of color cost

- Unit tests on made-up posts: what the changes cost is within 15 % of the difference to the same part in one color; the part and the height that are named; alike parts get alike shares; plates with a color set apart; the words; the choice kept for each model.
- `tools/bambu/numbers.test.ts`: the 20 sliced files stay within 10 %, as the count itself is unchanged.
- Browser: `print-waste.spec.ts` (new) takes and undoes all four offers on two made-up bars, with the accessibility check in the light and the dark theme. The other print specs were run in Chrome.
- Not proven: no real print was timed or weighed, and no file with these choices was sliced.
- Pictures: `docs/changes/w70d/`.

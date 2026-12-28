## Changelog

### Print files say how much to purge at each change of color

- A print file with several filaments, saved from Charm Studio, opened in Bambu Studio with "Partial purging volume set to 0. Multi-color printing may cause color mixing in models." The file did not say how much of the last color goes out of the nozzle before the next one, and Bambu Studio then takes 0.
- Now every file says it: worked out from the two colors, more after black, and at least 650 mm³ between PLA and PETG. The same goes for a support filament of the same material (Bambu Support For PLA). A file that was opened with its own amounts keeps them; where it says 0, the amount is worked out as well.
- The times and grams shown for a plate, and the choice of the filament for an outside spool, now count with the same amounts, on a printer with two nozzles with those of the nozzle that changes.

## Test results

### 2026-12-28, purge amounts

- Against what Bambu Studio 02.09.02.65 works out by itself for five plates (48 changes of color, one and two nozzles): never under 0.9 of it, and at most 200 mm³ or 1.75 times more.
- Eight test blocks sliced in Bambu Studio with these amounts (A1 and X2D, 0.2 and 0.4 mm, 2 and 3 colors): a change takes 0.39 to 6.63 min, our estimate is at most 20 % off. On the A1 a change takes 5 to 39 % longer than with the amounts Bambu Studio works out itself, on the X2D up to 13 %.
- `purgeAmounts.test.ts` (4 tests) and a regression test in `project.test.ts`; without the fix the file has no amounts at all.
- Not tested: opened in the window of Bambu Studio, and printed.
- The plain shapes in three colours sliced again with Bambu Studio 02.09.02.65, now with amounts in the file: 116, 154, 290 and 310 g, where it was 113, 138, 268 and 275 g without. The estimate is within 12 % of each. `estimate.test.ts` holds the new weights; `roundTrip.test.ts` now asks for amounts worked out from the colours where it asked for none. Nothing printed.
- After the review by Codex: tests for amounts that differ between the two nozzles, for a file that says 0, for the 32nd filament, and that a file of one filament stays as it was.

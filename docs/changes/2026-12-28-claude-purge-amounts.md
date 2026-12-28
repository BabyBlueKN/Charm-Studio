## Changelog

### Print files say how much to purge at each change of color

- A print file with several filaments, saved from Charm Studio, opened in Bambu Studio with "Partial purging volume set to 0. Multi-color printing may cause color mixing in models." The file did not say how much of the last color goes out of the nozzle before the next one, and Bambu Studio then takes 0.
- Now every file says it: worked out from the two colors, more after black, and at least 650 mm³ between PLA and PETG. A file that was opened with its own amounts keeps them.

## Test results

### 2026-12-28, purge amounts

- Against what Bambu Studio 02.09.02.65 works out by itself for five plates (48 changes of color, one and two nozzles): never under 0.9 of it, and at most 200 mm³ or 1.75 times more.
- `purgeAmounts.test.ts` (3 tests) and a regression test in `project.test.ts`; without the fix the file has no amounts at all.
- Not tested: opened in the window of Bambu Studio, and printed.

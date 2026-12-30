## Changelog

### 2026-12-29 All connectors together

- 3D Splitter, Join: loose pegs, pins of two halves, 1.75 mm filament, built-in pegs, round pins, tapers and magnets now work side by side in one version. Upright or leaning, a hole keeps 1.2 mm to every side of the part, and 2 mm to the next hole.
- A peg or round pin made onto a small part that stands on a wider one, as an arm on a body: when it leaned outward, its hole came nearer to the top of the wider part than 1.2 mm (0.88 to 1.07 mm measured). The tilt stops earlier there now.
- A magnet and the peg or pin beside it keep 2 mm between them where there is room (1.3 mm before); the peg may be a little narrower for it. In a small joint they stand nearer, never with less than the wall.
- Pins of two halves stay upright, as a drill bit goes straight in.
- A flat back is no longer made where it would stand in the open, as a block between an arm or a glove and the body. That part is held as it was before; eyes with lashes, and flowers and other things up to 15 mm wide, keep theirs.
- Splits kept from before open as they were cut.

## Test results

### 2026-12-29 All connectors together

- `besideAll.test.ts` (6), measured on the finished parts: four posts 0.4 mm apart on one plate, three arrangements of a round peg, a pin of two halves, filament, a round pin and a magnet, upright and leaning three ways. No wall under 1.17 mm, no holes nearer than 1.97 mm, every part whole.
- `tiltWalls.test.ts`, `taperGap.test.ts`, `joinTilt.test.ts`, `pegs.test.ts` and `recipe.test.ts` passed together after the join. TypeScript, and ESLint on the changed files, passed.
- Kept splits, compared by hand with the code before: 264 joints of layouts 6 to 14, 94 of them leaning, with pegs, pins, tapers, filament and magnets, have the same values. Five kinds in layouts 6 to 11 are kept as a test.
- NOT TESTED: no print, no slicing, no real figure. Independent review pending.
- The panel of one joint is 44 px lower (760 px on a computer): the two rows for a loose peg stand as close as the others, and the line about loose pegs is short, with the rest behind its "?".
- An eye made into a ball is called a ball in the list of joints again, not by the flat back that its cut gave it.
- `deepBack.test.ts` (13): the filling under a lash lies in the open by 0.13 % of the eye. On a tongue 1.6 mm wide that stands up to 1.8 mm off a ball it was 8.5 mm3 (3 %), now nothing. More than 1 % (`deepInlay.openShare`), and no deep back is made.
- `flatBack.test.ts`: the same for a shallow flat back on a bar over an open groove: with more than 0.5 % in the open (`flatBack.openShare`) a bar 20 mm wide gets none, 12 mm wide it is filled as before.
- Measured on the saved parts of five real figures, each put back in its place: only what is filled under a part lies outside the figure before the cut. The other parts have nothing there but films without thickness, the same as in main.

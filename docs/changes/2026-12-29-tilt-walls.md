## Changelog

### 2026-12-29 Connectors that lean keep their walls

- 3D Splitter, Join, Tilt: a loose square peg that leaned toward an outside edge could come out through the visible skin (10 mm wide, 6 mm deep, 45 degrees: no wall left). Two round pins that leaned along the line between them could run into each other. Both are measured now on the hole as it leans, with its pointed end: 1.2 mm to every side of the part and 2 mm to the next hole, also of another joint, and to the pocket of a magnet.
- Where that does not fit, the tilt stops at the last whole degree that does, and the page says so as before ("It leans 35° here: with more, a wall would get too thin or the parts would not go together").
- In many places a peg can now lean a little further than before, as the wall is the same all round and no longer thicker at its corners.
- What had less room upright keeps as much as it had. The mouth of a hole, 0.4 mm wider for the first layer, does not count for the wall to the skin, as upright.
- Sizes: `splitterDefaults.pegs.wallMm`, and `betweenMm` (new). No size of the cookie standard changes. Tapers are as they were.
- Splits kept from before open as they were cut. New ones get peg layout 16, which older builds refuse.

## Test results

### 2026-12-29 Connectors that lean

- `tiltWalls.test.ts` (5), measured on the finished parts: the first two failed before (wall 0 and 0.37 mm; the holes of the two pins ran into each other). Loose pegs, square and round, a built-in peg, one and two pins, three ways to lean each: no wall under 1.17 mm, no holes nearer than 1.97 mm, and where the tilt stops one of the two is within 0.35 mm of its limit. A pocket for a magnet beside a peg.
- 160 joints of peg layouts 6 to 15, 80 of them leaning, compared by hand with the code before: the same to the last bit. Three are kept as a test.
- `joinTilt.test.ts` and `recipe.test.ts` passed. TypeScript, and ESLint on the changed files, passed.
- A joint that leans takes 0.3 to 1.9 s longer to make, measured on a busy PC. One that does not lean takes as long as before.
- NOT TESTED: no print, no slicing, no real figure. That these walls hold is not proven. Independent review pending.

## Changelog

### 2026-12-27 - 3D Splitter - Loose pegs, unless a built-in one prints well

Small pegs that are part of a part got damaged in real prints, and a peg under a part keeps it from lying flat.

- **By itself, by the printed size** (peg layout 10, `splitterDefaults.pegs.loose`): a peg is part of a part only when it is at least 5 mm thick and stands straight up, within 10 degrees, on a part that lies on a flat face. Anywhere else both parts get a hole, and the peg is a loose piece.
- **Few sizes.** Loose pegs are 10 x 16, 6 x 12, 4 x 8 or 3 x 6 mm, the largest that has a wall round it in both parts. They are bevelled at both ends and saved lying on their side, so that their layers run along them. There is one spare of each size, which the file name and the assembly sheet say.
- **Cuts make no square pegs any more** (cleanup 21). They say where one fits (`PegPlace`, `Connector.places`) and the joint gets it, also across a curved face. Connectors are switched on by themselves for that.
- **Small parts** stay flat, or in their own taper, without any peg.
- **To choose per joint:** "Loose peg" or "Built in", with the reason behind the "?".
- **Splits kept before** are made again with their own numbers and come out as they were. The newest layout applies once something new is cut in them or a connector is changed.
- Tapers, seats and round pins are still part of their part.
- The numbers are NOT TESTED in print.

## Test results

### 2026-12-27 - loose pegs - local verification

- New tests: `loosePeg.test.ts` (built in or loose by thickness, lean and flat face; sizes, spares, bevels; places on curved faces, from a real cut too; choices by hand; layout 9 as before) and one in `placedPeg.test.ts`. Tests of built-in pegs now ask for peg layout 9 and cleanup 20, so that they keep guarding splits made before.
- In the browser a cap split off a ball gets a loose peg by itself, then a built-in one by keyboard and a loose one again, in both looks, at 768 and 1440 px, with axe (`loose-pegs.spec.ts`).
- Whole suites run on GitHub for this pull request. NOT TESTED in print.

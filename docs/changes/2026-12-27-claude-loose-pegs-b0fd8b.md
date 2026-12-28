## Changelog

### 2026-12-27 - 3D Splitter - Loose pegs, unless a built-in one prints well

Small pegs that are part of a part got damaged in real prints, and a peg under a part keeps it from lying flat.

- **By itself, by the printed size** (peg layout 10, `splitterDefaults.pegs.loose`): a peg is part of a part only on the largest part of the figure, when it is at least 5 mm thick and stands straight up, within 10 degrees, as that part lies on a flat face. So arms, hair, flowers and other small parts never carry one. Anywhere else both parts get a hole, and the peg is a loose piece.
- **Two sizes.** Loose pegs are 5 x 10 or 3 x 6 mm, and 3 x 9 mm where a joint slopes, the largest that has 1.2 mm of wall round its hole in both parts, and larger on parts over 100 mm. They are bevelled at both ends and saved lying on their side, so that their layers run along them. There is one spare of each size, which the file name and the assembly sheet say.
- **Thin joints, such as arms,** get round holes of 2 mm for a cut piece of 1.75 mm filament, up to 4 mm deep in each part. Nothing is printed for them: the app and the assembly sheet say what to cut. Where one piece alone would let the part turn there are two if there is room, else the app says so. Where not even that fits the part is glued, and the joint says so.
- **In the middle.** Each piece of a joint, such as the two shoulders of a pair of arms, gets one hole in its middle, and all holes of a joint run the same way (`jointRoom.ts`). It stands beside the middle only where a part is too thin there.
- **Along the way of the cut.** The holes of a joint run the way the part came off in its cut, so that a part that several others hold still goes on, in the order of the cuts backwards (`cutWays.ts`). Before, such a joint got no peg and was called locked. Where that way has no room another is tried that the faces leave open.
- **Cuts make no square pegs any more** (cleanup 21). They say where one fits (`PegPlace`, `Connector.places`) and the joint gets it, also across a curved face. Connectors are switched on by themselves for that.
- **Small parts** stay flat, or in their own taper, without any peg. Where a person chooses a peg or a pin for one it is a cut piece of filament in both parts, so that both still lie flat; "Built in" does not count there.
- **The wall right at the seam** is looked at too: where a thin neck joined two wide parts, a hole could come through its sides (found by an independent review).
- **To choose per joint:** "Loose peg" or "Built in", with the reason behind the "?".
- **Splits kept before** are made again with their own numbers and come out as they were. The newest layout applies once something new is cut in them or a connector is changed.
- Tapers, seats and round pins are still part of their part.
- The numbers are NOT TESTED in print.

## Test results

### 2026-12-27 - loose pegs - local verification

- New tests: `loosePeg.test.ts` (built in only on the largest part, by thickness, lean and flat face; sizes by the room in the joint, in its middle; spares, bevels; filament in thin joints, two against turning, both shoulders of a pair of arms; places on curved faces, from a real cut too; choices by hand; layout 9 as before), `filamentPins.test.ts`, `cutWays.test.ts`, and one in `placedPeg.test.ts`. Tests of built-in pegs now ask for peg layout 9 and cleanup 20, so that they keep guarding splits made before.
- In the browser a cap split off a ball gets a loose peg by itself, then a built-in one by keyboard and a loose one again, in both looks, at 768 and 1440 px, with axe (`loose-pegs.spec.ts`).
- Tests that found one built-in peg now ask for it with peg layout 9, for splits kept before, and look for one loose peg with a hole in both parts beside it (`onePost.ts`: `onePost`, `oneLoose`). None was made easier. In `exactSizes.test.ts` a leaning loose peg is measured past the mouth of its hole, which leans with it: 0.150 mm at every side.
- The browser tests of the ring, of one joint by hand, of the assembly sheet and of magnets now expect loose pegs with their spare where they had built-in ones.
- Whole suites run on GitHub for this pull request. NOT TESTED in print.

## Changelog

### 2026-12-27 - 3D Splitter - Loose pegs, unless a built-in one prints well

Small pegs that are part of a part got damaged in real prints, and a peg under a part keeps it from lying flat.

- **By itself, by the printed size** (peg layout 10, `splitterDefaults.pegs.loose`): a peg is part of a part only on the largest part of the figure, when it is at least 5 mm thick and stands straight up, within 10 degrees, as that part lies on a flat face. So arms, hair, flowers and other small parts never carry one. Anywhere else both parts get a hole, and the peg is a loose piece.
- **Two sizes.** Loose pegs are 5 x 10 or 3 x 6 mm, and 3 x 9 mm where a joint slopes, the largest that has 1.2 mm of wall round its hole in both parts, and larger on parts over 100 mm. They are bevelled at both ends and saved lying on their side, so that their layers run along them. There is one spare of each size, which the file name and the assembly sheet say.
- **Thin joints, such as arms,** get round holes of 2 mm for a cut piece of 1.75 mm filament, up to 4 mm deep in each part. Nothing is printed for them: the app and the assembly sheet say what to cut. Where one piece alone would let the part turn there are two if there is room, else the app says so. Where not even that fits the part is glued, and the joint says so.
- **In the middle.** Each piece of a joint, such as the two shoulders of a pair of arms, gets one hole in its middle, and all holes of a joint run the same way (`jointRoom.ts`). It stands beside the middle only where a part is too thin there.
- **Along the way of the cut.** The holes of a joint run the way the part came off in its cut, so that a part that several others hold still goes on, in the order of the cuts backwards (`cutWays.ts`). Before, such a joint got no peg and was called locked. Where that way has no room another is tried that the faces leave open.
- **Cuts make no square pegs any more** (cleanup 21). They say where one fits (`PegPlace`, `Connector.places`) and the joint gets it, also across a curved face. Connectors are switched on by themselves for that.
- **Small parts** stay flat, or in their own taper, without any peg by themselves. A peg or a pin chosen by hand is made all the same, and the panel says that one this small often prints badly and that filament, or flat and glued, is better.
- **"Filament 1.75 mm" is a connector to choose** beside peg, pin, taper and none: for one joint, for all, in the plan, with the cutting tools and by the assistant. Only cut pieces of filament then hold the parts, in round holes of 2 mm in line in both, as deep on both sides, with 1.2 mm of wall; two where there is room, else the app says that the part can turn. It works on parts of any size, also on small ones that get nothing by themselves. Where it does not fit, the choice stays in sight, off, with the reason and what fits instead. On a joint with room for a printed peg it says so. At another height the hole stays 2 mm and the fit is judged anew. Nothing is printed for it: the app, the assembly sheet, the Bambu Studio project (its description) and the ZIP of parts ("Filament to cut.txt") say how many pieces to cut and how long.
- **The wall right at the seam** is looked at too: where a thin neck joined two wide parts, a hole could come through its sides (found by an independent review).
- **The order of hair and face** is worked out for each figure: both orders are thought through, and the one that leaves less seen skin further than 0.2 mm on the wrong side of its line is taken; about as good, it stays as the plan had it (`packages/mesh/src/pullOrder.ts`, `cleanOrder`). Only new plans: a kept split has its order in its cuts.
- **A top that arms go round** is planned as a front and a back, divided under the arms, where face and arms are one piece of skin, unless one piece is clearly cleaner. The skin stays whole, with no seam across the shoulders. Not tested in print.
- **A part divided inside its own colour** is cut as it was chosen (`dividedMark`). What brings the lashes of an eye along took it for one mark and drew it over the line into its other half. Only from cleanup 21.
- **The way a part comes off** is chosen by what lands on the wrong part; room for a peg only decides between ways about as good (`loosePull.pegWorth` 0.01 instead of 0.05), as pegs are glued in anyway. On one figure the skin on the wrong part went from 60 to 19 mm2 where the arms meet the chest.
- **The connector buttons** go on in a second row where large letters need it.
- **No splinters as parts:** a piece of what was chosen without any skin of the figure, up to 5 mm3, is left out like the other crumbs of a cut (from cleanup 21).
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
- Filament as a choice: `loosePeg.test.ts` (small parts, one joint and all, wall measured round and behind the holes, straight in and out, too thin, large, resized), `pegs.worker.test.ts` (fits or not, known before it is chosen), `filamentPins.test.ts`, `recipe.test.ts`, `magnetActions.test.ts` (undo and redo), `figure.test.ts` (description of the project); in the browser for one joint by keyboard and for all, with undo, the saved file and axe, in both looks at 768 and 1024 px, and where it does not fit (`filament.spec.ts`).
- Order and halves: `pullOrder.test.ts` (skin under a shelf, a hood before a face, a top between two arms), `figure.test.ts` (`cleanOrder`), `wholeMark.test.ts` (a half stays as chosen, also when the other half is off), `worker.pull.test.ts` (a kept split weighs room for a peg as before).
- Whole suites run on GitHub for this pull request. NOT TESTED in print.

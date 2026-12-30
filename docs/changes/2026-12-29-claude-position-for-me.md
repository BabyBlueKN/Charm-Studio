## Changelog

### Print: "Position for me" lays every part for the best print

- One button at the top of Print looks at every part of a figure from all sides, lays each the best way and says what it did, one line for each part: how it lies, what it stands on, how high it is, how much of what you see hangs, and a color with a word beside it (Good, Needs a foot, Rough below, Needs support, May fall over). Those that need a look come first. A click on a line shows the part. One Undo takes everything back.
- First a part has to print by itself: on no tip and no thin neck, not too tall for its foot, with nothing that begins in the air and no wide ceiling over nothing. Only then do looks count, then little that hangs and little height. The support of Bambu Studio is not counted and not switched on.
- When no side will do, it says so for that part and offers a joined foot, our own support, or a cut.
- A part that needs support on every side is not turned onto a side where much more of what you see comes out rough. One that prints by itself only on such a side is laid there, it is said, and "Lay it back" puts it as it was.
- What a person laid by hand stays, with "Lay it too" beside it. With a part clicked, "Only ..." lays just that one.
- A side that "Turn the part" found counts as found by the app, not as laid by hand.
- All of this is worked out, not proven by a print.

## Test results

### "Position for me", 2026-12-29

- `packages/mesh/test/wayUp.test.ts`: what begins in the air (not misled by holes, hollows or shells inside each other), and the largest joined ceiling. `coarser.test.ts`: a coarser copy to look at stays closed.
- `apps/web/src/export/position.test.ts`: made-up shapes like those of a plate on which three parts failed and the others came out. The three are called red with their real sizes; the sizes of those that came out by themselves are not.
- `apps/web/src/print/layAll.test.ts`, `layWords.test.ts`, `apps/web/src/split/goals.test.ts`: one step to undo, what was laid by hand stays, stopping, changes meanwhile.
- `apps/web/e2e/print-position.spec.ts`: the whole way in the browser.
- Not tested in print.

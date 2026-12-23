## Changelog

### 2026-12-22 - An open mouth gets a seat, and a strip under a tail its pegs (cleanup 8)

- **3D Splitter:** the open mouth of a figure, whose lip hangs in front of it, comes off with its teeth as one part, stands on a flat back and goes back into its own hollow in a straight line. Before, it came off with no connector ("held from all around"). The way out is leaned from the way the mouth faces until as little as possible lies in front of it. What the lip still hides stays on the body.
- **A long thin strip, or a sole, that has room behind it only here and there gets one square peg there, or two when it is long**, each starting from where the strip lies there. The list says "2 pegs to hold it in place". They hold it in its place; it is not made to be printed standing on them, so no support is given for it.
- Such a part that is held only by a splinter of its cut edge, at most half a percent of it, gives that splinter up and gets its pegs.
- An eye or a mouth is no longer cut so that it takes skin of something else with it, or leaves a piece of itself standing: the next shape that fits is tried.
- A part on pegs of its own gets no loose peg beside them, which pointed another way and kept it from going in. The peg list says "it has a connector of its own".
- **Splits kept before come out exactly as they were.** New ones are kept with cleanup 8 (7 is the number of a cut along drawn dots). A version from before says that it cannot open them.
- Known: a rim about 1 mm high along the lower lip keeps the colour of the mouth on the model, but is printed in the colour of the body. A deep mouth with nothing in front of it is cut as before.
- Nothing of this has been printed: how tight the seat and the pegs are is NOT TESTED.
- New: `packages/mesh/src/inlayWay.ts` with its limits in `splitterDefaults.inlayWay`; `splitterDefaults.inlayAstray`.

## Test results

### 2026-12-22 - An open mouth and a strip under a tail, Windows, Node and Chrome

- `packages/mesh/test/inlayWay.test.ts` (4, new), on a made-up head with a lip in front of its mouth and four teeth: cut along the way it comes out it is one part with all its teeth, both parts are sound, and pulled out by 0 to 30 mm the exact solids share less than 0.01 mm³; the lip keeps all its skin. Before, the same mouth was "held". Two mouths that no straight way lets out are refused. An eye and an open mouth with nothing in front of it are the same with and without the new check, to the last corner.
- `packages/mesh/test/placedPeg.test.ts` (8, new): a sole with a leg behind its heel, a pad with one post and with two, a strip under a curved tail, a sole with a small hook that is given up and with a large one that is not. `inlayOwn.test.ts` (2, new): a plug that came out through the toes of a foot, a claw left standing.
- `apps/web/src/split/worker.mouth.test.ts` (2, new), by the app's own worker code: mouth, strip and eye split off with cleanup 4 and 6 give the same points and triangles as the version before (six numbers, made with that version), and with cleanup 8 the mouth gets a seat and the strip two pegs; the check before printing finds nothing in the way of either.
- The new tests were run against the version before: 14 of them fail there, and the one that compares with it passes.
- All unit tests of `packages/mesh`, `packages/defaults` and `apps/web/src/split`: 646 passed, 3 skipped. Typecheck and lint of the changed files: clean.
- Chrome, `model-split` and `clean-split`: 56 of 56.
- A real figure in one colour, in Chrome: 13 parts as before, now all but the end of the tail with a connector. The mouth is 39 × 23 × 25 mm with all four teeth, on a flat back of 333 mm², and needs about 0.03 cm³ of support by the app's estimate. The strip under the tail is 37 × 112 × 31 mm and has two pegs 6 mm wide, 39 mm apart. "Check before printing" finds nothing, with loose pegs on and off; before, it named the mouth and the strip.
- A turtle, in Chrome: 11 parts, the same sizes, seats and support as before; the check finds nothing.
- The steps of the real figure in one colour, cut again with cleanup 6 by both versions: the same to the last bit, 11 of 11.
- Not tested: slicing, printing, and how the parts fit.

## Changelog

### 2026-12-22 - Claws lie flat on the plate (cleanup 9)

- **3D Splitter:** a claw that "Split it for me" takes off the front of a foot now has a flat underside, from its tip to the end of its plug, and lies on nearly all of it when it prints. Before, it narrowed to its plug from below as well, so that little more than its front edge lay on the plate and the slicer put support under it.
- The seam follows the edge of the colour more closely, and hardly any skin of the claw stays on the foot.
- The claw still goes straight in, with the same gap. It lies on a rim of the shelf 0.8 mm wide; inside the rim the shelf is sunk by the gap.
- With a wide plug and a wide gap the plug is drawn in, so that a wall of the foot about one printed line thick stays beside its hole.
- A claw too small for a plug gets straight walls and lies on most of its underside.
- **Splits kept before come out exactly as they were.** New ones are kept with cleanup 9. A version from before says that it cannot open them.
- Nothing of this has been printed: how the claws stand, and how tight they fit, is NOT TESTED.
- New: `packages/mesh/src/claw.ts` (`cutStanding` moved there from `inlay.ts`); `splitterDefaults.clawSeat`.

## Test results

### 2026-12-22 - Claws with a flat underside, Windows, Node and Chrome

- `packages/mesh/test/claw.test.ts` (15, new), on exact solids of a made-up foot with three claws: more than 97 % of each claw, seen from below, is level with its shelf (before: less than 10 %); the seam is on average less than 0.08 mm from the edge of the colour; the gap is the same beside, over and under the plug; the claw comes straight out; the foot stays in one piece with its shelf. Also with other gaps, rims, shelves and sizes. With the drawn-in wall taken out, its two tests fail: the foot loses 1.2 and 3.3 mm² of its skin.
- `apps/web/src/split/worker.claws.test.ts` (new), by the app's own worker code: claws split off with cleanup 6 and 8 are the same as in the version before; with cleanup 9 they lie flat.
- All unit tests of `packages/mesh`, `packages/defaults` and `apps/web/src/split`: 716 passed, 3 skipped. Typecheck and lint of the changed files: clean.
- A real figure in one colour (private), by the app's worker code: all six claws have 31 to 35 mm² on the plate (before: 2 to 4 mm² for five of them, 25 for one). By the app's estimate, not checked by a print, all six stand in PLA and PETG; before, one stood, two were wobbly and three could fall over in PLA. The check before printing finds nothing. Eyes, belly, mouth and the strip under the tail are the same to the last byte. Cut again with cleanup 8, all parts are the same as before.
- Bambu Studio, 0.2 mm layers, all six claws: first layer 29 to 32 mm² each (before: 8 to 10 mm² for five, 31 for one), and no support (before: support).
- A turtle, by the app's worker code: it has no claws in its plan, and all its parts are the same as before.
- Chrome, `model-split` and `clean-split`: 56 of 56. Both real figures were opened, split and saved in Chrome as well.
- Not tested: a print.

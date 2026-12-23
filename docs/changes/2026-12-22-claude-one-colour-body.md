## Changelog

### 2026-12-22 - Split it for me keeps a figure in one colour in one piece (CX-54)

- **When arms, legs, head and tail have the colour of the body, they stay on it**, and only what has a colour of its own comes off (owner, 2026-12-22): eyes, a mouth, a belly, the flame a tail ends in, and claws. The plan still offers the limbs, not chosen, and says why they stay.
- The colour has to cover at least half of the body without its limbs. A turtle, whose shell and belly cover most of it, is still split into its limbs as before. Light and shade painted into the colour of the body count as that colour.
- **Claws come off at the front of the foot only.** Each comes straight forward, above a shelf of 0.8 mm that stays on the foot and holds it from below; the sole stays on the body too. A claw goes in with a tapered seat and stands on its flat back to print.
- A flame is found by its colour and the neck behind it, also when it has more skin than its tail, and is cut at the narrowest place.
- A belly is called "Belly" in the plan, and the strip that goes on from it below the body "Underside".
- "Parts, at most" starts at 16 instead of 12, as six claws take six places.
- A split keeps the way and the height of each claw's cut with its step, so it comes out the same when opened again. Splits kept before are unchanged.
- Known: an open mouth with teeth, and a long curved strip as the underside of a tail, still get no connector and have to be lined up by eye. How well claws of this size hold is NOT TESTED in print.
- New: `packages/mesh/src/oneBody.ts`, its limits in `splitterDefaults.oneBody`; `cutStanding` in `inlay.ts`. KitCut was used for ideas only, nothing is taken from it.

## Test results

### 2026-12-22 - CX-54, Windows, Node and Chrome

- PASS - `oneBody.test.ts` (new, 12): shades, which limbs stay, soles and claws, the cut above the shelf, a flame with more skin than its tail, no flame in an eye or a stripe or without a neck. `worker.body.test.ts` (new): a made-up figure in one colour is planned and cut as described, six claws and two eyes each on a seat. `recipe.test.ts`: the way and the height of a claw's cut are kept, and wrong ones refused.
- PASS - all unit tests of `packages/mesh`, `packages/defaults` and `apps/web/src/split`: 567, 3 skipped.
- PASS - Chrome, the owner's two real figures (private, not in the repository), Split it for me and cut. The one in one colour: 13 parts, body in one piece, all six claws and both eyes on a seat and without support by the app's estimate, the belly on a plug with about 0.28 cm³ of support; mouth and underside without a connector. The turtle: 11 parts, as before.
- How much of the body without limbs has the colour of the limbs: 0.68 and 0.16 on these two, 0.38 on the made-up turtle.
- Chrome, the browser tests of the splitter: see the pull request.
- NOT RUN: slicing and printing.

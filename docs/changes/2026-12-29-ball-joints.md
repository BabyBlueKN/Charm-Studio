## Changelog

### 2026-12-29 Ball joints, to try

- 3D Splitter, Join, one joint, More options: "Ball joint, can be turned", marked "Try it: not proven yet". A loose piece with a ball holds the two parts: its peg is glued into the part that turns, and the ball is pressed into a round hollow in the other. The ball has a slit and is the spring itself, so nothing in the figure bends or wears. It is printed lying down, without support, with its layers along the neck.
- A slider for the size of the ball (5 to 12 mm), how tight it sits (1 to 3: only the loose piece changes, so that a joint that got loose gets a new piece), and "Let it tip further", which lets the seam open by about 2 mm. The page says how far it tips and turns, and a ring round the end of the part shows how far it reaches.
- Where a size does not fit, the page says why and offers the largest that does; where none fits, one round pin that turns.
- "Save the test plate": sockets for balls of 5, 6 and 8 mm, and for each two small arms, tightness 1 and 3.
- All sizes are in `ballKeyDefaults` (`packages/defaults`). No size of the cookie standard changes. Splits saved before open as they were; a split with a ball joint is refused by older builds, as splits with magnets are.

## Test results

### 2026-12-29 Ball joints

- `ballKey.test.ts` (8 tests, on arms made by code): the piece bends no more than 2 % when it goes in, checked by a second sum; it lies flat with no overhang over 45 degrees and its slit open; it goes in and turns without touching; three tightnesses in the same socket; the test plate. `ballWork.test.ts` (5): the loose piece in the list of joints, the ring, the size that fits, tipping once the seam may open, thin arms. All passed.
- With them the recipe, magnets, assembly sheet, pegs, locked parts, ball joints of before and the areas of the browser tests: 435 passed. TypeScript, and ESLint on the changed files, passed.
- Browser test `ball-joint.spec.ts` in Chrome (3): choosing, size, tightness (only the loose piece changes), tipping further, saved files closed, the test plate, opened again the same, back to automatic, Undo, the refusal with the size that fits, the pin where none does; axe and no sideways scrolling in the light theme at 1440 px and in the dark one at 768 px. All passed. `ball-eyes.spec.ts` (3) passed as before.
- Sliced in Bambu Studio, PLA, no support: the test plate takes 29 min and 9.0 g on an A1 with 0.4 nozzle, 91 min and 8.1 g on an X2D with 0.2 nozzle. The slit and the narrower mouth of the socket are there in both files. The only warnings are about the timelapse.
- A locked part: what was chosen for its ball joint cannot be changed, but a new cut through the part beside it is not checked against the joint yet.
- NOT TESTED: no print, no real figure. How hard it holds and how much it bends are worked out, not measured. No fit is proven. Independent review pending.

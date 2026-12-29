## Changelog

### 2026-12-29 Ball joints, to try

- 3D Splitter, Join, one joint, More options: "Ball joint, can be turned", marked "Try it: not proven yet". A loose piece with a ball holds the two parts: its peg is glued into the part that turns, and the ball is pressed into a round hollow in the other. The ball has a slit and is the spring itself, so nothing in the figure bends or wears. It is printed lying down, without support, with its layers along the neck.
- A slider for the size of the ball (5 to 12 mm), how tight it sits (1 to 3: only the loose piece changes, so that a joint that got loose gets a new piece), and "Let it tip further", which lets the seam open by about 2 mm. The page says how far it tips and turns, and a ring round the end of the part shows how far it reaches.
- Where a size does not fit, the page says why and offers the largest that does; where none fits, one round pin that turns.
- "Save the test plate": sockets for balls of 6, 8 and 10 mm, and for each size three small arms with their loose pieces, from loose to tight, and one spare of each piece. Every piece has a number, 1 to 9: an arm and what is glued into it have the same, and in front of each socket stand those that go into it. To be printed in PLA Tough+, the loose pieces solid.
- The mouth of a socket is two lines thick (0.9 mm). A body has to be 0.6 mm thicker for it than without.
- A lock keeps a ball joint as it keeps pegs: connectors off for all joints, a cut through the socket or beside it, and deleting the other part are refused with the same words. It is made again just the same when the part beside it is cut. A third part that is locked gives up nothing for the room to turn. A half that the other part does not touch has no line in the list.
- An assistant can choose it for one joint ("join", connector "ball", size and tightness), and is told each time that it is not proven.
- All sizes are in `ballKeyDefaults` (`packages/defaults`). No size of the cookie standard changes. Splits saved before open as they were; a split with a ball joint is refused by older builds, as splits with magnets are.

## Test results

### 2026-12-29 Ball joints

- `ballKey.test.ts` (10 tests, on arms made by code): the piece bends no more than 2 % when it goes in, also the tightest, for every 0.1 mm from 5 to 12 mm (1.87 to 1.98 %), checked by a second sum; it lies flat with no overhang over 45 degrees and its slit open; it goes in and turns without touching; three tightnesses in the same socket; the test plate, with a number on each piece that has plastic all round it. `ballWork.test.ts` (5): the loose piece in the list of joints, the ring, the size that fits, tipping once the seam may open, thin arms. All passed.
- `ballLock.test.ts` (8) and `lockedBall.test.ts` (5, the app's own code with both its workers): a locked part keeps its half of the joint to the last corner, also when the part beside it is cut and when the design is opened again; what would harm it is refused; a third part that is locked; two joints near each other keep a wall between them; the choice of an assistant. With them the recipe, assembly sheet, pegs and ball joints of before: 86 passed after the join with train 9. TypeScript, and ESLint on the changed files, passed.
- Browser test `ball-joint.spec.ts` in Chrome (4): choosing, size, tightness (only the loose piece changes), tipping further, saved files closed, the test plate, opened again the same, back to automatic, Undo, the refusal with the size that fits, the pin where none does; axe and no sideways scrolling in the light theme at 1440 px and in the dark one at 768 px.
- Sliced in Bambu Studio, PLA Tough+, A1 with 0.4 nozzle, no support: the test plate takes 59 min and 18.3 g, and its numbers can be read in the top layers. The loose pieces are solid; their slit was open in every layer of the same plate before the numbers were put on. The only warnings are about the timelapse.
- Still to do before this goes on for everybody: the Print page does not print the loose pieces solid by itself yet (`ballKeyDefaults.printAs`), and the list of settings that one part can have for itself has no way yet to draw its walls with a changing width.
- NOT TESTED: no print, no real figure. How hard it holds and how much it bends are worked out, not measured. No fit is proven. Independent review pending.

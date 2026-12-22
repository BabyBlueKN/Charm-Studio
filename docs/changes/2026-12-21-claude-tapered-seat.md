## Changelog

### Split off: a tapered seat for parts that lie in the surface (CX-40)

- A part that lies in the surface, such as an eye, a mouth or an area of colour, now gets a **tapered seat** (owner, 2026-12-20 and 2026-12-21). From its finished edge the side walls go inward and down at 45 degrees. Where the body has room behind it, they then go straight down as a plug; where it has less, the part ends flat there. The part is thick, has a flat back and prints face up on it with nothing under its face. The body gets the matching hole.
- The part and the body touch along the edge for 0.2 mm, so no hole shows beside the part. Further in, the hole is wider by the gap of the pegs (0.15 mm), and deeper than the part by the end gap (0.4 mm).
- Where the edge of a part lies higher than its lowest point, because the part follows a curve of the body, the walls there are steeper. So the back is flat all over, and such a part is thicker.
- Automatic chooses the seat for what lies flat in the surface. What does not lie flat keeps plug, rectangles or peg as before. A part that would get no connector that way ("held from all around", "no room") now gets a seat after all, if the body has room for one (owner, 2026-12-21: no eye without a connector and a thick back).
- "Tapered seat" can also be chosen by hand, in the connector list of a split and of each part of a plan, and through the assistant tools (`seat`). The plan says "Automatic (tapered seat)" for such a part before anything is cut.
- A part with a seat is made new from the model, so it no longer counts as "left as cut". What the old cut had given the part deeper than its seat goes back to the body.
- If a part with a seat does not pass the checks, it is done again without the seat before anything is left as cut.
- New numbers in `splitterDefaults.clean.sizes.seat`: walls 45 degrees, 2 mm deep before the plug or the end, at least 1.2 mm, flat end at least a quarter of the face and 4 mm², "flat" below 0.5. The plug is the existing 2 mm. **NOT TESTED in print: all of these are first guesses.**
- Limits: the wall leaves the surface 0.05 mm inside the edge that was chosen, so the part's face is that much smaller all round. A part smaller than about 4 mm across its flat end gets the old plug. A seat needs the face to be seen whole from one side; a patch that goes around a corner gets none. If the retry without a seat still finds nothing, the part can still end up without a connector.

## Test results

### 2026-12-21 · Tapered seat · Windows, Node 26

- New `packages/mesh/test/seat.test.ts`, 5 tests, all pass. Shapes are made in the test: a round patch chosen in the skin of a ball of 25 mm.
  - Patch of 6 mm radius: Automatic gives a seat 4 mm deep (2 mm slanted, 2 mm plug), hole 4.4 mm. All new faces of the part are the flat end, the plug or walls at 45 degrees. Face up on its end the support estimate is 0 and nothing touches its face. Part and body share no space, the part pulls straight out, the skin of the model is all there (over 99.9 %), and the missing volume is the room around the seat.
  - Hollow ball with a wall of 4.6 mm: flat end without plug, 2 mm deep. Wall of 3.2 mm: 1.2 mm deep. Wall of 2.2 mm with "Tapered seat" chosen: no connector, "no room". The hole never comes nearer than 0.7 mm to the hollow.
  - A band a quarter of the way around the ball (its ends 9 mm lower than its middle): seat with steeper walls, one flat end, support estimate 0.
  - A dome that stands out keeps its plug. Plug, None and the old behaviour without seat sizes are unchanged. Other sizes (30 degrees, 3 mm, gap 0.3) are followed.
- `npx vitest run packages/mesh apps/web/src/split apps/web/src/ai`: 37 files, 338 tests pass, 1 fails: `review.test.ts` "a small body that went missing". It fails the same way without this change (commit 5044ca8).
- `npx tsc -p tsconfig.json --noEmit` and `npx eslint` on `packages/mesh`, `packages/defaults`, `apps/web/src/split`, `apps/web/src/ai`, `apps/web/e2e` pass.
- Owner's Squirtle at 150 mm (private file, by script, the colour areas the plan finds, each split off and cleaned on its own):
  - Left eye: before, 986 mm³, "No connector: held from all around". Now a seat: 1417 mm³, 4 mm deep under the lowest point of its face, 6.8 mm at its thickest, flat end 195 mm². Best way up is on that end: support estimate 0 mm³, nothing touches the face.
  - Right eye: the same, 1444 mm³, 6.9 mm at its thickest, flat end 195 mm², support estimate 0 mm³.
  - Mouth: before "held from all around". Now a seat: 8478 mm³, 16.8 mm at its thickest (it follows the curve of the head), flat end 514 mm², support estimate 0 mm³.
  - Time for fill and connect of one eye: about 31 s, of which the seat takes about 3 s. It was about 19 to 25 s before.
- Not done: nothing was printed or sliced. No browser check: the e2e test `clean-split.spec.ts` was changed to expect "Tapered seat" for the painted eye but was not run. The retry without a seat has no test of its own. Self-review only, not an independent review.

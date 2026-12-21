## Changelog

### Plan the parts: a limb that comes out of another colour is cut where it goes in

- An arm, leg or tail whose own colour ends on the body near its joint (an arm that comes out of a shell) is no longer cut flat through the limb in the open. It comes off along the edge where the colours meet, with the stub that used to stay on the body. Owner, 2026-12-21: "the arms would be cut at the area where it enters the yellow shell", then the same for legs and tail.
- New `limbAtColour` (`packages/mesh/src/limbEdge.ts`). From the joint it follows the limb's colour onto the body, up to 3 times the radius of the joint. Where another colour begins, that is the edge. Where the limb's colour goes on over the body, the edge is closed along the shortest line across that colour (a smallest cut; a line near the joint counts a little less than one far away). The edge is then smoothed like the outline of an area of colour.
- The cut stays flat, as before, when less than 60 % of that edge lies along a change of colour (a limb of the colour of the body), when the joint already lies at a change of colour, or when more skin of the body than of the limb would come off. New numbers in `splitterDefaults.limbEdge` (reach 3, leastColourShare 0.6, mostStub 1, farther 0.5). NOT TESTED in print.
- `planCuts`: a limb candidate may carry `atEdge`. Its seam counts less where it lies along a change of colour (`colourSeamShare`), as the seam of an area of colour does. How it prints is still judged from the limb cut flat at the joint, which is only an estimate of the real piece.
- The plan item of a limb says where its seam is: `seam: 'flat'` or `seam: 'colour'` (also in the assistant's view of the plan). The list in the app says so in its hint.
- Cutting the plan: a limb with `seam: 'colour'` is cut along its edge as it is (`cutObject`), not filled and without a plug: its two faces mate. It is joined by pegs like the other limbs, one setting for all. If that cut cannot be made, the limb is cut flat at its joint as before.
- `packages/mesh/src/cleanSplit.ts` is not touched.

## Test results

### 2026-12-21 · Limb at the colour edge · Windows, Node 26

- New `packages/mesh/test/limbEdge.test.ts`, 6 tests, on a made-up body (30 x 30 x 60 mm, a shell of another colour) with an arm of 6 mm radius out of an opening of 11 mm radius:
  - The arm is taken with the ring of its colour around it (within 10 % of the ring's area), next to nothing of the shell, the whole edge along the change of colour.
  - With a strip of the arm's colour 6 mm wide going on from the opening over the body, the edge is closed across the strip: 4 to 10 mm of the edge lie in the arm's colour, and nothing higher than 6 mm above the opening comes off.
  - A body of the arm's colour, an opening out of reach, and a joint that already lies at a change of colour all give no edge: the cut stays flat.
  - `cutObject` cuts the arm off along that edge: two parts, the volume kept.
  - `planCuts` passes `atEdge` on and counts the seam less than the flat one.
- `npx tsc -p tsconfig.json --noEmit`: passes. `npx eslint packages/mesh packages/defaults apps/web/src/split apps/web/src/ai`: passes.
- `npx vitest run packages/mesh apps/web/src/split apps/web/src/ai`: 37 files, 339 tests pass, 1 fails: `packages/mesh/test/review.test.ts` "a small body that went missing". It fails the same way on commit 5044ca8 without this change, in this checkout.
- Measured on the owner's two figures (private files, 150 mm tall, run by a script outside the repository, not in the app):
  - Squirtle (393 778 triangles): both arms, both legs and the tail get an edge at the shell. Arms and legs: the whole edge along a change of colour (116 to 129 mm, 0 mm in the limb's colour). Tail: 108 mm along a change of colour, 38 mm in its own colour. Skin of the body that comes off with each: arms 588 and 695 mm2, legs 788 and 828 mm2, tail 1 703 mm2. The head stays flat (43 % of its edge along a change of colour). Finding an edge takes 0.15 to 0.45 s for each limb.
  - Squirtle, the five cuts made one after the other with `cutObject`: each gives two parts and passes the gates. 14 to 45 s for each cut in that script, which also ran `cleanSplit`; the app now cuts these without it, and that was not timed.
  - Support for each piece laid its best way (`bestWayUp`, an estimate): right leg 77 mm3, left leg 71, tail 530, left arm 668, right arm 240. Cut flat at the joint the same pieces need 0, 0, 353, 0 and 0 mm3: the flat face lies on the plate, the face along the shell does not.
  - Pegs (`pegParts`) on the five parts and the body: every joint gets two pegs (5 or 6 mm wide for arms and legs, 4 mm for the tail).
  - `cleanSplit` on the same cuts gives the arms and legs no connector of its own ("held" or "unsafe") and the tail a peg. This is why these limbs are joined by pegs.
  - Charmander (183 906 triangles): arms, legs, tail and head all stay flat, as before. Its arms are the colour of its body.
  - The planner still recommends only Squirtle's arms and head; legs and tail are offered, with the edge at the shell, but not ticked. Which parts are recommended was not changed here.
- Seen in pictures only: the edge of a piece has small teeth in places, and a leg takes a few slivers of the shell at its top, where the smoothed edge leaves the line of the colours.
- Not done: no run in the app or the browser (the worker, the store and the list were only typechecked), no test of the fall back to the flat cut, no slicing, no print. Self-review only, not an independent review.

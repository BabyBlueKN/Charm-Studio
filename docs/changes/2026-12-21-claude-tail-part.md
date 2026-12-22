## Changelog

### Split it for me: the tail is a part of its own, cut where it goes in under the shell (CX-41)

- Owner, 2026-12-21: the tail is a separate part, and the shell must not stay attached to it. Until now a tail was cut flat somewhere out along itself, and what was left of it under the shell went with the shell's rim, so the shell carried the tail's root.
- A tail is now cut like an arm or a leg: along the edge where its colour ends (`splitterDefaults.edgeCut.kinds` has `'tail'`), with the same cut behind the seam (`cutAlongLoop`): inward at 45 degrees to one flat floor, the recess 0.4 mm deeper than the piece and 0.15 mm wider beside the wall, touching only in the 0.2 mm strip under the seam, one peg across the floor. It comes off before the shell; the shell's rim then goes straight across where it sat. Only what is left of a limb cut flat still goes with the rim.
- New `limbLoop` (`packages/mesh/src/limbEdge.ts`) gives the plan the line, the way the limb comes off, and whether the line lies in a groove. The plan in `apps/web/src/split/worker.ts` calls it in place of `limbAtColour`, `edgeLoop` and `wayOffLoop` one after the other.
- A tail of the body's colour comes out from under the rim, which lies over a part of its root only: the rest of its edge is the shortest line across its own colour under it. So a tail needs less of its edge along a change of colour than an arm or a leg: new `limbEdge.tailColourShare` 0.35 (arms and legs keep `leastColourShare` 0.6).
- A limb that lies against what it comes out of, a curled tail against the back of a shell, has its edge in a groove, and a cut closed straight above the line is refused there. When the limb's skin leans out over more than `edgeCut.grooveShare` (0.5) of the line, the plan marks the cut `rim: true`, and it goes on outward through the groove as the rim of a shell does. The step that is stored is the same loop step as before (`loop.rim`); no recipe format, cleanup or peg layout changed, and saved splits replay as they were.
- When no such edge is found, or the cut along it fails, the tail is cut flat as before.
- NOT TESTED in print.

### Split it for me: the tail takes its root with it, as a foot (CX-41, second step)

- Lead review of the first step: on the owner's Squirtle 752 mm2 of the tail's blue stayed on the shell, the end of the tail's root, which runs on under the rim beyond the line the tail is cut along. No one flat floor lies behind a line round all of it.
- `limbLoop` now also finds that root: where the line was closed across the limb's own colour and that colour soon ends beyond it (at most `limbEdge.rootMost` 0.5 times the skin of the limb; a colour that goes on over the body is no root). It gives points round the root (`rootPoints` 96 ways, `rootOutMm` 0.3 outside its skin), ended at the plane through the line where the root's colour ends, `rootLift` 0.033 of the root's size beyond it.
- `cutAlongLoop` takes those points as a `foot`: what the rest has inside their hull and joined to the piece comes off with the piece, beside its plug. The rest gets a pocket round the foot, `curveCut.footGapMm` 0.5 mm all round. That is on purpose more than the plug's gaps (0.15 and 0.4 mm) and more than pegs are looked for across (0.45 mm), so that the plug alone seats the piece and the peg stays in the plug's floor. `footStop` is a plane the pocket ends at: the plan sets it `limbEdge.rootClearMm` 0.1 mm before the flat floor of the shell's rim cut, which has to stay whole.
- The foot is left out, and the cut made exactly as without one, when it is not joined to the piece, is larger than the piece, would leave less than 35 % of the plug's flat floor, would not come free the way the piece comes off, would leave the rest in pieces, or spoils the cut's checks or its recess.
- **Saved splits: CLEANUP is now 5** (`packages/mesh/src/cleanSplit.ts`, `apps/web/src/split/recipe.ts`). A foot changes what a cut along a line makes, so a loop step with a foot is kept as `loop.foot` (and `loop.footStop`) with `cleanup: 5` beside it (`loopStep`, `footsIn`). A version at cleanup 4 refuses a cleanup on a step that is no split off, so it refuses such a recipe and does not leave the foot out without a word. This version refuses a foot beside a cleanup under 5 or none, and a cleanup newer than it knows, and `recipeProblem` says which in plain words. Recipes kept at cleanup 1 to 4 have no foot and are read and made again as they were.
- Outside the scope first given for this task, by the lead's rule for saved splits: `packages/mesh/src/cleanSplit.ts` (CLEANUP 5, `footsIn`), `apps/web/src/split/recipe.ts` and its test, three lines of `apps/web/src/split/model.ts` (the import of `loopStep`, the step that is kept, the step that is made again), and `loopCut` in `apps/web/src/split/worker.ts` (two more arguments).
- NOT TESTED in print. The foot's pocket, the 0.1 mm of the body left between the pocket and the shell's floor, and the peg beside the foot are untried.

### Split it for me: the tail's peg stands the way the tail comes off, and the foot spares its neighbours (CX-41, third pass)

- Lead review of the second step: the tail's peg stood 19 degrees off the way the tail comes off, and the foot took a square bite out of the shell's white rim.
- Why the peg leaned: `pegParts` takes a joint's direction from all the faces the two parts meet in, the flat floor and the slanted walls round it. Where the foot leaves the plug the ring of walls is open, and what is left of it leans the sum (the foot's own faces were not in it, except where the pocket was stopped before the shell's floor and the foot lay against the body there).
- `pegParts` (from the new peg layout 3 on: `PEG_LAYOUT`) now sees the pocket of a foot: cut faces of the two parts across from each other further apart than they meet (over 0.45 mm, up to twice that), of at least 15 % of the joint's face and 30 mm2, on a face of at least 40 mm2 with a flat floor lying apart of at least 10 % of it. In such a joint the pegs stand square to that floor, which is the way the piece comes off. A joint without such a pocket is made as before; this is a rule on the geometry, as the pegs worker passes nothing else, so in a newly made split a joint without a foot that happened to have such faces would change too. A split kept with layout 1 or 2 keeps the pegs it had, and an older version refuses a recipe with layout 3 (lead review of this pass). None of the turtle's 11 other joints does, at three sizes.
- The pocket is no longer stopped before the shell's floor: the plan gives no `footStop` (`cutAlongLoop` and the recipe still take one). `limbEdge.rootClearMm` is gone.
- `limbLoop` ends the foot before skin of another colour that lies inside it (`limbEdge.rootOtherMm2` 15 mm2 of one colour or more) at a plane before that skin, when that costs at most `rootSpare` 8 % of the root's own skin, at most `rootPlanes` 6 planes. With the smaller foot the shell's rim cut passes without the stop.
- `cutAlongLoop` reports as `floorMm2` the flat floor that is left beside a foot, not the tool's.
- Only partly met: the white rim. A plane before the rim over the root would cost 21 to 27 % of the root's skin and the foot then no longer comes off with the tail, so the foot still takes a bite of the rim, narrower than before. Where the foot's outline crosses the skin its pocket shows as a gap of 0.5 mm; hiding that behind a ledge, and keeping the rim's skin whole over the foot, needs a cut of the foot's own outline and is not done here.
- Outside the scope first given, by the lead's rule for this pass: `packages/mesh/src/pegs.ts`.
- NOT TESTED in print.

### Split it for me: no flat cut where a cut along the line can be made, and a level peg for every limb (CX-41, last pass)

- In the app the owner's Squirtle still had its shell and its left arm cut flat, although both have a line to follow. A flat cut is what the app falls back to, and it did not say why. Two checks in `cutAlongLoop` refused them:
  - The left arm: making the recess wider cut one speck of 0.0014 mm3 loose. A speck under 0.05 mm3 (`SPECK_MM3`), less than a printer can lay down, is now left away.
  - The shell: 0.3 % of its flat floor was missing, where the pocket of the tail and the seat of an arm or leg cut off before go through it. For the rim of a shell, and only when the cut cannot be made with a whole floor, up to 1 % may now be missing (`RIM_FLOOR_OFF`).
  - Both only let through cuts that were refused before, so saved splits are made again as they were.
- The left arm then had no peg: its slanted walls lean the joint 14 degrees to one side (the legs 10), and along that way nothing slides. So peg layout 3 is now simpler and wider than the third pass says: wherever two parts lie apart in a flat floor, foot or no foot, pegs stand square to that floor (`FLOORED` in `packages/mesh/src/pegs.ts`; the pocket is no longer looked for), and the joint is seen from the smaller part, whatever their order. Layouts 1 and 2 are as they were.
- NOT TESTED in print.

## Test results

### 2026-12-21 · Tail cut where it enters the shell (CX-41) · Windows, Node 26

- New `packages/mesh/test/tailEdge.test.ts`, 7 tests, on two made-up figures:
  - A figure of about 110 mm (body, head, arms, legs, a tail of 5 mm radius low on its back, all of one colour) with a shell of another colour on its back whose rim lies over the upper half of the tail's root. As an arm the tail would stay flat (46 % of its edge along a change of colour); as a tail it gets its edge.
  - The tail comes off whole along that edge: both parts closed, the piece 0.85 to 1.4 times the rod, one flat floor smaller than what the seam goes round, a wall, the floor of the recess 0.4 mm under the floor of the piece (measured on the two meshes), the seam within 1.5 mm of the rim wherever the rim lies on the tail (more than 30 % of the way round), one peg across the gap.
  - The same figure turned by 90, 180 and 33 degrees about z (facing +x, +y and askew), the front found from the shape each time: the tail is found within 3 mm of the same tip, comes off the same way (within 11 degrees), and the piece, its floor and its line agree with the unturned one within 5, 20 and 15 %; floor gap 0.4 mm and one peg each time.
  - With `grooveShare` set under what this tail leans, the cut is marked for the groove, and cut that way gives the same piece on the same floor.
  - Two balls as body and shell with a groove between them and a tail out of the groove: the tail is cut first, then the shell along its rim, straight across where the tail sat. The shell has none of the tail's skin and under 3 % of what came off with it (slivers beside the seam), under 1 % of its own area in the body's colour; the tail has one peg, body and shell one.
- `npx tsc -p tsconfig.json --noEmit`: passes. `npx eslint packages/mesh packages/defaults apps/web/src/split`: passes.
- `npx vitest run packages/mesh/test/{tailEdge,curveCut,edgeLoop,limbs,limbEdge,pegs,inlay}.test.ts apps/web/src/split`: 13 files, 116 tests pass.
- Measured on the owner's Squirtle (private file, 150 mm tall, 393 778 triangles), by a script outside the repository that makes the plan's limbs and shell as the worker does and cuts them with `cutAlongLoop` and `pegParts`; not run in the app:
  - The tail's edge: 106 mm along a change of colour, 38 mm across its own colour under the rim; its skin leans out over 82 % of the line (arms 9 and 11 %, legs 0 %), so it is cut through the groove. Closed above the line the same cut is refused.
  - The tail part: 43.1 cm3, 26 x 70 x 44 mm (before: 27.6 cm3, 26 x 38 x 44 mm, with a flat face of 728 mm2 in the middle of the tail). Floor 263 mm2, 6.0 mm behind the seam, wall 472 mm2, floor gap 0.4 mm, gates pass. The seam lies at most 2.4 mm from the line, 2.2 % of it further than 1.5 mm. The wall could not be evened out (`even` false).
  - One peg between tail and shell, 8 x 8 mm, 6.2 mm into each part (before 13 x 13 mm in the flat face).
  - Skin of the tail's own colour that hangs together with the tail (7 756 mm2): on the tail part 6 873 mm2 (before 4 396), on the shell 752 mm2 (before 3 228), on the body 129 mm2 (before 132). Of the tail as the limb was found, the shell has 0 mm2 (before 742).
  - The shell's skin by colour, before and after, mm2: brown 13 665 and 13 637, white rim 6 011 and 5 977, blue 3 223 and 754.
  - The other cuts are as before: legs, arms and head unchanged; the shell's rim cut passes (seam 5.7 % further than 1.5 mm from the rim, allowed 10 %; before 4.1 %).
  - Support, estimated (`wayOf`, `bestWayUp`): the tail standing on its floor 895 mm3, touching 207 mm2 of skin that shows; laid its best way 339 mm3 and 229 mm2. Cut flat it needed 6 mm3 and 9 mm2. The shell 20 337 mm3 (before 19 594).
- Still open: 752 mm2 of blue stay on the shell. It is the end of the tail's root under the rim, a wedge below the 45 degree wall of the cut: on this model the tail does not run into the body there but ends in a cap under the rim, and the seam is where it goes in under the rim. A cut along the whole of the tail's contact (found with a longer reach) is refused: that line bends round the rim and has no one flat floor behind it.
- Not done: no run in the app or the browser (the worker's plan was typechecked, and its calls were run by the script only); the fall back to a flat cut when the tail's cut fails was not run; no slicing, no print. Self-review only, not an independent review.

### 2026-12-21 · The tail's root as a foot, cleanup 5 (CX-41, second step) · Windows, Node 26

- `packages/mesh/test/tailEdge.test.ts`, now 12 tests (5 new):
  - Two balls as body and shell and a tail of a colour of its own along the bottom, whose root runs on forward and ends in a cap: `limbLoop` finds the root (all of the tail's colour beyond the line, nothing else) and points round it. That root lies straight behind the plug's floor, so the cut leaves it out, and its parts are the very same triangles as with no foot asked for, and as with the call a recipe kept before makes. The figure whose tail has the body's colour has no root.
  - A block with a round post, cut off along the line it stands on, with a square column under it as its foot: the column comes off with the post (its volume within 3 %), both parts closed, the rest keeps none of the skin at the column's end, the pocket is wider than the column by the foot's gap, the floor gap is 0.4 mm, and one peg stands square to the floor across that gap, beside the foot.
  - With a plane to stop at, the pocket ends there and the foot is whole.
  - A foot that would take all of the floor, leans away under the block, lies beside the post, or has under 4 points: left out, same triangles as without.
  - `footAbove` on a cube.
- `apps/web/src/split/recipe.test.ts`, 26 tests (1 new, 1 changed): a foot is kept only with cleanup 5; with cleanup 1 to 4 or none it is refused and `recipeProblem` says why; a cleanup one above the newest is refused with its reason; a cleanup on a loop step without a foot stays damaged; recipes with a split kept at cleanup none, 1, 2, 3, 4 and loop steps without a foot read back exactly as kept. `packages/mesh/test/inlay.test.ts` no longer pins CLEANUP to 4.
- `npx tsc -p tsconfig.json --noEmit`: passes. `npx eslint packages/mesh packages/defaults apps/web/src/split`: passes.
- `npx vitest run packages/mesh/test/{tailEdge,curveCut,edgeLoop,limbs,limbEdge,pegs,inlay}.test.ts apps/web/src/split`: 13 files, 122 tests pass.
- Measured on the owner's Squirtle (private file), by the same script outside the repository as before, with the foot and the pocket's stop made as the plan makes them; not run in the app. Before is the first step (commit b422acd3):
  - 150 mm tall: the root is 897 mm2 of skin, 64 points round it; the foot is 4.5 cm3. The tail part 47.6 cm3, 26 x 84 x 44 mm (before 43.1 cm3, 26 x 70 x 44 mm); plug as before (floor 263 mm2 by the tool, 6.0 mm deep, floor gap 0.4 mm, gates pass, seam 2.2 % further than 1.5 mm).
  - Blue of the tail on the shell: 0 mm2 (before 749); all blue on the shell 4 mm2 (before 752). On the tail 7 577 of 7 756 mm2 (before 6 873), on the body 118 mm2 (before 132).
  - The shell's skin by colour, before and after, mm2: brown 13 637 and 13 566, white rim 5 992 and 5 867, blue 752 and 4. The foot takes a bite out of the rim with it: the tail part carries 118 mm2 of white, 97 of brown, 48 of yellow and 117 of the dark lines (before 18, 27, 0 and 0), so the rim has a notch behind where the root passes, closed by the tail.
  - The shell's rim cut passes after it: seam 2.4 % further than 1.5 mm from the rim (before 4.1 %, allowed 10 %).
  - Peg between tail and shell: one, across the 0.4 mm gap of the plug's floor, 6 x 6 mm, 4.7 mm into each part (before 8 x 8 mm, 6.2 mm). It stands 19 degrees off the way the tail comes off (before 2 degrees): where the pocket stops before the shell's floor the foot lies against the rest, and those faces count in the joint. Open.
  - Support, estimated: the tail laid its best way 495 mm3 touching 299 mm2 of skin that shows (before 339 and 229); the shell 7 590 mm3 its best way (before 20 718, on its floor).
  - 100 mm tall: foot 1.25 cm3; blue on the shell 14 mm2 (without the foot 302); rim cut passes (1.5 %; without the foot 5.1 %); one peg 3 x 3 mm, 2.5 mm into each part. With a lift of 1 mm fixed in place of a share of the root's size the shell's rim cut failed at this size and the shell was cut flat; that is why `rootLift` is a share.
  - 200 mm tall: foot 10.5 cm3; blue on the shell 8 mm2; rim cut passes (2.9 %); one peg 10 x 10 mm, 5.2 mm into each part.
  - The tail's cut forced to fail at 150 mm: the tail is cut flat out along itself as before CX-41 (26 x 38 x 44 mm, face 728 mm2), the shell's rim cut still passes (4.1 %), and the shell keeps the root (blue 3 223 mm2). The split as a whole does not fail.
- Dead ends, measured at 150 mm: a foot of all the root's hull, or ended 2 mm beyond the plane, goes through the shell's floor and the shell's rim cut is refused (it falls back to a flat cut); a foot ended at the shell's floor leaves a web behind it that it catches on, and is left out; a foot that lies in the rest without a pocket takes the peg into the foot; a pocket of the plug's 0.15 mm makes the joint count as seated, with no peg.
- Not done: no run in the app or the browser (typechecked; the worker's calls were run by the script only); only one real model; no slicing, no print. Self-review only, not an independent review.

### 2026-12-22 · CX-41, last pass

- Correction: an earlier note in this branch gave the order of the parts as the cause of the tail's 6 mm peg in the app. The order made a difference, but the peg is 6 mm in the app after that fix as well: 6 x 6 mm, 9.4 mm long. The 8 x 8 mm of the second and third pass was measured on a script's cuts, whose parts differ a little (its tail 46.1 cm3, the app's 47.6).
- On the app's own parts of the owner's Squirtle at 150 mm, one peg each: shell 20 mm wide, head 20, legs 17, right arm 15, left arm 14, tail 6. Eyes and mouth have a tapered seat and no peg.
- Each part moved out along its peg in steps of 0.5 mm, its peg in it, against each other part: legs and tail touch nothing; the arms and the shell graze a neighbour by at most 0.29 mm3. The shell goes on before the tail, and the head before the eyes.
- New tests: a speck is left away and a larger piece still refused; a rim is cut with 0.5 % of its floor missing and refused with 3 %; a peg behind an uneven edge stands square to the floor in both orders, and layout 2 keeps its leaning one.
- Known: a notch in the shell's white rim where the tail's root goes under it, a 0.5 mm gap round that root, and 139 mm2 of other colours on the tail.
- After the merge of main (PR 197 to 199): types, lint and build pass; unit tests 1781 passed, 7 skipped, 2 timed out under load (cutter, duolock) and pass alone; `model-split` in Chrome 46 passed.

### 2026-12-22 · Combined with sharp corners (PR 202) · Windows

- A cut along drawn dots is judged by its own cleanup number (7), every other cut by `CLEANUP` (5). Without that, a model with a drawn cut would have been refused as made by a newer version. New test: a drawn cut at 7 and a cut with a foot at 5 in one model read back unchanged.
- New test: the pegs of a drawn cut with sharp corners stand square to its flat floor, in either order of the parts.
- Unit tests of the 3D Splitter page and of the cuts, pegs, inlays, tail and corners in `packages/mesh` pass; typecheck and lint pass. The browser tests are left to CI. Nothing sliced or printed.

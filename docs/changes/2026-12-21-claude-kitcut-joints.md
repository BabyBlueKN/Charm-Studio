## Changelog

### 3D Splitter: seams in the model's own lines, one big peg per flat joint, eyes and mouth as inlays (Claude, on `claude/auto-split-parts`)

Owner, 2026-12-21: split as the KitCut add-on for Blender does. The seam goes where the model already has a line, the cut face is flat and the part prints on it, each face gets one big square peg with a slanted top, and a small region is cut straight back to a set depth with a flat bottom. Nothing here has been printed.

- **A limb's flat cut lies in the line where it joins the body** (`packages/mesh/src/flatCut.ts`). A triangle lies in a line when a change of colour is within 1.5 mm of it or when it lies in a crease (the skin rises around it by 0.2 mm per mm or more; edges that stand out are no line) (`lineOf`). The skin is followed from the limb toward the body up to such a line; where the line goes at least 60% of the way round and lies within 0.4 joint radii of one plane, it is the ring of that joint (`lineRing`). Its plane is tried beside the planes around the joint (turned 15°, 30°, 45° to eight sides, moved up to one radius either way), and what a seam costs is how far it lies from the ring on average. The best plane is then turned and moved finer (6°, 3°, 1.5°; 0.1, 0.05, 0.025 radii) toward the ring for as long as the limb prints as well. Without a ring, a seam along a change of colour still counts for a plane, as before.
- **A limb that prints better lying another way is cut in the line and said to lie that way.** When a face in the line needs support under the limb standing on it, but the limb closed by that face needs none lying on at least 20 mm² of itself (a leg on its sole), the line is taken. The plan then gives the support for that way and says "it prints lying on its own flat side, not on the cut face". A way that would balance the part on an edge does not count.
- **No plane is taken whose cut would run on through more than the limb**: the line in which the plane really goes through the skin at the seam must go round at most 1.3 times the area the seam does, and 20 mm². On the second test figure one arm's plane had cut through the chest as one face (3505 mm² for a seam of 527 mm²); the next best plane is taken now.
- **The shell stays one plane**, and the plan now says how far its seam lies from the shell's edge. Two other cuts were built, measured and taken out again; see the test results. `shellMostBite` is 0.28 (was 0.25): with the limbs cut in their creases the plane takes 27% of the shell's area in body skin on the turtle; a belly painted on a round body measures 30% and still is no shell.
- **One large square peg in the middle of each flat face** (`packages/mesh/src/pegs.ts`, `splitterDefaults.pegs.big`). A face where a plane cut two parts apart gets one peg: the widest square from 20 mm down to 3 mm, in whole millimetres, that leaves 1.2 mm of wall around its hole, as near the middle of the face as it fits, its sides along the face where the face is longest. It goes 0.75 times its width into each part, 0.5 where that does not fit, 12 mm at most. Its ends and the ends of its holes are slanted at 45° on every side, to a point where the depth allows that with 2 mm left straight, so a part standing on its cut face prints the roof of its hole without support. Two parts that meet in several flat faces (the halves of a ring) get one in each. Faces that are not flat keep the small pegs. The pegs are loose and glued in, with a hole in each part, as before; gap, end gap, wall and mouth are the existing defaults.
- **An eye or a mouth is cut straight back as an inlay** (`cutInlay`, `packages/mesh/src/inlay.ts`, `splitterDefaults.inlay`): along its own outline, followed in steps of 0.5 mm and smoothed, straight back along the way it faces to a flat back 3 mm behind its lowest point (2 mm or 1.2 mm where the body has no room for more with 0.8 mm left behind it). The lower edge of the back is slanted at 45° over 0.8 mm and the hole has the same slant, a tapered seat that centres it; above the slant the hole is wider by the peg gap, except for 0.2 mm at the surface where the two touch. It prints face up on its back. Automatic uses it for a single object that is under 3% of the part's skin; what stands out more than 0.6 times the width of its face, faces every way, or has no room behind it is cut as before (`cleanSplit`). The plan suggests a tapered seat for such small areas. A split by colour (several at once) is not changed.
- Defaults: `flatCut.turns` no longer has 60°, `flatCut.moves` goes out to one radius toward the tip as well.

Known limits, not hidden:

- A big peg's room is first judged as a circle around its corners, so on a long narrow face it is narrower than the widest square that would fit (6 mm on a face 12 mm wide).
- Joints between two parts that are held already through a third (an arm that touches body and shell) get no second peg: "held by the other parts already".
- Planning the limbs of the turtle (394 000 triangles) takes about 15 s in the worker, the head about a third of it.
- The 28% for a shell is close to what the turtle measures (27%).

### 3D Splitter: an arm or a leg is cut where it goes into the shell, tapered inward to a flat face with one peg (Claude, on `claude/auto-split-parts`)

Owner, 2026-12-21: "All 4 legs should have been cut where it enters the shell, then the same tapered extend inward then connect using peg." Nothing here has been printed.

- Split it for me now cuts an arm or a leg that goes into another colour along the edge of that colour (`limbAtColour`), not flat: the seam lies 0.5 mm outside that edge, and behind it the cut runs inward at 45 degrees to a flat floor (`cutAlongLoop`), which takes one large square peg. New `edgeLoop` and `wayOffLoop` (`packages/mesh/src/edgeLoop.ts`) turn the edge of an area into the closed line for that cut and give the way the piece comes off. Sizes in `splitterDefaults.edgeCut`.
- The plan item carries the line and the way (`edge`), and the flat plane as before for when the cut cannot be made; the cut is a new recipe step (`loop`: the points and the way), replayed by the worker's `loopCut`. The plan says in words what is done, and the toast names a part that was cut flat instead.
- `cutAlongLoop` measures its seam only on skin, so a line may cross the face of an earlier cut.
- `splitterDefaults.pegs.big.flat` 0.9 to 0.6, so that a floor with its 45 degree wall counts as one flat joint and takes one peg in the middle.
- The shell is still cut flat by one plane. The cut along its rim is worked out and refused, and the plan says why: see the test results.

### 3D Splitter: the shell is cut along its rim, tapered inward to a flat face with one peg (Claude, on `claude/auto-split-parts`)

Owner, 2026-12-21: "The back shell should also be tapered inward then flat, then connect using pegs." Nothing here has been printed.

- Split it for me now cuts a shell along its rim, in the groove where it meets the body: the seam lies in that groove, behind it the cut runs inward at 45 degrees to a flat face inside the shell, and the body comes out of the shell with a plug that stands on that face. One large peg joins them. The flat cut by one plane is kept for when the rim cut cannot be made, and the toast names a shell that was cut flat instead.
- Why the rim cut was refused before ("joined to the part beside the loop"): what the flat cut of the tail leaves on the figure, the root of the tail, is joined to the belly in front of the rim and to the underside of the shell's bead behind it, and the groove of the rim goes through under it. No cut along the rim alone can part shell and body there. The check was right.
- `cutAlongLoop` has a second way to close its tool (`groove`, `packages/mesh/src/curveCut.ts`): no collar and no lid over the loop, but all that lies over the wall inside the loop, and outside it all that lies over a sheet that goes outward from the loop the way the groove opens there (read from the skin within 2 mm, evened over 3 mm, rising by 75 and falling by 45 degrees at most, 12 mm far). The sheet lies in the air of the groove whichever way its sides lean, and cuts through what is joined to both sides across it. Up to a tenth of the seam may then lie further from the rim than 1.5 mm. Sizes in `splitterDefaults.edgeCut.groove`.
- The plan gives a shell its rim line whenever it has one (it no longer asks that the body faces the eye along the rim), and the cut is a `loop` step with `rim: true` in the recipe, replayed by the worker's `loopCut`.
- Fixed in the cut closed by a lid: a flat lid has corners only at its edge, so a piece held to the rest beyond the lid was not seen, and a flat loop round a whole part gave a 2 mm slice as the piece. The middle of each triangle of the lid is measured now.

### Main merged in (W-62, CX-35e, CX-36), 2026-12-21

- Merged main into CX-37. Recipes keep the new steps of both: Enhance and Divide in two (CX-36), what each step made and `checked` (CX-35e), and the `seam` and `loop` steps and pegs chosen by hand of CX-37. Divide in two does not offer the tapered seat (`DIVIDE_CONNECTORS`): it is for what lies in the surface.
- Dropped from this branch: the smoother edge of a plain split-off (`splitterDefaults.outline`, `objectOutline.test.ts`, and the even cut just off the skin). Main's smooth seam (CX-35e) does that job, and main requires that a split kept before is made again exactly as it was; both changes broke that (three tests in `colourSeam.test.ts`). `packages/mesh/src/object.ts` is main's.

### Link lines to a part in its seat, 2026-12-21

- A part split off with a tapered seat (`cleanSplit`, Automatic) is cut with room on every side, 0.4 mm under its end, so it met nothing within 0.01 mm and had no line to the part it came from when the parts are apart. `joinsOf` takes how near cut faces must lie (`touchMm`); the lines in the 3D Splitter look as far as the peg gap or the end gap, whichever is larger, plus 0.05 mm. Pegs still go by 0.01 mm.
- New test in `pegs.test.ts`: two halves of a block 0.3 mm apart are joined at 0.45 mm, not at 0.25 mm or by default. e2e `click objects, grow and shrink them` (Chrome, light 1440 and dark 1024) failed on 2 lines expected, 1 found, and passes now.

### Limbs named in the figure's own frame, 2026-12-21

- Lead review of PR 177: `findLimbs` took every figure to face -y, so on a figure facing +x its +y arm was a tail and the other "other", and on one facing +y a snout was a tail. It now judges kinds in the figure's own frame (z up): `findLimbs(mesh, { front })` takes the way it faces in the ground plane; without it the front is found from the shape (`frontOf` in `packages/mesh/src/limbs.ts`): of the main ways of the skin in the ground plane (and every 15 degrees), the one across which the limbs best mirror each other is left to right; then feet pointing forward, a head on top leaning forward, and a level limb in the middle (a tail behind, lower than the head) vote for which end is the front; with no vote the front nearest -y is kept. Facing -y everything is as before (the figure's left is +x).
- Each `Limb` now carries `front` and `centre`; `sideOf(tip, centre, front)` (exported) gives 'Left' or 'Right' as the figure sees it, for naming sides in the app (not yet wired: `apps/web/src/split/worker.ts` still names by x).
- Limits: a figure not the same on both sides, lying down, or with no foot, head on top or tail to tell its ends apart can be read the wrong way round; give `front` then. A snout on a head with no head on top is told from a tail only by being the thickest level limb.

### A recess is always deeper than what goes into it: inlays, limbs and the shell (review of PR 177), 2026-12-21

Owner rule: a recessed channel is always deeper than the male end that goes into it; the parts are glued. The first layer of a part spreads on the plate, and a part that stands on the flat face it is seated on must not be held out of the surface by that.

- **Inlay (eye, mouth), `packages/mesh/src/inlay.ts`.** The hole was the exact complement of the plug at its back and its slant. Now, as the hole of a tapered seat (`seatOf`): the floor of the hole lies `max(endGapMm, gapMm)` under the back of the plug, the slant of the hole stands the gap back from the slant of the plug, square to it, and goes on down to that floor, and the upright walls keep their gap. The two still touch for `ledgeMm` along the edge at the surface, so the seam is as tight as before. `behindMm` of the body now has to stay behind the floor of the hole, not behind the back of the plug. The plug itself is unchanged. New size `InlaySizes.endGapMm`; `splitterDefaults.inlay.endGapMm` 0.4 (the number of the pegs).
- **Cut along a loop (limb, and the shell's rim through its groove), `packages/mesh/src/curveCut.ts`.** The recess left in the rest was the exact complement of the piece. Now the rest loses besides all that lies between the wall as cut and the same wall moved into the rest by `gapMm`, square to it, and between the floor and a floor `max(endGapMm, gapMm)` under it. Under the loop, within `ledgeMm` of it seen along the cut, the two walls still touch, so the seam on the skin stays where it was drawn. The piece is unchanged, and the gates are run on the two as they fit exactly, before the recess is widened; the widened rest must pass `checkMesh` and stay one solid, else the cut throws. New sizes `CurveCutSizes.gapMm`, `endGapMm`, `ledgeMm`; `splitterDefaults.curveCut` has 0.15, 0.4 and 0.2 (the numbers of the pegs and of the seats; a test keeps them equal), and the worker gets them through `...splitterDefaults.curveCut`. `CurveCut.floorGapMm` says how deep the room under the floor is; `CurveCut.gates` are those of the exact fit.
- **What this changes for the user, and what is open.** Nothing stops a plug in depth any more but the glue and the eye: an inlay pushed in goes 0.21 mm under flush (the gap times root 2) before its slant meets the slant of the hole. Where the cut of a groove goes on outward through what is joined across it (the root of a tail), the two faces are still an exact fit: that is a plain cut face, not a recess. **Pegs are not placed across the gapped floors**: `pegs.ts` only looks where the faces of two parts lie within 0.01 mm (`TOUCH_MM`), so the floor of a limb or a shell is no longer found, and the joint says 'no-room' (limb) or 'around' (inlay). Not changed here (`pegs.ts` is the lead's); two tests are marked `it.fails` for it. The gap beside the wall of a loop cut is the default, not the gap the user chose for the pegs: the worker does not pass that one. NOT TESTED in print.

### Review of PR 177: replay, peg layout, names and the plan view, 2026-12-21

- Cleanup version 4 (after PR 186 took 3 for the flat seat): Automatic cuts an eye or a mouth as an inlay only for a split kept with cleanup 4 or later (`inlaysIn`), and new pegs are laid out as from layout 2. A split kept with cleanup 1, 2 or 3 replays as it was. The tapered seat that `cleanSplit` gave what lies in the surface is gone: PR 186's flat seat does that job, and `packages/mesh/src/seat.ts` is removed. The inlay keeps its 45° taper.
- Peg layout 2: one large peg in a flat joint and the joints held by a ring belong to layout 2. A recipe kept before keeps layout 1 and its small pegs. A recipe with a peg shape, pegs set per joint or layout 2 is written as version 2, which main refuses rather than reading it wrong.
- A recipe with pegs of layout 2 beside a part split off with cleanup 1, 2 or 3 is refused (`recipeProblem`), and the toast says why in plain words: no version makes that mix, so the file was joined from two or changed by hand.
- Which way the figure faces comes from its eyes (a pair of small areas side by side in the upper half, facing the same way), else from its shape (`findLimbs`). Left and right of limbs, eyes and mouth are named as the figure sees them, in `apps/web/src/split/figure.ts`.
- The plan view on each click: neighbours and the unpacked choices are kept per part, the arrays are typed, and the edit is laid on once. Moved to `apps/web/src/split/planShape.ts`.

### Pegs across the floor of a deeper recess, 2026-12-21

- From peg layout 2, parts whose cut faces lie within the end gap count as joined where one lies across from the other. A limb or a shell in its recess gets its large peg back: the peg sits midway between the two floors, is longer by the gap (`Peg.apartMm`), and goes as deep into each part from its own floor.
- An eye or a mouth in its tapered seat takes no peg (owner's Squirtle spec), unless one is asked for by hand.
- The joint list shows the depth into each part, not counting the gap.

## Test results

### Seams in the model's lines, big pegs, inlays (2026-12-21, Windows)

Measured 2026-12-21 on the two private test figures at 100 mm (a turtle with a shell, 393 778 triangles; a lizard with a flame on its tail), with the planes cut for real (`Cutter`), support as `wayOf` counts it (mm³ of space under overhangs steeper than 50°). Estimates, not from a slicer. Nothing was printed.

Turtle, limb seams. "Before" is the plane taken before this change (`2026-12-21-claude-flat-cuts-that-print.md`), which stood at or near the joint as found.

| Part | Ring found | Seam from ring, mean / most | Joint plane was | On its cut face | Lying best way | Before |
| --- | --- | --- | --- | --- | --- | --- |
| Leg, right | 158 mm, 3.0 mm uneven | 1.3 / 5.4 mm | 6.1 mm | 1163 mm³ | 5 mm³ (on its sole, 697 mm² contact) | 11 mm³ on its face |
| Leg, left | 153 mm, 3.0 mm uneven | 1.4 / 5.5 mm | 7.0 mm | 1064 mm³ | 5 mm³ (on its sole) | 5 mm³ on its face |
| Arm, left | 179 mm, 3.6 mm uneven | 1.0 / 2.8 mm | 5.7 mm | 0 mm³ | 0 mm³ | 0 mm³ |
| Arm, right | 178 mm, 4.1 mm uneven | 0.9 / 3.2 mm | 4.1 mm | 0 mm³ | 0 mm³ | 0 mm³ |
| Head | 251 mm, 2.1 mm uneven | 0.6 / 2.6 mm | 1.3 mm | 149 mm³ | 149 mm³ | 160 mm³ |
| Tail | none (209 mm with 71 mm open, 8.2 mm uneven) | not in a line | | 6 mm³ | 6 mm³ | 56 mm³ |

The rings are 2 to 4 mm from flat, so a flat cut lies in them to within 1 mm on average and 3 to 5 mm at the worst place; before, the seams were 4 to 7 mm from the crease on arms and legs. The legs are the two parts that no longer stand on their cut face.

Turtle, shell (19 778 mm² of skin; its edge is a saddle, 30 mm from flat):

| Cut | Support | Seam from edge, mean / most | Body skin taken | Result |
| --- | --- | --- | --- | --- |
| One plane (kept) | 5959 mm³ on its face; rest of the body 0 mm³ | 8.5 / 25.4 mm | 5378 mm² | passes all checks |
| Two planes meeting along the edge (removed) | 23 032 mm³ estimated on a face; the fold is a valley of 74° | 3.4 / 11.6 mm | 3040 mm² | the real cut failed the checks (hollow, thickness) |
| Along the edge, walls at 45° to a flat face (removed) | body 12 706 mm³ best way | on the edge where it was cut | 3114 to 3970 mm² | passed, but the flat face is 1260 mm², walls up to 48 mm, 1651 mm² of shell left on the body |

On the lizard two planes took less body skin (576 against 2277 mm²) but needed 84 286 and 30 519 mm³ standing on either face. One plane is kept because it is the only one of the three whose parts print; its seam does not follow the rim, and the plan says by how much.

Lizard (no rings found: its joints have no crease or colour edge): arms 0 and 0 mm³, legs 2 and 0 mm³, head 481 mm³, tail 1639 mm³ on its face and 1086 mm³ best way (it carries the flame). The left arm's cut face is 475 mm² (was 3505 mm² through the chest).

Pegs after the real cuts (width × width, depth into each part, distance from the middle of the face):

| Joint (turtle) | Face | Peg |
| --- | --- | --- |
| Shell to body | 6517 mm² | 20 mm, 12.0 mm deep, 1.3 mm off |
| Head to shell | 2160 mm² | 20 mm, 12.0 mm deep, 0.1 mm off |
| Tail to shell | 728 mm² | 13 mm, 6.5 mm deep, 4.5 mm off |
| Leg to body, left and right | 652, 649 mm² | 13 mm, 6.5 mm deep, 2.7 and 2.8 mm off |
| Arm to shell, left | 556 mm² | 14 mm, 7.0 mm deep, 0.4 mm off |
| Arm to shell, right | 554 mm² | 14 mm, 10.5 mm deep, 1.4 mm off |
| Head to body, arms to body | 134, 57, 52 mm² | none: held through the shell already |

Lizard: head 20 mm (12.0 deep), legs 18 mm (12.0 and 9.0 deep), tail and arms 12 mm (6.0 deep); two slivers of 36 and 4 mm² held already. Before this change the same cuts gave 14 small pegs and 5 joints without one (lead's count). Pegs took 12.6 s on the turtle and 6.2 s on the lizard.

Hole roofs, a 20 mm peg 12 mm deep in a block standing on its cut face: level roof 4.9 cm³ counted as support, slanted over a quarter of the width 1.3 cm³, to a point under 1 mm³ (regression test).

Inlays, each cut for real from the whole figure:

| Area | Skin | Inlay | Back | Face up on its back | Time |
| --- | --- | --- | --- | --- | --- |
| Turtle, mouth | 875 mm² | 9.14 cm³ | 646 mm², 88% of its outline, 3 mm deep | 0 mm³, 645 mm² contact | 6.1 s |
| Turtle, eyes | 335, 332 mm² | 1.54, 1.52 cm³ | 265 mm², 84%, 3 mm deep | 0 mm³ | 5.5, 5.2 s |
| Lizard, three areas | 257, 250, 177 mm² | 0.91, 0.91, 0.85 cm³ | 197, 192, 116 mm² (81%, 81%, 70%), 3 mm deep | 0 mm³ | about 3 s each |
| Lizard, three more | 287, 62, 33 mm² | not an inlay: they stand out too far; cut as before | | | |

Every inlay and the body around it passed `checkMesh`; the cut passed `checkCut` before the hole was widened.

Checks:

- `npx tsc -p tsconfig.json --noEmit`: clean.
- `npx eslint packages/mesh packages/defaults apps/web/src/split apps/web/e2e/clean-split.spec.ts`: clean.
- `npx vitest run packages/mesh apps/web/src`: 87 files, 696 tests passed (155 s). In one earlier run under load `rough.test.ts` "takes a model of 400 000 triangles in a few seconds" ran over its time; alone and in the final run it passed. New or changed: `packages/mesh/test/flatCut.test.ts` (the crease as a ring, the seam nearer it, a leg that lies on its sole, a plane refused), `pegs.test.ts` (one large peg, its size and place, pointed roofs without support, narrow faces, a ring), `inlay.test.ts` (flat back, seat, gap, shallower back, refusals), `hollow.test.ts` (one large peg in a block).
- Browser, Chrome: `clean-split.spec.ts` "an eye chosen by itself is cut straight back as an inlay" (new; 235 mm³ inlay, kept when opened again), "a dome split off a round body gets a plug", "an eye painted on a ball gets a tapered seat", and `model-split.spec.ts` "pegs between the parts" in both themes: 5 passed. The plan itself ("Split it for me") has no browser test and was not run in the browser with these figures; the numbers above come from the same functions called from a script.
- Not tested: printing, any slicer, the fit of the pegs or the inlays, other browsers.

### Draw dots (manual seam) and the app run, 2026-12-21

- Cut straight has **Draw dots**: click dots on a part, each is joined to the last along the skin (or along a groove within 3 mm, Follow grooves), the line is smoothed with the dots kept; Enter closes, Backspace takes a dot away, Escape stops. Clicks and keys are taken in order. A flat loop is cut along its plane; a loop that bends is cut along the line with `cutAlongLoop` (flat floor, tapered sides) and kept as a `seam` step in the recipe, so it is redone when the model is opened (checked in the app).
- App run on Squirtle (150 mm, Chrome, dev server): an arm-joint ring 7.7 mm out of flat cut in 6.7 s into arm and body. The piece has its flat floor, but its side face shows notches and dimples where the drawn line kinks. Not fixed yet.
- Split it for me on Squirtle: plan 47 s, cut 50 s, 11 parts (mouth, two eyes, shell, body, head, two arms, tail, two legs). Legs and shell faces are flat with one large square peg hole each; the mouth has a flat back with two peg holes; the eye inlays have a flat back but no peg on it. Names are still Area 4 / Area 2 / Part 20. NOT sliced, NOT printed.

### Names and eye pegs, 2026-12-21

- Parts of the plan are named by what they are: the flat-cut shell is "Shell", a small area alone in the middle of the face below the eyes is "Mouth", and what is left of the planned part after Split it for me is "Body".
- `pegs.big.flat` 0.98 → 0.9: the flat back of an inlay with its 45 degree seat now counts as flat, so it gets one large square peg, shallow enough for a thin eye. On Squirtle (150 mm) each eye (5.8 mm thick) takes one 5 mm peg where small pegs found no room; the mouth one 12 mm peg in place of two of 5 mm. New test: an inlay takes one square peg in its flat back (fails at 0.98).
- App run (Chrome, dev server): plan + cut 88 s, 11 parts named Mouth, Right eye, Left eye, Shell, Body, Head, Right arm, Left arm, Tail, Left leg, Right leg; 13 joints, 10 with one peg each, 3 held by the others (Body + Head, Body + each arm). NOT sliced, NOT printed.

### Curved cut: an even wall where the loop climbs, 2026-12-21

- Cause of the notches on the arm's cut face (measured on the right arm ring of Squirtle, 150 mm, 12 dots, seam in the groove and seam through the dots): the wall of `cutAlongLoop` is swept by one cone per point of the loop, and each cone was as wide as its own point allowed. Under a high point of the loop the cone is deep and so wide at the floor (6.3 and 7.6 mm) where the cones beside it are narrow (0.2 and 0.4 mm): how far in the wall reached changed by up to 4.1 and 1.8 mm per mm of loop, and where the loop climbs, a cone reached exactly as far as the next lower point of the loop (1.00 of the way). Each such cone stood out of the wall as a round bite, down to the seam. The faint comb: the two cones of one stretch of loop were given the steeper slope of the two, so the wall stepped at every point where the slope changed (mean 0.22 and 0.15 mm, at most 0.85 and 0.75 mm). The slope limit tried before (`gently`, 0.08 per mm) evened the slope, not the reach, which is slope times depth, so it changed nothing to see; it is removed.
- Fix (`packages/mesh/src/curveCut.ts`, sizes in `splitterDefaults.curveCut`): the reach of the cones at the floor changes by `evenIn` 0.3 mm per mm at most; a cone stays `clearIn` 0.5 of the way short of every lower point of the loop; the slope is then evened over `evenMm` 3 mm (steepest nearby, then the mean), which only makes a cone steeper, so walls still print. Cones are 48-sided (32). A steep cone left a 0.1 mm sheet between itself and the side of the tool; an evened wall is closed down to the side of the tool. Where the piece does not come free with the even wall (the skin under the loop leans in further than the wall), the cut is made again as before; `CurveCut.even` says which.
- Measured on the arm piece, before to after (seam in the groove | seam through the dots): deepest bay in the edge of the floor 1.5 to 1.3 mm | 4.4 to 1.9 mm; the floor fills 94.6 to 96.7 % | 80.2 to 95.9 % of its convex outline; floor 344 to 496 mm2 | 271 to 424 mm2; reach changes by at most 4.1 to 0.8 | 1.8 to 0.5 mm per mm of loop; creases over 10 degrees on the wall, 0.7 mm and more from the seam, 209 to 46 mm | 54 to 48 mm, over 20 degrees 71 to 30 mm | 20 to 17 mm, over 30 degrees 45 to 16 mm | 14 to 3 mm; sharpest crease 175 to 130 | 86 to 65 degrees; steps where the slope changes mean 0.22 to 0.12 | 0.15 to 0.12 mm, at most 0.85 to 0.42 | 0.75 to 0.44 mm. Seam 0.89 to 0.68 mm | 0.61 to 0.54 mm from the line as drawn; support standing on the floor 0 mm3 before and after; no cut face leans over 47 degrees; gates pass; 5.1 and 4.2 s before, 5.3 and 4.5 s after.
- The other joints of the figure (legs, tail, arms, head; joint ring and colour edge, 12 cuts): the same 11 come off and the same one (tail at the colour edge) is refused, before and after; support standing on the floor is the same for each. With the even wall alone the tail's joint ring was refused; it comes off through the cut as before. A cut that is refused now takes about twice as long to say so (15 s for the tail, 5 s before).
- Still not clean: where the drawn seam itself kinks or folds back (seen straight on), the wall has a crease from the kink to the floor; on the seam in the groove, which zigzags along small triangles, that is a crease of 20 to 30 degrees about every mm on parts of the wall (30 mm in all, 71 mm before). Evening out the seam for the wall alone (0.3 to 1 mm, or lowering it) made the cut come out of the skin on this arm, so the seam would have to be drawn smoother in `seamThrough`. Where the floor lies askew under a climb, so that the skin under the loop leans in, the bite stays (cut as before).
- New test: `makes an even wall under a loop that climbs steeply: no bite in the edge of the floor, no comb of creases` (a post, the loop climbing 12 mm over 60 degrees: edge of the floor 6.6 mm from the middle before, over 9.5 mm now; 35 mm of creases over 10 degrees before, under 5 mm now; fails before the fix). `npx vitest run packages/mesh`: 280 passed in 29 files; typecheck and lint clean. Self-review only, no independent review. NOT sliced, NOT TESTED in print.

### Limbs cut where they go into the shell, 2026-12-21 (Windows, headless and in the app)

Squirtle, 150 mm, private model. NOT TESTED in print, not sliced.

- The four limbs, each cut along the edge of the shell's colour (line every 1 mm, evened over 3 mm, 0.5 mm outside the edge), all gates passed:

| Part | Line | Line off the colour edge | Seam off the line | Floor | Wall | Depth | Time | Best way to print: support / resting on skin that shows / on cut faces | Standing on its floor |
|---|---|---|---|---|---|---|---|---|---|
| Right leg | 97 mm | 0.25 mm | 0.60 mm | 483 mm2 | 417 mm2 | 5.8 mm | 4.1 s | 246 mm3 / 15 mm2 / 0 (on its sole) | 1726 mm3, 177 mm2 touched |
| Left leg | 96 mm | 0.47 mm | 0.46 mm | 464 mm2 | 412 mm2 | 5.7 mm | 3.8 s | 186 mm3 / 11 mm2 / 0 (on its sole) | 1770 mm3, 185 mm2 touched |
| Left arm | 103 mm | 0.44 mm | 0.68 mm | 402 mm2 | 624 mm2 | 7.4 mm | 4.3 s | 0 / 0 / 0 (on its floor) | 0 |
| Right arm | 101 mm | 0.32 mm | 0.80 mm | 279 mm2 | 669 mm2 | 6.7 mm | 5.0 s | 0 / 0 / 0 (on its floor) | 0 |

- The right arm's wall is the plain one, not the evened one (`even` false). With the line on the edge itself (0 mm outside) three of the four limbs were refused as joined beside the cut; at 0.5 mm all four come off.
- Pegs, with `big.flat` 0.6: left arm to shell one 16 mm peg, 8 mm into each part, 1.5 mm from the middle of the joint; right arm to shell one 16 mm, 8 mm, 2.1 mm; left leg to body one 10 mm, 7.5 mm, 5.6 mm; right leg to body one 10 mm, 5 mm, 4.2 mm; shell to body one 20 mm, 12 mm; head to shell one 20 mm, 12 mm; tail to shell one 13 mm, 6.5 mm. At 0.9 each limb took two pegs of 5 or 6 mm beside the middle; at 0.75 the left arm still did.
- The other parts as before: tail flat (27.6 cm3, face 728 mm2, 6 mm3 of support), head flat (174 cm3, face 2294 mm2, 149 mm3, 59 mm2 on skin that shows), shell flat by one plane (369 cm3, face 6244 mm2; best way 10804 mm3 of support, resting on 758 mm2 of skin that shows and 382 mm2 of cut faces), body 0 support on its cut face.
- The shell along its rim, not done. Its rim line (brown and the white bead, with the root of the tail; 350 mm long, 89 mm of it straight across the hollows of the limbs, 0.36 mm from the edge) was cut with `cutAlongLoop` in both directions. Toward the back the shell cannot come off: the white bead is a round tube and the colour line lies on its front, so the bead hangs over the line (skin faces the way by -0.98). Toward the front (the body comes out of the shell) every attempt was refused, "joined to the part beside the loop", at ways tilted 16 to 45 degrees; two tilts gave "too thin behind this loop". The body leans out over 27 % of the rim seen from the front, and the join that was traced runs from the belly under the figure to the root of the tail, 8 to 12 mm from the line. The plan measures that share (`mostAway` 0.1) and keeps the flat cut, with the reason in its words. The tail along its own colour edge is refused the same way and stays flat.
- In the app (localhost:5173, the built-in browser pane, not Chrome itself): a fresh copy of the model, Plan the parts for a 256 mm plate (76 s, with the test suite running beside it), Cut (54 s): 11 parts (Mouth, Right eye, Left eye, Shell, Body, Head, Right arm, Left arm, Tail, Left leg, Right leg); the four limb steps are `loop` steps; 7 joints with one peg each, 3 seated, 4 held. Charmander plans without error in 22 s; its limbs have no colour edge and stay flat.
- New `packages/mesh/test/edgeLoop.test.ts`, 4 tests (a post on a trunk: the line follows the saddle edge, the post comes off along it with a flat floor; the way and the lean-over share; straight across a hollow; no edge). One more test in `apps/web/src/split/recipe.test.ts` reads the new `loop` step back and refuses a broken one. `npx vitest run packages/mesh apps/web/src`: 88 files, 703 tests passed, before that last test was added; it passes on its own (13 in its file). `npx tsc -p tsconfig.json --noEmit` and `npx eslint apps/web/src/split packages/mesh/src packages/defaults/src`: clean. No test drives the plan path in the worker; it was run in the app only.

### Pegs chosen by hand, as in KitCut, 2026-12-21

- Owner: "I want the manual control similar to kitcut to resize the peg or choose different shapes". Under Pegs there is now a **Shape of the pegs** for all (Square, Round, Hexagon, D shape, each with a small picture and a line on what it is good for) and **Where the parts meet**: one row per joint with its pegs (shape, width) or why it has none. A click on a row, or on a peg in the view with the parts apart, opens it: shape, **Width** and **Depth into each part** (slider and number, live), **No peg here**, **Add a peg here** (where the parts would need none: held by others, or an eye or a mouth in its tapered seat; never where there is no room or the parts could not go together), and **Back to automatic**. The pegs of the open joint are shown in the choice colour.
- What did not fit is made the largest that does, in 0.5 mm steps, keeping the width before the depth, and the panel says so ("A peg 40 mm wide does not fit here, so it is 13 mm: the widest that fits."). Choices are kept with the model in its recipe (`pegs.shape`, `pegs.joints` by the two part keys, `jointKey`), so they come back after a reload; undo of a cut leaves them, as names and hollow; a choice for parts that no longer exist does nothing.
- Shapes (`packages/mesh/src/pegs.ts`, `PegShape`): `widthMm` is across the flats (square, hexagon) or the diameter (round, D). Holes are the same shape with the gap on every side, the wider mouth, and the 45 degree slanted end, so they print without support standing on the cut face; round and hexagon are polygons (32 and 6 sides) whose sides lie exactly the gap apart. The keyed shape is a **D** (round with a quarter of its width cut flat): it lies on its flat to print and its round side then leans at most 30 degrees from upright; a cross was not chosen because its arms stick out sideways when it lies and need support. A loose round peg gets a flat at 0.7 of its radius to lie on (lowest side 45 degrees), still smaller than its hole so it turns. A D and that round peg are a cone-ended round peg cut flat, so the slant stays 45 degrees next to the flat; where a peg comes to a point its hole does too. The room checks use the real outline. Sizes for the sliders: `splitterDefaults.pegs.hand` (width 3 to 20 mm, depth 2 to 15 mm; typing can go past).
- Tests: for each shape, the peg fits its hole with the gap all round (0.15 to 0.2 mm), the holes keep the wall to the outside, both parts pass `checkMesh`, the part standing on its cut face needs under 1 mm3 of support, and the loose peg lies on the plate needing under 1 mm3; width and depth by hand kept (hexagon 10 mm, 6 mm deep), too wide (40 mm) or too deep (30 mm) made the largest that fits and reported; off, added where seated, still refused with no room; small pegs take the shape and width. Recipe test for reading choices back. e2e `pegs chosen by hand` (Chrome, light 1440 and dark 1024): shape for all, a joint as a hexagon of 5 mm, then 40 mm made 13 mm with the message, kept after a reload, off, back to automatic. NOT sliced, NOT TESTED in print.

### Shell cut along its rim, 2026-12-21 (Windows, headless)

Measured on the private turtle figure at 150 mm (393 778 triangles), cut for real after the limbs, the tail and the head, support as `bestWayUp` and `wayOf` count it (space under overhangs steeper than 50 degrees; skin that shows counted 8 times). Estimates, not from a slicer. Nothing was printed.

- The cause of the refusals, seen in slices through the figure: the root of the tail is a tube about 20 mm across. It is joined to the belly over a ring in front of the rim (2 to 18 mm in front of it at the middle) and to the underside of the bead behind the rim, and between the two the groove of the rim goes on under it as a tunnel. The rim line, 350 mm, lies in that tunnel for about 20 mm. A cut with a lid over the rim leaves the tube whole, and the tube holds the body to the shell: refused at every tilt, as measured before.
- The cut with `groove`, the body coming off toward the front (way 0, -0.96, -0.28), 7.6 to 9.2 s: body 220.8 cm3, shell 225.0 cm3 (flat cut: shell 369.4 cm3). Flat face 2573 mm2, wall 6479 mm2 at 45 degrees or steeper, 27.9 mm deep at the highest point of the rim (the rim is a saddle). Seam: 4.1 % of it lies further than 1.5 mm from the rim line, 19.8 mm at most, all of that round the root of the tail, which is cut off the belly flush with it and stays on the shell. Elsewhere the seam is in the groove: 35 mm2 of white skin on the body, 36 mm2 of the belly's yellow on the shell (flat cut: 5075 mm2 of the body's skin came off with the shell, seam 8 mm from the rim on average). All gates pass.
- The evened wall is refused first (the flat face would be 4851 mm2 and come out through the skin by 12 mm2 at the shoulders, where the rim is highest and the shell narrow); the plain wall is then cut. That costs about 4 s of the time.
- How far the sheet goes makes no difference to the result here: 6, 12 and 25 mm give the same seam share (4.1 to 4.2 %) and the same flat face; the body takes 279, 329 and 364 mm2 of the tail's blue.
- Support, best way of each part:

| Part | Cut | Support | Resting on skin that shows | On cut faces |
|---|---|---|---|---|
| Shell | flat, one plane (before) | 10 804 mm3 | 758 mm2 | 382 mm2 |
| Shell | along the rim | 16 838 mm3 | 782 mm2 | 97 mm2 |
| Body | flat (before) | 0 | 0 | 0 |
| Body | along the rim, on its flat face | 334 mm3 | 79 mm2 | 0 |

- The shell along its rim, other ways (all that is touched, skin and cut faces together): opening down 88 185 mm3 and 4230 mm2, opening up 68 416 mm3 and 5348 mm2, upright as the figure stands 16 838 mm3 and 879 mm2. The owner's rule, support only on cut faces, is not met for the shell by either cut: with the opening down the front of the round bead and the root of the tail hang over the plate, with it up the dome does.
- Pegs (`pegParts`, unchanged): shell to body one 20 mm peg, 12 mm into each part, 8.3 mm from the middle of the joint (9242 mm2 of joint, flat face and wall). Head to body 20 mm, legs to body 17 mm, arms to body 15 mm, tail to shell 13 mm; arms, legs and head to shell: held by the others. The arms and legs now meet the body more than the shell, because the rim line goes straight across their hollows and the cut behind it gives most of each hollow to the body.
- Limbs, tail and head come off as before (same seams, floors and volumes as in the section above).
- In the app (localhost:5173, Chrome through Playwright, headless): a fresh copy of the figure at 150 mm, Plan the parts for a 256 mm plate (54 s), Cut (63 s): 11 parts (Mouth, Right eye, Left eye, Shell, Body, Head, Right arm, Left arm, Tail, Left leg, Right leg), no problem shown, 7 pegs. The shell is 104 x 77 x 119 mm, as in the headless rim cut (cut flat it is 104 x 91 x 120 mm), so the rim cut was made. The plan says of the shell: "cut along its rim, the seam in the groove where it meets the body; behind the seam the cut runs inward to a flat face inside the shell that takes one large peg, and the body comes out of the shell. Cut flat instead if it does not come free there". The app's support figure after the cut: 34 cm3 instead of 97 cm3 for the whole figure.
- New tests in `packages/mesh/test/curveCut.test.ts`: two balls that meet in a groove, cut along it with `groove` (seam on the rim, each ball whole on its side); the same with a bar joined to both balls across the groove: the cut closed by a lid is refused (it gave a 2 mm slice before the fix), the cut with `groove` goes through the bar, each part keeps its half, 13 % of the seam lies off the rim, and it is refused when only 1 % may. `apps/web/src/split/recipe.test.ts` reads `rim: true` back and refuses another value.
- `npx vitest run packages/mesh apps/web/src`: 88 files, 715 tests passed. `npx tsc -p tsconfig.json --noEmit` and `npx eslint apps/web/src/split packages/mesh/src packages/defaults/src`: clean. Self-review only, no independent review. No test drives the plan path in the worker; it was run in the app. NOT sliced, NOT TESTED in print.
- Still not right: the shell needs support on skin that shows whichever way it lies (782 mm2 at best, 758 mm2 cut flat); the root of the tail stays on the shell and its cut on the belly is a seam of its own, up to 20 mm from the rim; the flat face is 2573 mm2 of a 9242 mm2 joint, because the rim is a saddle 28 mm deep; the plan still colours what the flat plane would take, not the rim area; one figure only.

### Limbs in the figure's own frame, 2026-12-21 (Windows, headless)

- New test in `packages/mesh/test/limbs.test.ts`: the test figure turned 0, 1, 2 and 3 quarters about z (facing -y, +x, +y, -x), with the front given and found: 2 arms, 2 legs, head and tail each time, the found front within 8 degrees of the true one, the tail at the tail, and `sideOf` names the hand and foot that were at +x 'Left' and the others 'Right'. The existing tests pass unchanged.
- `npx vitest run packages/mesh/test/limbs.test.ts packages/mesh/test/limbEdge.test.ts`: 2 files, 16 tests passed. `npx tsc -p tsconfig.json --noEmit` and `npx eslint packages/mesh/src`: clean. One made-up figure turned; no other shapes, not run in the app. NOT TESTED in print.

### Recesses deeper than what goes into them, 2026-12-21 (Windows, headless)

- Measured from every face of the cut on the plug or the piece to the other part (corners, middles of sides, middles of faces), and on a grid under the floor:

| Case | Under the floor (asked 0.4) | Beside the slanted wall (asked 0.15) | Beside the upright wall | At the seam |
|---|---|---|---|---|
| Inlay: eye of 7 mm radius on a ball of 20 mm, 3 mm deep | 0.400 | 0.151 | 0.154 | 0.000 |
| Limb: post of 12 mm radius on a trunk of 14 mm, edge a saddle | 0.3998 to 0.3999 | 0.1498 to 0.1500 | none | 0.000 |
| Shell: upper of two balls along the rim, through the groove | 0.4000 | 0.1498 to 0.1500 | none | 0.000 |

- Both parts pass `checkMesh` (ready, one shell) in each case, their common volume is under 0.001 mm3, and the gates pass on the exact fit. The piece of a loop cut has the same volume to 0.001 mm3 as with no room asked for. With `gapMm` 0 and `endGapMm` 0 the two fill the model as before; with the gap larger than the end gap, the end gap is the gap. An inlay pushed in by 0.16 mm meets nothing; by 0.6 mm it meets the floor. An inlay on a 3.5 mm plate still takes the 2 mm back, and none on a 1.5 mm plate.
- Expectations changed where the gap is the point: the volume lost by an inlay and by a loop cut (now the room of the recess: at least the end gap times the floor), the floor of the recess of a loop cut (a little smaller than the floor of the piece, as the wall of the recess goes on down to it), and "pushed in, the seat stops it at once" (now: nothing stops it for less than the room beside the slant).
- **Pegs across the gapped floor: not placed.** Post on trunk, `pegParts` with the default pegs: as an exact fit one joint of 621 mm2 with one large peg; with the recess one joint of 34 mm2 (the strip under the loop), `why: 'no-room'`, no peg. Eye: one joint, `why: 'around'`, no peg, where it had one peg of 3 mm or more. Both are `it.fails` tests (`inlay.test.ts`, `curveCut.test.ts`) that will say so when `pegs.ts` looks across the end gap.
- `npx vitest run packages/mesh`: 34 files, 379 passed and 2 expected to fail; one test in `seat.test.ts` timed out at 60 s in the full run under load and passed run alone (6 of 6, 88 s). `npx tsc -p tsconfig.json --noEmit` and `npx eslint packages/mesh/src packages/defaults/src`: clean. Made-up shapes only: not run on a figure, not run in the app, the e2e tests not run. Self-review only. NOT sliced, NOT TESTED in print.

### Review of PR 177, 2026-12-21 (Windows, headless)

- Replay: `cleanSplit.ts` is main's (PR 186) unchanged except `CLEANUP = 4`, so main's replay tests of cleanup 1, 2 and 3 hold (`seat.test.ts`, `cleanSplit.test.ts`). Inlays only from cleanup 4: `inlaysIn` false for 1 to 3, true for 4 and for a new split (`inlay.test.ts`). The page's `CLEANUP` is 4 and matches the geometry's (`recipe.test.ts`).
- Pegs: layout 1 lays out a flat joint with 2 small pegs, as before; layout 2 with 1 large peg over 6 mm; a ring under layout 1 keeps its held joint. Recipes: version 2 and `layout` read back, version 3 refused (`pegs.test.ts`, `recipe.test.ts`, 49 passed).
- Names: a head with two eyes and a mouth, facing −y, +x, +y and a slant: the front is found within 10° from the eyes, and the eyes, mouth, left arm and right leg are named right every time; no front without a pair (`figure.test.ts`, 5 passed).
- Plan view at 401,408 triangles, 9 parts: 697 ms the first time, 68 ms a click (was 820 to 1,021 ms a click, measured on the old code on the same sheet). The test allows 750 ms (`planShape.test.ts`).
- Not run here: the app on a real figure after these changes.

### Pegs across the floor of a deeper recess, 2026-12-21 (Windows, headless)

- Limb post on a trunk: 620.9 mm², one 16 mm peg, 12 mm into each part, as with an exact fit (length 24.4 with 0.4 mm apart). At ca966634 it had none (33.9 mm², no room).
- Eye inlay: seated, no peg, parts unchanged; by hand one 3 mm peg that leaves the eye's face whole.
- `pegs`, `inlay`, `curveCut`, `seat`, `cleanSplit`: 66 passed; `hollow`, `object`: 24 passed. No test left marked to fail.
- Browser test "review joints and colours before splitting the balls, undo each batch once": kept as it is, with more time rather than a lighter model, so it still checks the two batches of real cuts. The test allows 240 s and each of its three waits for the split parts 90 s (was 30 s). It took 44.8 s alone and timed out at 30 s once under the full run's load; 44.0 s alone with the new limits.
- Mixed recipe: pegs of layout 2 with a split at cleanup 1 (or none said), 2 or 3 is refused with its reason; with cleanup 4 it is read; layout 1 beside cleanup 2, and cuts not filled or connected, are read as before (`recipe.test.ts`, 44 passed in `apps/web/src/split`).

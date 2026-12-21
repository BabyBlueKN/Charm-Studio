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

## Test results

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

## Draw dots (manual seam) and the app run, 2026-12-21

- Cut straight has **Draw dots**: click dots on a part, each is joined to the last along the skin (or along a groove within 3 mm, Follow grooves), the line is smoothed with the dots kept; Enter closes, Backspace takes a dot away, Escape stops. Clicks and keys are taken in order. A flat loop is cut along its plane; a loop that bends is cut along the line with `cutAlongLoop` (flat floor, tapered sides) and kept as a `seam` step in the recipe, so it is redone when the model is opened (checked in the app).
- App run on Squirtle (150 mm, Chrome, dev server): an arm-joint ring 7.7 mm out of flat cut in 6.7 s into arm and body. The piece has its flat floor, but its side face shows notches and dimples where the drawn line kinks. Not fixed yet.
- Split it for me on Squirtle: plan 47 s, cut 50 s, 11 parts (mouth, two eyes, shell, body, head, two arms, tail, two legs). Legs and shell faces are flat with one large square peg hole each; the mouth has a flat back with two peg holes; the eye inlays have a flat back but no peg on it. Names are still Area 4 / Area 2 / Part 20. NOT sliced, NOT printed.

## Names and eye pegs, 2026-12-21

- Parts of the plan are named by what they are: the flat-cut shell is "Shell", a small area alone in the middle of the face below the eyes is "Mouth", and what is left of the planned part after Split it for me is "Body".
- `pegs.big.flat` 0.98 → 0.9: the flat back of an inlay with its 45 degree seat now counts as flat, so it gets one large square peg, shallow enough for a thin eye. On Squirtle (150 mm) each eye (5.8 mm thick) takes one 5 mm peg where small pegs found no room; the mouth one 12 mm peg in place of two of 5 mm. New test: an inlay takes one square peg in its flat back (fails at 0.98).
- App run (Chrome, dev server): plan + cut 88 s, 11 parts named Mouth, Right eye, Left eye, Shell, Body, Head, Right arm, Left arm, Tail, Left leg, Right leg; 13 joints, 10 with one peg each, 3 held by the others (Body + Head, Body + each arm). NOT sliced, NOT printed.

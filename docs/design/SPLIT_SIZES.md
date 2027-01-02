# 3D Splitter: how exact the sizes are

Owner, 2026-12-24: "make sure every potential problem is addressed and to ensure everything is dimensionally accurate."

This page holds what was measured, the limits that tests now keep, what can go wrong with a model and what the app does then, and what only a print can tell. Everything here is geometry: numbers worked out from the shapes the app makes. **Nothing here was printed, and no fit is proven.**

## How it was measured

- Made-up bodies whose sizes are known exactly (box, post, ball-like refined post, hollow box, bodies apart, inside and through each other), by the model worker's own code: `apps/web/src/split/worker.sizes.test.ts`, `worker.problems.test.ts`.
- The room round every kind of connector, from points 0.2 mm apart all over the connector and all over its hole, to the other surface: `packages/mesh/test/exactSizes.test.ts` with `measure.ts`. Each joint is made straight, lying tilted in space, mirrored, and with a connector that leans 15 degrees, at 0.05, 0.15 and 0.3 mm of room.
- Two real figures (private, 150 mm tall, 9 and 11 parts), with a private rig: the distance of every part's skin from the model it was cut from, the volume of all parts against the model, and what one side of a cut gains against what the other loses.
- Set `EXACT_SIZES_OUT` (or `EXACT_PROBLEMS_OUT`) to a file name to have a test write its numbers there.

## Measured, 2026-12-24, before anything was changed

All in mm unless said. "Largest" is the worst place found, "usual" what half of the area stays under.

| Step | Largest error | Usual | Note |
| --- | --- | --- | --- |
| Open STL, OBJ | 0 | 0 | sizes as written in the file |
| Open GLB, plain numbers (metres) | 0.0000013 | 0 | what a 32-bit number holds |
| Open GLB, whole numbers from -1 to 1 (`KHR_mesh_quantization`), lowest value not used | 0.0000013 | 0 | |
| **Open GLB, whole numbers, lowest value used (-128 or -32768)** | **0.24 on 60 mm (bytes); 0.0009 (shorts)** | - | **wrong without a word**: the value is read as -1.008, the standard says -1. One side of the model is stretched. Fixed, see below |
| Size typed in (37.5, 60, 150 mm) | 0 | 0 | sizes and volume of the placed model |
| First size when the file has none that can be right | - | - | 150 mm; said only behind "?" (**missing message**, fixed) |
| First size of a GLB whose numbers are millimetres | - | - | read as millimetres and called "the size in the file" (**missing message**, fixed) |
| Simplify, colour lines, specks ("Get your model ready"), second figure | 0.013 | under 0.001 for 82 % of the skin | the app says "nothing moved more than 0.02 mm" |
| Rough place made smooth before a plan, first figure | 0.96 at the mouth; 27 mm2 of skin moved more than 0.35 | 0 elsewhere | meant to change the shape; the app says how many places and how much was filled, not how far the skin moved (**missing message**, fixed) |
| Straight cut, divide: volume of the parts against the whole | 0.0000 mm3 of 27,124 | - | |
| Straight cut, divide: skin, anywhere | 0.00000008 | 0 | |
| Straight cut through a ball, a ring, the same ring tilted and mirrored, a hollow ball with a 1 mm wall | volume 0.000009 mm3; skin 0.0000025 | 0 | a body and its mirror image give parts of the same sizes |
| Cut along a line (drawn, or worked out for a limb): skin more than 1 mm from the cut | 0.0000003 | 0 | |
| Cut along a line: room between the two floors | 162.4 to 162.7 mm3 over 452 mm2 | 0.36 | the room that is set (0.4 at the floor, 0.15 at the wall) |
| Cut along a line, what it takes beside the line (cleanup 13) | 0.13 from the line; 0.33 past where the piece ended | 0.1 | one piece gains exactly what the other loses (within 0.0005 mm3), no overlap, no new gap. Six cuts of the second figure |
| Large seats (belly, strip under a tail), first figure | 0.087 and 0.146 past where the piece ended | - | gains 1.3415 and 0.5845 mm3, the rest loses 1.3403 and 0.5844; overlap 0.00002 mm3; new gap 0.00003 mm3; room unchanged |
| Both figures, skin of all parts more than 1 mm from a cut face | 0.000005 | 0 | but for the mouth of the first figure, see "rough place" above |
| Both figures, skin of the model that no part has (further than 0.35) | second: 0.84 mm2, furthest 0.38; first: 27 mm2, furthest 1.0 (the smoothed mouth) | - | |
| Both figures, volume of all parts against the model | 0.527 % and 0.516 % less | - | the room between parts; nothing is added anywhere |
| Square peg (part of a part, or loose), room at its sides | least 0.150, most 0.157 for 0.15 | 0.150 | the same tilted in space, mirrored, leaning; 0.050 and 0.300 as exact |
| Square peg, room past its end | 1.07 to 3.9 | 1.9 | meant: its hole goes on to a point so that the roof prints; never less than the room at the sides |
| Round pin, room at its side | 0.150 | 0.150 | |
| Round pin, room at its end | 0.39 to 0.40; 0.386 when it leans 15 degrees | 0.400 | set square to the face, so along a leaning pin a little less |
| Taper, room square to its leaning wall | least 0.98 of asked | 0.150 | the gap that is set is the gap that is there, since 2026-12-29 (peg layout 15). Splits kept from before keep what they had: up to 13 % less at the corners, and up to 0.19 less at the ends of the sliders |
| Taper, room at its end | 0.400 (0.386 leaning) | 0.400 | |
| Any connector: parts running into each other | under 0.001 mm3 | - | |
| Hollow part, wall 0.8 / 2 / 4 | thinnest 0.87 / 2.17 / 4.21 | - | never thinner than asked; thicker by up to 0.2 (it is worked out in cells). The skin does not move |
| Pocket for a magnet 5 x 2 | depth 2.300 of 2.300 | - | |
| Laid on the plate ("stands", "turned") and saved as STL | volume off 0.000005 mm3 of 13,833 | 0 | lowest point at 0; read back from the file |
| Saved as STL as cut | 0 | 0 | 32-bit numbers, as the parts are held |
| Bambu project (3MF) | 0.0000005 | - | numbers are written to a millionth of a mm; a wedge with no two sides alike reads back as it went in, not mirrored, and every transform in the file is a plain move (`figure.test.ts`) |
| The same cut and connector made a second time (undo and redo, a kept split opened) | 0 | 0 | positions and triangles the same to the last bit, for a peg, a pin and a taper |
| Saved split opened again | 0 | 0 | both figures: all 20 parts the same to the last bit, also the split of cleanup 12 made again |

Not measured: the cutting tools "Click a part", "Draw around it" and "Straight cut" as tools (another change owns them; the cuts they end in are measured above), the store for quick reopening (another change), ball joints, supports and props, and anything on a print.

## After the changes of 2026-12-24

| Step | Before | After |
| --- | --- | --- |
| GLB with whole numbers at their lowest value | 0.24 mm too long on 60 mm (bytes), 0.0009 (shorts), no word | 0.0000013 mm: the lowest value stands for -1, as the standard has it |
| A first size that is a guess | said only behind "?" | said when the model opens: "The size in this file cannot be right (1.9 m tall), so the model is set to 150 mm tall. Change the height under Size." or "This file says the model is 80 m tall. Its numbers are taken as millimetres: 80 mm tall. ..." |
| A rough place made smooth (by hand, or before a plan) | "... smooth now: 6.5 mm3 taken away." | "... 6.5 mm3 taken away, and the surface moved by up to 0.78 mm there." The plan says it beside "1 rough place was made smooth first". Measured against the skin all over: 0.78 said, 0.80 found |

| Thin flakes that a cut leaves when it grazes a wall (second figure: about 1.3 mm wide, under 0.1 mm thick, along the groove of the shell) | not named: a thin wall counted only where it goes on for 1.5 mm around a point | named by the check before printing as "Too thin to print": thinner than a quarter of the nozzle (0.1 mm) for 0.6 mm around a point. Second figure: 3 places on the body (8.3, 2.1 and 1.5 mm2). First figure: the rims of both eyes (10 and 9 mm2 under 0.1 mm), which are as thin. Sharp edges of 12 degrees and more are still not named |

Everything else was inside its limit and is unchanged.

### Flakes, the spike and the rim of an eye: no longer made (cleanup 14, CX-65)

New splits only: a split kept before is made again as it was. Numbers from the two figures at 150 mm, before and after. Nothing here was printed.

| What | Before | After |
| --- | --- | --- |
| Spike of the body beside the left arm, second figure | the body reaches 48.1 mm to that side | 42.4 mm: gone |
| Skin of that body with its other side nearer than 0.05 / 0.1 mm | 86 / 106 mm2 | 23 / 38 mm2 |
| "Thin edge" on that body, in the check before printing | 4 places (7.0, 4.1, 3.4, 2.2 mm2) | none: the last two (1.6 and 1.5 mm2) are taken off after the cut (`flakes.ts`, 0.24 mm3; ragged bits under 1 mm stay) |
| How far the seam of the shell lies from its line at most | 7.6 mm | 1.65 mm |
| Eyes of the first figure: "Thin edge", and slits right through the rim | one on each eye (4.9 and 7.1 mm2), 4 slits each | none, none |
| Eyes of the second figure: slits through the rim | 8 and 2 | none |

Why they were made, and what is done now:

- **The groove of a shell.** The sheet of the cut went outward the way the skin faces on average, at most 75 degrees up. The groove is open only in a narrow fan, so the sheet ran under the skin of the bead (flakes), and beside an arm through the rim (the spike). Now it looks which ways are clear at each place and takes those, turning as little as it can from one place to the next (`clearest`). The line of the cut is moved to the bottom of the groove, by 1 mm at most, where it lay on the side of the bead (`intoFold`): the strip between the two stayed on the body as a thread. Sizes: `splitterDefaults.edgeCut.clean`.
- **The rim of an eye.** The slope behind an eye began 0.2 mm under its edge. Where a groove runs round the eye, the skin goes down faster than the slope, and the slope came out through it. Now 0.42 mm, one printed line, is left between the two, measured straight back (`splitterDefaults.inlaySkinMm`). Outline, back and plug stay as they were; the eye is up to 0.7 mm deeper, its hole as well, and the room beside the longer straight wall is the same 0.15 mm. Where the body has no room for that, the eye is cut as before.

What is left: a spur of 1.6 mm2 beside the right arm, a sharp corner of 1.5 mm2 where the shell and the head meet (out of sight), short teeth under 0.3 mm along the lower edge of the shell's seat, and a fin of about 0.1 mm at the top of one eye of the second figure, where the seam itself lies on the side of a groove.

Two other ways were tried on 2026-12-24 and taken back: a tool made of the flake's own skin (hundreds of bits, and the cut fails its checks), and the body cut once more 0.1 mm lower (more thin places than before).

### Pegs on thin ends, and pins that make way (peg layout 8, CX-65)

New splits only. Two real figures at 150 mm. Nothing here was printed.

| Peg | Before | After | Why |
| --- | --- | --- | --- |
| Tail to its tip, first figure, on a neck of 75 mm2 | 3 x 5 mm | 4.5 x 5 mm | The peg was a third of the narrow way and looked for with a round room. Now the largest square that leaves 1.2 mm of wall round its hole (`snugPeg.ts`, sizes in `splitterDefaults.pegs.post.small.snug`). |
| Tail to the shell, second figure in 11 parts | 6.5 x 4.9 mm | 6.5 x 6.5 mm | A round pin on the other side of the shell's wall was placed first and took the room. The pin now sits 13 mm higher; both pins are 6 x 6 mm as before, 48 mm apart instead of 61. |
| Tail to the shell, second figure in 12 parts | 4.5 x 4.5 mm | the same | There is less room: the face is 347 mm2, not 521, as the ring takes the rest. |
| Left arm, second figure | 7.5 mm | the same | It was 8 mm while flakes counted as part of the face. The right arm is as wide and always had 7.5 mm. |

Moving the cut of the neck by -1 to +1.25 mm or tilting it by up to 15 degrees gives at most 5.25 mm, and leaves a collar of the tip's colour on the tail, so the cut stays on the line between the colours.

## The limits (error budget)

A printer with a 0.4 mm nozzle shows about 0.05 mm at best; a limit far under that is there to catch a mistake in the program, not to promise a print.

| What | Limit | Why | Kept by |
| --- | --- | --- | --- |
| Size after opening and setting it | 0.00002 mm (times the scale above 60 mm) | what a 32-bit number holds at 150 mm | `worker.sizes.test.ts` |
| Skin more than 1 mm from a cut | 0.0001 mm | a cut has no business there; rounding is a thousand times less | `worker.sizes.test.ts` |
| Skin beside a cut along a line | 0.35 mm from the model | (2 + 1.3) times the 0.1 mm bead, the most it can take (`BEAD_REACH`) | `worker.sizes.test.ts`, `fineSeam.test.ts` |
| Parts together against the whole | never more; less only by the room of the cut (0.4 mm times the floor) | material must not appear from nowhere | `worker.sizes.test.ts` |
| What one side of a cut gains, the other loses | within 0.001 mm3 | no overlap, no new gap | `worker.seams.test.ts` |
| Room at a straight side of a connector | asked, within 0.002 mm, nowhere less; nowhere 0.02 more | the gap that is set is the gap that is there | `exactSizes.test.ts` |
| Room square to a leaning wall (taper) | at least 0.98 of asked for these blocks; within 0.03 mm at every place of the sliders; within 0.02 mm on wavy and rough outlines | the number shown has to be the gap that is made | `exactSizes.test.ts`, `taperGap.test.ts` |
| Wall beside a hole that leans | 1.2 to every side of the part, 2 to the next hole, within 0.03; what had less upright keeps that | since peg layout 16; measured on the hole as it leans, without its wider mouth for the skin | `tiltWalls.test.ts` |
| Room at the end of a connector | never less than at the sides; usual at least 0.96 of the end room | a connector must never bottom out before the faces meet | `exactSizes.test.ts` |
| Parts running into each other at a connector | under 0.001 mm3 | | `exactSizes.test.ts` |
| Wall of a hollow part | asked - 0.02 to asked + 0.25 mm | never thinner; thicker only by the cell it is worked out in | `exactSizes.test.ts` |
| Depth of a magnet's pocket | asked, within 0.001 mm | | `exactSizes.test.ts` |
| Saved file against the part | 0.0001 mm in place (STL), 0.000001 mm (3MF); volume within a millionth | | `worker.sizes.test.ts`, `figure.test.ts` |
| What a step that changes the shape says it moved | within 0.05 mm of what is found all over the new skin | the person decides by that number | `worker.sizes.test.ts` |

## What can go wrong, and what the app does

"Right or told": a result is right, or the person reads why not. Kept by `worker.problems.test.ts` unless another test is named.

| Fault | What the app does now |
| --- | --- |
| Open surface (a face missing) | The check names it, "Get your model ready" repairs it; until then no cutting tool is shown, and a cut is refused: "The model has holes or faulty edges. Repair it before cutting." |
| Inside out, or a closed sheet with no thickness | Named and refused the same way. |
| Bodies that run into each other, or one inside another | Named ("Pieces that run into each other"), no cutting tool until repaired. |
| A hollow model (inner body wound from inside) | Cut right: both parts hollow, volumes add up. |
| Bodies apart | Cut right where the plane meets them; a part is one piece each. |
| Surface that passes through itself | Named ("it can still be cut"), and most such models are cut right. A cut that fails because of it says so: "The surface of this model passes through itself, so this cut cannot be made. Cut somewhere else, or repair the model first.", with a button "Repair it" beside it when the app can repair it. A model that is cut already says to undo the cuts first; one that cannot be repaired without harm says that. |
| Very thin (0.3 mm sheet) | Cut exactly. The check before printing names walls under the nozzle width that go on for 1.5 mm. See "thin flakes" below. |
| Tiny (0.6 mm) and huge (2 m) | Cut exactly (2 m: within 0.0002 mm). The size field takes 5 to 2000 mm. |
| A cut that misses, or lies on a face (a part with no volume) | Refused: "The plane does not pass through the model." |
| A cut that only touches | Refused: "The plane only just touches part of the model. Move it a little and try again." (`cut.test.ts`) |
| A cut that leaves a film | Moved, and how far is given (`movedMm`); `cut.test.ts`. |
| A cut that touches a peg | Cannot happen: connectors are made again from the parts after every cut. |
| Two pegs that meet, a peg through the skin | Holes keep `wallMm` (1.2 mm) from the skin and from each other (`pegs.test.ts`, 1.19 mm between holes); a joint with no room gets no connector and says why ("no room"). |
| Parts that run into each other, or do not go together | The check before printing: "overlap" from 0.1 mm deep over 1 mm2, "stuck" from 0.25 mm over 1.5 mm2 (`partsCheck.test.ts`). |
| Colours that do not close round a part | Belongs to the cutting tools (another change); a cut by colour that does not come free is refused with its reason (`worker.test.ts`). |
| Memory | A cut that would not fit is refused before it starts, with what to do instead (`worker.memory.test.ts`). |
| The size changed after cutting | Cannot happen in the app: once there is a cut the height cannot be typed ("Undo the cuts to change that"), so room and connectors are never scaled with the model. A part scaled later in a slicer has its room scaled with it: 0.15 mm at 80 % is 0.12 mm. Nothing in the app can tell. |
| Size not in the file, or its unit guessed | Told when the model opens (fixed here; before: only behind "?"). |
| Wrong size from a GLB with whole numbers | Fixed here. |
| Thin flakes along a groove | Not made any more by new cuts (cleanup 14), and named by the check when a model has them. See "Flakes" above. |
| Hairs of one part's skin on its neighbour | Taken by the cut since cleanup 13 (0.1 mm bead); 0.017 mm3 of them is left in the 0.5 mm room of one foot pocket. |

## What only a print can tell

Geometry cannot answer these, and the limits above say nothing about them:

- Shrinkage of the filament (PLA about 0.2 to 0.5 %: 0.3 to 0.75 mm on 150 mm).
- The first layer spreading ("elephant foot"): faces on the plate come out wider, holes at the plate smaller. `pegs.mouthMm` (0.4) widens the mouth of a hole for it; not tried.
- Holes come out smaller than drawn, round ones more than square ones; pegs a little larger.
- Seams, strings and blobs on a wall add up to 0.1 mm at places.
- Whether 0.05 mm of room on each side (0.15 before 2027-01-02) is a push fit, loose or tight on this printer with this filament: "Test how tight it fits" is for that (below).
- Whether a wall, a flake or a hair of 0.1 mm is printed at all: the slicer decides.

### One test piece, for the hand and for calipers (NOT printed)

The app makes it: "Test how tight it fits", beside the gap of every connector, under "Room, test piece and magnets" and on the Print page (W-70b). One block with three rows of six holes, and a peg, a round pin and a taper on a grip to try in them. All of them are made by the code that makes the connectors of a split (`packages/mesh/src/fitPiece.ts`), with rooms of 0.05 to 0.30 mm in steps of 0.05 (`pegs.testGapsMm`: a 0.4 mm nozzle shows about 0.05 mm at best). The holes open to the plate, and the rooms are written beside them on the underside.

It is also for calipers, in place of the bar that was designed here before:

| Measure | Drawn | Tells |
| --- | --- | --- |
| length of the block | 60.00 | shrinkage along x |
| its width | 40.00 | shrinkage along y |
| its height at the back | 6.00 | height, first layer |
| its height at the holes for the peg | 11.00 | height |
| the peg, across | 6.00 | a peg: how much larger |
| the round pin, across | 5.00 | the same, round |
| top of the peg above the foot of its grip | 16.00 | height |
| the square hole at .15, deeper than its mouth | 6.30 | holes: how much smaller |
| the round hole at .15, deeper than its mouth | 5.30 | the same, round |

Measure each three times and write the mean beside the drawn value: hole minus peg is the real room. Left out of the bar before: the 10 mm hole and the length between two faces that both stand up.

**Sliced, not printed** (Bambu Studio 02.09.02.65, `tools/bambu/fit-check.ts`): A1 49 minutes and 14.3 g, X2D 45 minutes and 14.6 g, both with a 0.4 mm nozzle, PLA Tough+ and the balanced profile, no warning. Measured in the G-code between the outsides of the lines, every room is what was drawn to 0.02 mm at three heights, so none is closed by the slicer. In the first layer the room at the mouths of pegs and pins is 0.4 to 0.55 mm more, which is for a first layer that spreads; at the taper it is 0.07 to 0.15 mm more, since that has no wider mouth in a split either. The lines of the numbers are 0.8 mm wide and stay 0.8 mm open in the first layer, the inside of a 0 stays 1.2 mm wide.

**How the holes lie in real splits.** In two real figures split and laid by the app (2026-12-24): of 8 pegs and pins 5 holes open to the plate, 3 lie on their side and none opens upward, and every peg lies. Of 12 tapers 2 holes open to the plate, 8 lie on their side, 2 open upward; their direction was taken from the way the part comes apart, so it is an estimate. So 11 of 20 lie on their side, which this piece does not show: its pegs stand and its holes open to the plate, as it prints without support. The app says in one line that such joints can come out tighter, and behind "?" to take the next larger gap when one is too tight. How much tighter is not known; a second small piece with lying joints is on the roadmap (W-70f).

**What the app does with the answer.** What fitted is kept for one printer, nozzle and filament (the product, in any colour), and offered as "Your test" beside the usual gap: at each connector, and once for a whole plan. Only a test for the same printer, nozzle and filament is offered. For another there is the usual gap and one line that names what was tested; while the filament of a design is not known yet, one press says that it is the one of the test. It is never put in by itself, never changes a default or a design by itself, and is not read by cookie cutters, stamps, handles or locks. "Fits" means: goes in by hand, stays in when turned over. When two holes do that the looser one is taken: a joint that is too tight cannot be put together and may break its peg, and glue holds one that is a little loose.

# Split tools: click a part, draw around it

Owner, 2026-12-22, about Aimia, the model editor of MakerWorld: "has some great splitting features and intuitive UI that I would like to match. [...] They have 2 great features which are geometric split and curve split." Roadmap: CX-56.

Aimia belongs to Bambu Lab. We take ideas only: none of its code, pictures, videos, icons or wording.

## What was tried

On 2026-12-22, in the editor itself, on its own example model (a reindeer) of 100 mm: a plane cut with a connector (given up before the cut), a geometric split of an antler, and a curve split round the neck. Nothing was sliced or printed.

| | Aimia | Charm Studio today |
|---|---|---|
| Finding the tool | One icon each in a bar on the left, with a moving picture and one sentence | "Draw dots" is under "Cut straight", "Choose an object" under "Split off an object", in one long column of text |
| While a tool is open | It has the whole window: one small panel, large Confirm and Cancel, the steps on top (draw, adjust, cut) | The other sections stay open around it |
| Looking from all sides | Six buttons with a picture of the model from that side | Turn the model by hand, "Show all" |
| Click a part | One click takes an antler or the tail to its joint. More clicks add; "Exclude" clicks take away | One click takes a region; Smaller and Larger step through the regions round it |
| A leg that runs into the body in one colour | **Fails**: one click takes the whole body, and with the body excluded only a sliver of the leg is left | The limb finder is made for this (`limbs.ts`), but only Split it for me and Split at joints use it |
| Draw around a part | Click dots, close with Enter or on the first dot; the line smooths itself; the far side shows faintly through the model | The same, and with Snap to edges it goes to grooves and colour borders and is made tidy when it closes, takes and gives back single dots, and undoes each step. A dot stays where it was put down, and a change of one dot changes only the line beside it. One stroke across a limb gives the whole line at once (`packages/mesh/src/knife.ts`), moved to the groove beside it |
| Dots of the far side | Can be hit through the model by mistake, which closed the loop too early | Only with See through on |
| Changing the line | Drag it, with an influence radius; a small one leaves a spike | Drag dots; the line stays smooth |
| Before the cut | The cut face is drawn in green through the model; flat, or a plug with height, taper, size and gap | A sentence says whether the loop is flat. The cut face and the connector are seen after the cut only |
| When it does not work | "Unable to fit a surface to the curve. Please adjust the curve." | Says what is wrong and what to do |
| After the cut | Parts named Model-1-1, moved apart by hand | Named parts, a slider for apart, way up, support, plates |

So the engine is ahead in most rows, and the way to it is behind. The two rows where the engine is behind are Exclude and the plug for any loop.

## What we build

**Four tools on the left of the 3D Splitter**, each with its name under its icon and a picture and one sentence when pointed at: **Split it for me**, **Click a part**, **Draw around it**, **Straight cut**. The first stays the main button. The sections of the side panel for the same things go away; the other sections (repair, smooth, hollow, pegs, filaments, plate) stay.

**One frame for every tool.** The tool takes the window: the side panel makes way for one small panel, with the steps on top, and one main button that says what happens next. Escape or Cancel goes back; it asks only when there is something to lose. Enter goes on. Undo and redo work inside the tool. The six view buttons show the model itself. A small card tells what to do now, in one sentence with a short moving picture of our own; it can be folded and stays folded.

| Step | Click a part | Draw around it |
|---|---|---|
| 1 | **Choose.** What a click would take lights up under the pointer. A click takes it; **Add** and **Leave out** (or Shift) correct it. Every point can be taken away again | **Draw.** Dots as today. The first dot grows when the pointer is near it: a click there closes the loop |
| 2 | **Check the cut.** The same step for both: the cut face drawn through the model, the line with its dots to change it, and how it is joined | |
| 3 | **Done.** The parts move apart a little, so the joint is seen. The new part is chosen, with its name ready to change | |

**Step 2, how it is joined.** Three pictures and None (owner, 2026-12-23: "You're making the connector type too complex"), the best one for this cut chosen beforehand: **Peg** (square, part of the piece where it prints best, with a hole in the other); **Round pin** (part of one piece, two where there is room); **Taper** (the outline of the cut itself, narrower and tapered, so it cannot turn). Each has its sliders at once, all alike and each with a reset: a peg width, length, gap and turn; pins one or two, thickness, length, gap and distance apart; a taper height, taper, size and gap; and all three their place on the cut and their tilt. The parts fade and the connector, its hole and the cut face follow the sliders. All else, magnets too, is under one closed More options. One line says how the part prints: "Prints standing on this face, no support" or how much support it needs. Every size is an estimate until it is printed, and says so.

**Which side gets the plug.** On the part that comes off, a plug lifts the rim of the cut face off the plate, and the rim then needs support. On the body, with the hole in the part, the part stands flat on its face. Both are judged and the one that prints best is taken; it can be turned round.

## Where we go further

- A limb in the colour of the body comes off with one click, at its joint.
- The seam goes into a groove or a colour edge when one is near.
- Support, way up and falling over are judged before the cut, not after.
- A dot on the far side is never hit by mistake.
- A message names the dots that are in the way and offers a button that puts it right.

## Order of work

| | What | Files | Depends on |
|---|---|---|---|
| **a** | Engine: a part from points to add and to leave out, limbs included | new `packages/mesh/src/pickPart.ts` | nothing |
| **b** | Engine: a plug for any closed loop, and a quick preview of cut face and plug | new `packages/mesh/src/loopPlug.ts` | nothing |
| **c** | The frame: tools on the left, steps, view buttons, card; Draw around it and Straight cut moved into it | `apps/web/src/split` | CX-42, CX-47 and W-12 merged: the same files |
| **d** | Click a part in the frame | `apps/web/src/split` | a, c |
| **e** | Check the cut, with the pictures of how it is joined (takes in CX-45c) | `apps/web/src/split` | b, c, CX-47 |

A design kept before this opens as it was cut: new cuts get a new recipe value that older builds refuse.

All five are built: a and b in PRs 235 and 236, c, d and e together in `claude/click-a-part` (2026-12-23).

## As built, and where it departs from the design

- **Where it is.** `cutTool.ts` has the steps and what can be taken back, `ToolFrame.tsx` the bar, the panel and the four buttons, `toolDesk.ts` what is asked of the model's worker, `pickJob.ts` with `pick.worker.ts` what a click takes. `LightUp` in `packages/render` draws what is lit up. There is no second engine: dots, joints, plugs and seams are the ones there were.
- **A new kind of step** in a kept split, `outline`: the line, the way the piece comes off, its plug or none, and every number it was made with, so that it is made again byte for byte whatever the defaults are by then. Builds from before refuse it. Peg and round pin, and a taper on a flat cut, are joints as before.
- **An uneven line** gets a taper, which can follow it. A peg or a pin needs a flat face, so with those the cut goes flat a little behind the line, as Draw dots always did. Where that face lies is only known once the cut is made, so it is made when a peg or a pin is chosen there, without keeping it: the face shown is the one that is cut, to 0.000 mm on a made-up post and on arms of both figures (the face that was guessed before lay up to 3.5 mm beside it at its edge). On the body the peg stands on the floor of the recess, which lies the end gap of 0.4 mm lower and is that much smaller: that floor is shown there, read off the body itself. A peg that is made stands on the face it was shown on, 0.06 mm from its middle. That cut takes 13 to 20 s on the two figures in the browser, so the peg is shown at once (0.24 s) on the face as it was guessed, with "Checking the cut…" and Cut not yet to be pressed, and under a new name on the exact face once the cut is there: its sliders start again on that one. Cut then takes under a second.
- **A taper from the seam, then flat, comes first** (W-75, 2026-12-29; owner, 2026-12-28: "I highly prefer taper/bulge infill cuts", "taper in a little and then cut flat", "starting from the edge"). For a drawn line, a clicked part and a straight cut through one place: the cut leans in from the seam itself, 2 mm deep at up to 45 degrees, and ends in one flat face, with 0.2 mm of room beside the taper and 0.1 mm at the flat face (`cutTaper` in packages/mesh/src/edgeTaper.ts on top of `cutAlongLoop`; numbers `taperCut` in packages/defaults, not yet printed). It is on the part that comes off, which then stands on its flat face; where that side has no room, on the other. Less deep where it has to be, 0.8 mm at least; a gap beside it of less than 0.2 mm where the skin leans in like the taper. No peg is built on it; under Connectors 1, 2 or 3 holes for loose pegs can be added. In a kept split it is a step of its own, `taper`, with every number it was made with; builds from before refuse it.
- **What a taper has to leave** (2027-01-01). Behind its flat face 1.2 mm of the other part stays (`taperCut.wallMm`, `wallBehind`, measured square to that face); else it is made less deep, or on the other side. An edge that runs out thin is no thin wall: a strip of up to 1.5 mm along the rim of the flat face, where the skin leans in under it, is left out. Nor may the taper itself be seen from outside: where the skin leans in nearly as the taper does (a cut across a slanting limb), what is left between them is thinner than the room in the joint. Where too much of it would lie open, the taper leans in by 60 degrees there instead of 45, and then no more than 1 mm2 may lie open further than 0.5 mm from the line, else it is less deep or on the other side. Too much is 0.02 mm2 for every mm of the line (2 mm2 at most) further than 1 mm from it, or, for a joint up to 2 mm deep, three times that further than 0.5 mm: 2.8 mm2 is little round a waist and a hole in the front of a foot; that is steeper than what prints without support, over the 2 mm of its depth, and not tested in print. This last rule is for cuts by hand only (`openMm2`). Before, only the height of the whole part was looked at: a joint could leave 0.06 mm, or come out through the skin on the other side and leave a ring. Check before printing does not look at this yet. Cuts that were kept without the number are made again as they were. A line of three to five points keeps them all as corners, so a square gets its taper. Places clicked at once whose lines lie 3 mm apart or more come off one by one, each with the joint it gets alone, in one step to undo. NOT TESTED in print.
- **One press for all joints.** Taper under "For all joints" makes the whole split again with it (`taperAllJoints`, `taperAll.ts`), all of it or nothing, as one step to undo. Straight cuts through one place and cuts along a line are made along the same line; an object that the app cut out is cut as a new split would. A joint with no room keeps what it had, and it says how many. Pins, pegs and holes for loose pegs come off the joints that are flat behind their taper, in the same step, and it says of how many; magnets and the way an eye is made stay. Not made again: cuts through several places at once, parts split by colour, cuts by Draw dots, a limb with its root, and eyes and claws that sit in a taper of their own.
- **Which connector first, until 2026-12-29, and where a taper from the seam has no room.** An eye, a mouth, a belly or a claw: taper. Anything else: a peg where the cut is flat and wide enough, else a taper. Where nothing fits, such as a small claw: none, only the face is shown, and it says that the part is too small for a connector.
- **The view comes closer** when a cut is checked, and looks at it from the side the piece comes off to. After it all of the model is seen again. A dot on the far side shows a hand, and a click on it turns the model to it. It is never dragged from there.
- **Six sides** (owner, 2026-12-24) are at the bottom right of the whole 3D Splitter, not only in a tool, as pictures of the model itself in two rows of three. Until a picture is there, a small cube of our own has that side filled. A click or the keys 1 to 6 look from there at all of the model. While a cut is checked, the cut stays in the middle, as near as it was. The 3D Splitter has no view cube, and gets none: the cube of the 3D Editor and six pictures would be the same thing twice. Where the view is narrow, the pictures go above the bar with Together and Apart, and the bar folds in two.
- **The side panel** has the steps Prepare, Cut, Join and Print. The four tools lie on the model, so they are there in every step and need no scrolling. Only while an older way of cutting has the pointer (a line across the model, dots, a colour to choose) they make way, because a line may start where they are. A tool takes the place of the whole panel and comes back to the step Cut.
- **By name.** A list of what was found (arms, legs, eyes) chooses without pointing. It is the way by keyboard, and the view turns to what was chosen.
- **The old sections stay for now** (lead decision). "Split off an object" and "Cut straight" still have what the tools do not. Before they can go, the tools need, and none of it is built yet:
  1. **Smaller, Larger and Cut deeper** for what a click chose in "Split off an object": the tools take what a click finds as it is, and cut along the line only. A brush to paint what comes off, for a part with no edge and no colour of its own, is asked for with these; neither section has one today.
  2. **Colours**: "Split by colour" and "At joints" propose many parts at once, with a list to look through, "Smooth seams between colours" and "Parts, at most". Click a part takes one area at a time; it needs "all of this colour" (every eye, every claw) and that list.
  3. **A cut by numbers**: "Cut straight" has "Which way to cut" and "Move the cut" as a number with a slider, and a line drawn across the model for a slanted cut. Straight cut places and turns the plane by hand only: it needs the height and the two angles as numbers, and "level" and "upright" to go back to.
  4. **Divide in two**: a line across a large part, and both sides get one connector, as one step to undo. Also several cuts at even distances for a part that does not fit the plate.
  5. **Draw dots** of "Cut straight" is Draw around it already; what is left of it there is the cut that goes on outward through a groove, for the rim of a shell.
  6. **Magnets** while the cut is checked (now only afterwards, with the joint), and **dots by keyboard**.
  7. **A kept split of the old kinds** still opens: its steps stay in the code whatever the panel shows.
- **Magnets** are not offered while a cut is checked. They are chosen after it, with the joint, as before.
- **What only the cut finds out is said before Cut.** The check looks at the face and the connector. That a part is joined to something else as well, beside the line, or that the face would come out of the part, only the cut itself finds. So the cut that is shown is made once without keeping it (`cutTry`), 0.7 s after the check stands still: what is in its way is said there, with the dots in the way marked and the flat cut offered where one can be made. Cut then takes the parts that were made, and is there at once. Pressed earlier, it tries first and cuts only what came out. Straight cut is not tried: it is a cut of the splitter itself, which says what it goes through.
- **The tail of the larger figure** lies against the body beside its own line, so along that line it does not come free: with the way it comes off leaning 30 to 45 degrees two of 24 ways cut it, with the seam 0.8 to 1.3 mm beside the line, which is no cut to offer. It is refused before Cut now, and "Cut flat here instead" takes it off.
- **Exact sizes** (2026-12-24, made-up bodies with known sizes). The gap between the wall of a plug and the wall of its hole, square to the wall: 0.1500 mm for 0.15 asked on level faces and on faces that rise and fall by 3 mm (it was 0.129 to 0.24 there), 0.0500 for 0.05 at 15 degrees (was 0.022 to 0.075), 0.3000 for 0.3 without taper. The end of the plug to the floor of the hole: 0.4000. What is shown lies on what is cut to 0.0000014 mm. The two parts and the room between them add up to the model to 0.0001 mm3. The height of a plug on a face that is not level is counted from the highest point of the face: 4 mm asked on a collar of 3 mm is 6.5 mm at its lowest side.
- **Known and left as it is.** Along a line that is not flat, where the skin of the rest stands level or rises right beside the line, the wall the cut makes stands 0.1 mm beside the line and is up to 0.6 mm high: the part takes a lip of 0.1 mm with it. A cut reports it (`stepMm2`, `stepMm`, `rimMm`): 0.6 to 32 mm2 on the two figures. A flat cut has none. A patch cut off a level face is a lens 0.6 mm deep, not a disc.
- **Refused where it cut wrongly before, without a word.** A piece thinner than 0.4 mm along the way it comes off (a line a hair under the end of something cut a film of 0.005 mm): "too thin to print". A line that does not go all the way round something thin, a fin or a wall under 3 mm: only a layer of 0.6 mm came off and the rest of the fin stayed, now "does not go all the way round it". Both only for a new cut: one that was kept is made again as it was. A peg, a pin or a taper of the joint with no room on a small flat cut (a claw, a rod of 2.6 mm): shown all the same or as a bare face, and made as a joint without it; now None by itself with "Too small for a connector: glue it on.", and said when it was chosen by hand (`joinShow` hands back `fits`). A click that the view finds on the model and the look of it does not, at its very edge, says that it missed. A click beside the model does nothing, as everywhere in the 3D view.
- **With clean seams** (2026-12-24). A new cut of the tools is kept with the newest cleanup (13) like every other cut, and the cut that is tried before Cut is made with those numbers (`loopSizes` of the worker), so that Cut takes what was tried. A step kept before has `seams: true`, which is cleanup 12: it is made as it was. What is in the way of a cut stands above the main button, not in the list above it, so that it is in sight in a small window.
- **A band round a part** (CX-64, 2026-12-24; a trial, NOT printed). The bead of another colour round the edge of a shell comes off as a ring, so that shell and ring can each print in one filament. The two cuts there were are refused on the line between the two colours: a cut along a line with a plug ("The face across this loop would come out of the part") and a cut along the edge with a flat floor ("The part is too thin behind this loop"), because the band is only 5 to 8 mm wide and the line climbs 34 mm on a figure of 150 mm. `cutBand` in `packages/mesh/src/bandCut.ts` is the general thing:
  - **Shape.** From the line the wall goes 1.2 mm straight in (`edgeMm`), then 1.5 mm inward at 45 degrees (`lipMm`, the lip the ring lies on), then down leaning inward by 25 degrees (`leanDeg`), never further than a third of the way to the middle. Above the line a sheet goes 3 mm outward the way the groove opens and then straight up. What the band goes round keeps everything inside that wall as a plug through the ring; the ring's hole is wider by the room of a seat (0.15 mm) except for a ledge of 0.2 mm right under the line, so that the seam on the skin stays closed.
  - **The line** is the edge of the colour, made even: where it turns off into the end of a groove of the shell for less than 3 mm, it goes straight on (`evenLine`), and the colours beside it are settled by the smoothing every seam has (cleanup 13).
  - **No connector.** The ring is held between the part that goes through it and what that part sits on. The pins of the shell stay on the shell. Order: lay the ring on the body, then push the shell through it into the body.
  - **In the plan** it is an item of its own under its shell, "Shell rim", not ticked. Ticking it ticks the shell; leaving the shell on the body unticks it. It is offered only where the shell's rim has skin of another colour over 8 to 60 % of the shell and a line round it at least 0.6 times as long as the shell's edge. The first real figure gets no such item.
  - **Measured on the second real figure** (150 mm, in Node, the whole plan with the item ticked): 12 parts, all closed; shell 180.4 cm3, ring 23.7 cm3; room between ring and shell 0.148 mm at the median with 76 % of the face between 0.14 and 0.16 mm, between ring and body 0.150 mm at the median with 55 % between 0.14 and 0.16, 11 % touching and 9 % at 0.3 to 0.5 mm, both where the body's old groove cut is the other face; least section of the ring 20 mm2 (6.2 x 6.7 mm) where the tail comes in, 30 mm2 and more elsewhere; 15 mm2 of the band's colour stay on the shell, and the ring keeps 707 mm2 of darker skin on its underside, in the groove out of sight. The app's check before printing names no thin wall on shell or ring. A stricter measure of our own, straight in from each face, finds 3 % of the ring's faces under 1.2 mm, at the sharp edge of the lip and at the tail.
  - **Open.** The ring is a saddle, not flat: it needs support wherever it lies. Nothing was printed: whether the ring goes on, stays, and whether the seam closes is not known.
- **Small parts lie flat** (owner, 2026-12-27, after a print whose flowers, 9 mm wide, stood on a peg and a support holder). From cleanup 25 and peg layout 9 a part that is small at the size it is printed (`howHeld`, `splitterDefaults.heldBy`: 15 mm across, up to 30 mm when light and low) gets no peg or pin of its own. In this order: a flat back in a shallow seat of its own outline; a flat back glued on a flat face, where the wall is too thin for a seat; the cut it had before, where no flat back can be made or that one prints as well. Limbs and heads keep their pegs. Eyes, mouths and other inlays go deep to a flat back (`deepInlay`), so that nothing of them begins in the air. That back is flat unless a slanted one is asked for (cleanup 25). A peg or a pin chosen by hand is made all the same, on the larger part, and the panel says that one this small often prints badly. NOT TESTED in print.
- **Loose pegs unless a built-in one prints well** (owner, 2026-12-27: "small integrated connectors tend to get messed up"). From cleanup 26 a cut makes no square pegs of its own: it says where they fit (`PegPlace`), and from peg layout 10 the joint decides. A peg is part of a part only on the largest part, where it is at least 5 mm thick and stands within 10 degrees of straight up as that part lies on a flat face (`splitterDefaults.pegs.loose`). Anywhere else both parts get a hole and a loose peg, 5 x 10 or 3 x 6 mm (3 x 9 mm where the joint slopes) with 1.2 mm of wall, in the middle of the joint, saved lying on its side, with one spare of each size. Joints too thin for that (arms) get 2 mm round holes for cut pieces of 1.75 mm filament. "Filament 1.75 mm" is also a connector to choose, for one joint, for all or in the plan, on parts of any size with room for its hole. "Loose peg" or "Built in" can be chosen per joint. Tapers and seats stay part of their part. NOT TESTED in print.
- **Not yet.** Dots cannot be set by keyboard. One click takes one claw, not all of a foot at once.

## Split it for me: parts by shape and colour

Owner, 2026-12-27. For a figure of several large colours that fits the plate. Nothing here was printed.

- **Pieces and joins.** `shapeFigure` (`apps/web/src/split/shapePlan.ts`) makes the smallest pieces once, and a list of joins from the weakest to the strongest line. A plan of any number of parts is the first joins of that list, so more or fewer parts need no new planning.
- **Colour first.** Hair with its braid, stripes, flowers and eyes with their lashes come from the colours (`figureParts`, `faceParts.ts`). **Shape then** places seams in grooves and tells apart what has one colour: arm and bodice, two hands, collar and dress (`shapeParts.ts`). It works on a light copy: folds and local thickness (shape diameter, Shapira and others 2008), a smallest cut along concave edges (Golovinskiy and Funkhouser 2008), and the line is settled again on the full model.
- **By hand stays.** A part that was renamed, unticked, given a connector or split off by hand is left as it is at every number of parts (`byHand` in `model.ts`).
- **Split a part further** takes the next best line in that one part or in the body, and says so when there is none.
- **Before.** `splitterDefaults.shapeParts.on: false` gives the plan there was. Figures of one body colour and figures too large for the plate always get it. Kept splits store the parts themselves and do not plan again.
- **Every colour its own part** (`everyColour.ts`, owner, 2026-12-27) is the same plan with each connected area of one colour as a piece, the eyes excepted. What is too thin, too small, hidden, on bare skin or a shade has next to no worth, so it joins its neighbour first; `mixedIn` works out from the list as it stands which part has a second colour and why, and `planTake` takes that off all the same. Sizes: `splitterDefaults.shapeParts.every`, NOT TESTED in print.
- **Click a part, then put it right** (`pickArea.ts` in packages/mesh, `pickJob.ts`, `cutTool.ts`; owner, 2026-12-27). A click gives one of the areas round it, from small to large: the things that were found on the model and the regions of its tree; the slider goes through them. Each stroke of the brush is kept by itself, as the skin it put on and took off after its edge settled, and is laid over whatever area the clicks give, so that it stays. What is clicked to stay behind is told from the rest by the border search that Leave out always had. With a plan open the same tool works on the skin of the one part that was clicked, and its result goes into the plan as a part of its own.

## Done means

- The two real figures: every limb, eye and claw that the owner takes off by hand comes off with **Click a part** in at most three clicks, and the same ones with **Draw around it**. Pictures with the parts fully apart, from the front and from behind.
- What a click would take lights up within 0.1 s of the pointer resting there; the preview follows a slider within 0.3 s; both measured on the larger figure.
- Someone who has never seen it can say from a picture of each step what to press next. At most about seven choices in view.
- By keyboard, in both themes, at 1024 × 768.
- Open until a print: how wide the gap of the plug must be for each filament.

## Room behind the seams: what a cut hands over

A cut only cuts: snug, with nothing taken off for room. The room is made last, on the finished parts, by `withRoom` (packages/mesh/src/jointRoom.ts) through `apps/web/src/split/rooms.ts`. Any cut fits it, exact seams with a rim of gap 0 as well, when it gives this:

| What | How it is given | Why |
|---|---|---|
| Hidden faces | `source` of each part: -1 for every triangle the cut made, the number of the old triangle for skin. No skin marked -1, and no cut face marked as skin. | Only faces marked -1 ever give way. |
| Rim line | Nothing extra. It is read off as the edge between a triangle of -1 and one of skin, so these two have to share their corners exactly. A line that was worked out more exactly has to be in the mesh, not beside it. | Depth is measured from the skin that is seen: 0 at the rim. |
| Inward direction | Nothing extra: it is the way deeper under the skin. A direction kept by the cut may be used to check, not instead. | One rule for all cuts. |
| The joint | One `seatsOf(of, parts, cleanup, { way, withinMm, keep })` per cut. `of`: the part that was cut; `goes`: the piece that comes off; `way`: how it comes off, null when the cut has none. | Which side gives, and the check along its own way. |
| Where the two meet | Both parts closed, in the same place as in the figure. Hidden faces that belong to the joint lie within `withinMm` of each other: 0.5 mm, or 0.05 when the cut already has a gap of its own that is to stay. | Further apart is no joint. |
| Pegs of the cut | `keep`: a box for each peg that is part of a piece. | They keep their size and their own gap. |
| The part before the cut | Kept under the key `of` while its cut is there. | Only by it is a flake made by the cut told from a thin sheet of the figure. |

What this step then makes of a rim with gap 0: a flat joint goes on touching over the band (`bandMm`); a bent one touches at the seam itself (`ledgeMm`) and has `rimMm` behind it, also right through to the skin where the face runs along the way in, as there it would rub all the way. So `splitterDefaults.jointRoom.rimMm` decides the rim where the wall there is thick enough. Beside a seam that ends in a pointed edge the wall of `wallMm` leaves nothing to take within the first 1 to 1.3 mm, and the rim stays as the cut made it: 0.15 mm for a part pulled straight off (`cutPull` takes `rimMm` for a joint of 6 mm across or more, and `pull.gapMm`, 0.10, for a smaller one), and none at all after a cut with gap 0.

From cleanup 23 on the first layer of a part that is printed on a hidden flat face of its joint is set back (`firstLayerBack` in packages/mesh, `jointRoom.firstLayer`). That layer comes out a little wider than drawn and can jam deep in a hole that fits. So the part itself loses 0.3 mm all round up to 0.2 mm above the plate, and is back at its full size at 0.6 mm. Only where the face and the one beside it are both hidden: what is seen, and 0.05 mm beside it, stays. Holes in that face stay too. A face that would keep less than three quarters of itself is left alone, as it has to hold the part on the plate. A part on a support of our own has no such first layer. More room in the other part was tried first and is not made: most of the jam lies within 1 mm of the seam that is seen, where the other part can give nothing without opening it. What it cannot help: where the edge on the plate is the visible seam itself, the wider layer still rubs there. NOT TESTED in print.

From cleanup 24 on a part that comes straight off, such as hair round a head, has no film behind its seam that follows every bend of it, but a taper from the very edge and then one flat face (`flatten` in packages/mesh/src/pull.ts, `pullFlat`; owner, 2026-12-28, after the bulge fill of Aimia; the method here is our own). The taper goes into the part only: a flat face on the other side of the seam would leave the rest thin along its own skin, which gave chips and holes at the forehead of a figure. The plane is the one along which most of the joint is flat, square to the way out or leaning with the seam. Where the part would become too thin, the face stays lower, and a joint of which too little would be flat keeps the old shape. The room of such a joint is on the taper (0.2 mm), and the flat faces lie nearly on each other (0.1 mm, `jointRoom.flatBack`). NOT TESTED in print. No peg is built on such a face (owner, 2026-12-28: "flat with no connector or separate peg instead, for printability"): `planPulls` weighs how much of a joint lies flat (`pullFlat.worth`) in place of the width of a peg, the part says `why: 'apart'`, and its joints stay plain (`PegOptions.loose`) until loose pegs are asked for, 1, 2 or 3 of them ("option for 1, 2, or 3 in case it is needed for alignment or stability"), as far from each other as they fit.

A part is made hollow before it gets this room, so its wall is made thicker behind every hidden face by the most that may be taken (`behindOf` in rooms.ts, `behindMm` of `hollowPart`): the wall that was asked for is what stays.

`rimMm` (0.15) and `bowlMm` (0.25, the room hidden in a large bowl) were chosen by the owner after one test print on an A1, one joint, three values (0.15, 0.25 and 0.38 mm inside), on 2026-12-27. That does not prove them for every joint, printer or filament. Walls that touch all round over the first 0.3 mm may bind.

## Prepare · Free what touches (small gaps, 2026-12-26)

**In the app.** Prepare has the button **Free what touches**, for a whole model before cutting. A click takes a thing as **Click a part** does; **Find them for me** lists what lies against something else, with ticks. Only those where it is known how they hang on are ticked by themselves; for the others the likely place lights up, and **Yes, joined there** or one click at the right place says it; until then **Free it** waits. With a plan, its dots or cut parts gone over open, the button changes nothing and says what to finish first; saving waits while the result is only looked at. The result is checked against the model before: more holes, pieces or places where the surface goes through itself refuse it, older ones do not. **Gap** is in mm (0.4 at first, 0.2 to 0.8). **Free it** works in a worker of its own, one thing after the other; Cancel ends that worker. What comes out is only looked at, **Before** and **After**, until **Keep it** makes it one step to undo; **Put it back** leaves the model as it was, with the choice still there. A refusal stands beside its thing and the others go on.

- Files: `free.ts` (state), `FreePanel.tsx`, `freeJob.ts` (what touches, where it stays joined, one thing after the other), `free.worker.ts`, `freeDesk.ts` (in the model's worker). The step is `free` in `recipe.ts`: the things as choices of triangles, where they stay joined, and all sizes of the engine, so a saved model comes out the same. If one of them can not be freed again on opening, that is said, never skipped.
- What stays joined, when no click says it: arms, sleeves, gloves and what is smaller than the thing; hair stays on face and head. What comes free: the body, the dress, hair and what is larger. Gloves are found as things of their own. Where face and arms are one piece of skin, only closed outlines that lie almost wholly on the clothes and where the skin does not come out of them are opened (`splitterDefaults.free.arms`), so the neckline and the sleeves stay joined. This goes by names, sizes and directions and can be wrong, hence the unticked ones.
- Colours: the skin that comes to light, and old skin within 1.5 mm where the two colours ran into each other, takes the colour of the nearest clean skin of its own side (`freeColours.ts`). The 1.5 mm is for a model 150 mm tall and follows its height, because the colours ran in its picture. A colour that goes on as a patch of its own beyond that, such as a lace, is meant and stays. Only colours change there, never the shape.
- Sizes: `splitterDefaults.free` and `smallGapDefaults`. NOT TESTED in print.

**The engine.** Call `smallGaps(mesh, chosen, smallGapDefaults, attachment, { colours, tick })` with a connected indexed solid. `colours` are red, green and blue per triangle of the original; without them fewer edges are turned beside the gap. `tick` is called again and again, and what it throws stops the work. Pass the neighbouring triangles to keep as `{ triangles }`. The selection can contain several pieces. Keep each marked arc welded, including when a rim continues from the joint onto a surface to free. An explicit edge on one of several rims marks that whole rim. Without a mark, the largest footprint wins (medium confidence only if over twice the next area). A single outline uses the highest edge, preferring an end on ties and then the lowest X, Y and Z, whatever the order of the triangles, with low confidence: ask before Apply. Show the returned attachment, including any widening at short edges and small contacts right beside the joint, which stay joined because they would get too little air.

When opening a gap under a limb, include both the joint and anything held in the attachment mask. When opening a gap behind the held detail, include the gripping surfaces. The operation does not infer a grip from colour. The mask must come from the caller.

How it works, in this order:

1. The outline is laid into the crease between thing and body, by up to 1.5 mm and never beside a joint. A colour that runs up the wall would otherwise leave a strip of the thing standing on the body. Triangles that change sides are shown (`shown`) in the colour of their new side at that contact; `source` still says where they lie. The middle of a narrow strip between two runs of the outline, such as the body between two fingers, never changes sides.
2. Long triangles are halved, down to 0.4 mm beside the outline, because long thin ones show as teeth where the skin is bent.
   When the result would be refused as too thin or for want of room, a tunnel in the skin finer than a printed line (no more than 1.2 mm round) right beside the contact is looked for, stopped up and taken out (`pores.ts`), and the work is done once more; such a tunnel would leave a film under the new skin. Without one, the first refusal stands.
3. The contact is cut along the outline and closed twice. The body's new skin and 0.6 mm round it settle as one bent sheet; body points further out stay to the point. The thing's underside starts as a copy of that skin.
4. The thing shifts off the body by the gap plus a small margin. The shift is carried along the whole thing and runs out to nothing at the joint, so the shape stays. A thing joined at two ends moves in the middle.
5. The new edge of the thing is rounded within 1.5 mm, fading out towards the joint, but never over more than half the way to the middle of the contact, so that a finger is not hollowed out. Places still too near are pushed further, spread over the whole thing.

An outline with long edges (0.6 mm on average) belongs to a plain shape with sharp edges, so its fill stays flat and nothing is rounded. Default air is 0.4 mm, as in the figures cut by hand, and runs out within 3 mm of the joint. All sizes are NOT TESTED in print.

The work is done on a copy sorted by position, so the order of triangles and points does not change the result. Points of the input keep their numbers.

Before it returns, `gapFault` (`gapCheck.ts`) judges the finished mesh against the model as it was. It does not know how the gap was made, looks at every triangle near one that moved, is new or got other corners, and refuses where it cannot be sure:

- One closed shell, with one fan of triangles at every point, in the input as well.
- No new crossing or touching, and none that was there gets deeper; a crossing that ends exactly on the sides of the triangles counts. No triangle folded onto a neighbour or without height, unless it was before.
- At least 0.8 mm of material straight behind every point, up to the very edge of the new skin. Allowed is old skin that was already nearer than that, and no more than 0.06 mm nearer now, or that stood at the limit and moved by 0.005 mm at most; and a true edge or corner, where every solid is thin. That is one where the two faces really meet at one edge near the place, now or before the new edge was rounded, or both reach the joint there. A side between them, however low, makes it a wall; only a corner blunter than about 53 degrees may be rounded or cut off.
- Full air everywhere further than 3 mm from the joint. A triangle that reaches over that line is divided only where something is too near; the last pieces on the line count whole. Besides, every contact must come free somewhere.
- No more than 1.2 mm for the thing and 2 mm for any point (`movedMm`). The points of the new skin are measured from the taut fill of the cut.

It refuses in plain words, and `at` of the error names one place where it is too thin or runs into something. Before each step that adds triangles it counts them and refuses beyond 4 million. There is no unchecked preview mode.

Open for review - raised folds end at the fill instead of running on under the thing. Physical validation remains open. Split it for me does not free anything by itself.

### Where a thing cannot be lifted off (`slit.ts`, 2026-12-29)

`smallGaps` bends a thing away from what it lies on. A hand on a hip or a braid down the whole back has no room for that, or gets too thin. Then `freeJob` goes on with `slit`: the thing stays as it is, and the gap is taken out of what it lies on.

1. The contact is found and spanned by a sheet as before (`sheeted`). The sheet is evened out like a soap film.
2. The skin of the thing round the contact and the sheet close it there. The distance from that skin, inside or outside, says what goes away: all from just under the sheet to the width of the gap. Towards the joint the gap gets narrower and ends bluntly; run out to nothing, both sides touch there.
3. That room is made with `levelSet` of Manifold and taken off the model. Only the largest piece stays. A loose piece larger than a crumb means that the thing would come off, and it is refused.
4. It is checked that the new skin of the thing and that of the body hang together nowhere but at the joint. New skin takes the color of its own side.

A saved thing that was done this way says so (`slit: true`), with the sizes beside it.

## Prepare · Move a part (2026-12-29)

A chosen area goes where it is dragged, with a soft edge (`softMove.ts`). How far a point goes along depends on its straight distance from the edge of the area, so that a round arm stays round where it bends. The edge and all beside it stay to the last bit, and only points move: triangles and colors stay. The area is chosen as **Click a part** does it, or with a brush that only takes skin that hangs together under it. The step keeps the area, the softness and the way it went. It is refused where the surface would go through itself, or where a protected place would change. An arm that is fused to the figure needs **Free what touches** first, or the skin beside it is stretched.

## Go over the parts (2026-12-26)

Mistakes of Split it for me are put right on the plan, in colour on the model, not on the cut parts.

- Engine: `packages/mesh/src/planFix.ts` (who has which triangle, give, take, brush, edge by mm, line, stray bits, `settle`), `rejoin.ts` (the body as it was, less what the cuts that stay took). Worker side: `apps/web/src/split/planFixJob.ts`. Sizes: `splitterDefaults.planFix`.
- Screen: `walk.ts` and `WalkPanel.tsx`. The plan keeps its own steps back and forth (`PlanState.back`, `forth`).
- A plan holds an area as whole triangles, so "0.5 mm" on the plan is right to about half a triangle; the cut evens the seam after that.
- After a cut `cutPlan` remembers, for each part, the part it was cut from, what came off and what was left (`PlanCut`). It lasts as long as the page is open and the parts are the same. "Cut again": `planChanged` tells which parts differ; the step `rejoin` gives the body back with the room of all cuts that stay; only the parts that differ are cut from it. When that body does not pass its checks, the whole plan is cut anew; when a part cannot be cut, the old parts stay.
- The memory of the plan is not stored with the model: after it was closed and opened again, the walk starts from a new plan.

## Another size after the split (2026-12-27)

Height, Width and Depth stay where they are after a split. Typing one asks first and says roughly how long it takes; then every step of the split is made again on the model at that size, corrections included, in a worker of its own (`resizeSplit` in `model.ts`, `newSize.ts`).

- With the figure go: lines, planes, places, areas, how far into the figure a cut goes. In mm stay: gaps, pegs, pins, tapers, seats, plugs, walls, the band of a smooth seam and the limits of smoothing.
- What was done to the whole model before the first cut stays done at the size it was done at, and a step to another size follows it, as the cuts are kept by the triangles that came of it.
- A connector that no longer fits is chosen again by the app, or left out, and the message names the part.
- All or nothing: the old model waits with its worker until the last cut is made and every part is where it belongs. Only the old split is stored until then. One step of Undo puts it back whole. Cancel also restores the previous Redo history. A pending resize may temporarily hold a third worker to preserve that history. After success only the current and previous sizes stay in memory.
- The 3D Editor and Splitter keep the same model and library revision across a size change. Replay retains grouped plan steps, deleted parts, colour cleanup and filament assignments. The workers match brush strokes against the scaled skin of the original part. If a filament can no longer be placed, the resize stops.
- Each cut reports fresh joint faces. The print checks and export use these faces and the current print orientation to make the room behind each seam in millimetres, as described below.
- "Up to a point": the clicked place gets the typed height and the figure changes evenly.
- One part alone cannot be made larger: it would not fit the others.

## Paint with filaments (2026-12-27)

What the model prints in, chosen and seen in one place (`PaintPanel.tsx`), before and after a split.

- **Paint is no cut.** What is chosen and painted is kept beside the cuts (`handPaint.ts`, `recipe.paint`), so nothing is cut again for it. Each change is a step of Undo. A design without paint is written as before.
- **By hand** is a layer over the colours of the file (`packages/mesh/src/coats.ts`): for each part the filament of each triangle, packed. A part that has none of its own takes it from what it was cut from, by the triangle of the file and the place. A face made by a cut gets the filament the part has most of.
- **One function gives a part a filament**: `setPartColour` in `paintPart.ts`. Other tools use it instead of one of their own. "One color" is something else: it says which colour of the file a part shows (`partColour.ts`).
- **Clean colors lie under the paint.** Everything that shows, counts or saves filaments starts from the clean colours of the parts (`partPaint.ts`), and what was put on by hand lies over them, triangle by triangle. So cleaning never changes paint, and a streak that is gone needs no filament.
- **One plan** (`useInkPlan`, `planInks`): the panel, the Print tab, the sheet and the file read the same one. The view asks the worker with the same function as the file (`printsIn`), so what is seen is what is saved, triangle by triangle.
- **Matching** is by CIEDE2000, in words for people (`likeness` in `spools.ts`). The limits are in `splitterDefaults.filaments.paint`. Without the choice "Prefer Bambu" the nearest wins; with it a Bambu filament does, unless another is nearer by `muchCloser`, which is then shown beside it. A silk filament comes before a plain one only when its colour is nearer by `silkCosts`, because skin came out as shiny pink. All plain PLA of Bambu Lab counts (`products` and `alsoOurs`), so light skin finds a skin colour.
- **White stays white**: for paint, white is a colour of its own beside a pale one (`whites` in `paletteOf`). The palettes that find parts to split are as before.
- **Small details stay**: a small colour in at most three solid patches, clearly unlike the others (`details` in `paletteOf`), is given up only after shade and specks, which lie about in hundreds of bits. It never costs a colour above half a percent of the surface.
- **Special plastics** (`paint.special` in the defaults) and spools of several colours are never matched by themselves, only by hand.
- **Without a filament**: a colour that nobody chose a filament for ("Match automatically" off), or whose filament is not in the catalogue any more, has none (`open` and `gone` in `planInks`). The filament a colour really gets, one that was left out too, comes from `spoolsToPrint` alone: for the check, the main colour of a part, the view and the file. `splitJob` makes no project then; `missingWords` says what is missing. With one filament for each part, only the colour the part gets counts.
- **Paint and "Cut again"**: the paint of the pieces from before goes straight onto the new parts (`handOnto` in the worker), never by way of the joined part, where a triangle that was cut is one again and holds one filament only. What was there before stays for Undo.
- **Strokes** that were accepted are always painted; only closing the model lets them go (`finishPaint` in `byHand.ts`). One that failed is remembered and said before the panel closes.
- **How a part is held** is asked above "Save the project" when our support cannot only touch it (`HoldAsk` in `Filaments.tsx`); the answer goes on with saving.
- **Grams** come from the same estimate as on the Print page, once the model is painted and a printer is chosen. Until then no grams are said.
- Colours on a screen differ a little from plastic; the "?" says so. No match was compared with a printed piece yet.

## Quick preview (2026-12-27)

The owner decided to have a rough split to look at and correct first, and the exact cut after it. As soon as the plan is there, the view shows its parts as pieces of their own, to be pulled apart with the slider and marked "Quick preview: edges, pegs and part count may still change".

- A piece is the triangles of the model that the plan gives to that part, in their own colors (`packages/mesh/src/planPieces.ts`). Nothing is cut. The line between two parts is evened out by moving its points along the surface, for both sides at once, so neighbors always meet. No point moves further than `planPieces.mostMm`.
- What lies open behind the line is closed by the skin with the least area over the edge, then stretched even. One skin serves both sides of a joint. An edge that ends where the model itself is open stays open: shown as it is, not guessed.
- A correction makes only the pieces new that it touches. The preview is made in the model's worker and dropped when the plan goes or the model is closed.
- "Cut it" starts the exact cut, which knows nothing of the preview. Each piece gives way to its exact part, with a count. Stop takes effect once the part being cut is done: the cutting library cannot be interrupted in the middle. Before the first part is finished, the plan and its preview are there as before. Later the finished parts stay: see "A cut that is not finished".
- The cut is one operation (`operation` in `model.ts`). Until its last step nothing is stored. The parts from before wait in the worker (`holdParts`), because a new cut can give the names of undone parts to others: so a cut that is stopped or fails before its first part is finished goes back, with everything that could be redone. "Cut again" goes back by itself (`recutPlan`): the parts are as before, and the corrections wait under "Go over the parts". `gone()` is asked after every wait.
- A click or a stroke on a piece carries the name of that piece, and only its own skin is looked at (`skinOfPiece`). A ray that meets the skin from behind came through a closing face: that is no place on the model.
- A part that hangs together in several places is shown as several pieces (`id~2`). What is smaller than `planPieces.crumb` of the largest stays with it. The exact cut can still give a part more or less, and the view says so.
- The exact parts take the colours of the plan along (`ModelPart.tint`). They are not stored: opened again, a model has the usual colours.
- Saving, the assembly sheet and the Print page refuse a preview and say why.
- While a part is changed by dots or clicks, or with "See through", the whole model is shown as before. A straight cut that only makes the model fit the printer has no piece of its own.

## Locking a part (2026-12-29)

A lock beside each part in the list. A locked part keeps its shape, its seam, its connectors and its colors, whatever is cut, planned or cleaned next to it. What would change it is refused in one line, with **Unlock** beside it.

- Connectors are laid out anew from all parts after every change. A lock therefore holds them as they were made (`KeptJoints`, `packages/mesh/src/keptJoints.ts`), one by one: when the part beside it is cut, each piece gets the connectors that end in it. No new connector goes into a locked part.
- A cut that would go through a held connector, or leave less than its wall round it, is refused after it was worked out and before anything changes.
- Colors: what the part showed is held in few numbers (`LockedLook`), so clean colors and "one color" pass it by.
- Refused for a locked part: cutting, deleting, joining to another, hollowing, one color, painting, another connector. While any part is locked, the size of the figure stays. While a locked part has connectors, connectors stay on. A name and hiding are free.
- "Split it for me" and a plan that is opened again leave locked parts out.
- Kept with the design as `locks`, in a recipe of version 4. A version from before refuses that file: it would lay the connectors out anew, and a part that is printed already would not fit. Designs without a lock are kept as before. A damaged lock is left out and that part is not locked.
- Locking and unlocking are one step of Undo each. Once a design is opened again its locks are no step any more, and Undo does not take a locked part away.
- Not held: the room behind a seam (made when saving, from how the part beside it lies) and which filament stands for a color of the whole model.

## A cut that is not finished (2026-12-29)

A plan takes minutes. When it is stopped, or something breaks, what is finished stays, and a box under "Split it for me" says how much is cut and what is left.

- Stop waits for the part being cut, with its name and connector, then ends. Out of memory, or the cutting library broken: the model goes back to the last finished part (`isSafe`, `backToSafe`). The part it broke at is told apart from those it never got to.
- It is stored once, at the end, and is one step of Undo like a whole plan. A model whose library broke has to be opened again, with its finished parts.
- **Cut the other 3** goes on (`cutRest`) from the parts there are: the same cuts in the same order, and the seams are made smooth once all are cut. The parts come out as if nothing had been stopped, to the last corner.
- A part that could not be cut has a line with the reason. Its name shows the part it is still on, **Fix** opens "Go over the parts" right there, and only that part is cut. When it still does not work, the others stay and it is said again. The cross leaves it on the figure.
- What is left is known (`PlanCut.open`) as long as "Go over the parts" is: until something else is changed or the model is closed. The finished parts are saved, the list is not.

## Comparing two splits (2026-12-29)

**Keep this split** below the list of parts keeps what is in view as "Split 1". **Compare** opens a window with the split now on the left and a kept one on the right.

- Both views turn together. Front, Back, Left, Right, Below, a slider that moves the parts apart, and a check box for a color per part.
- Told of each: parts, parts without support, thin spots, seams in plain skin, print time. All but the last are worked out from the shape without connectors, one after the other, and a check mark is beside the better one. The print time is what the Print tab worked out for these very parts; until then it says "Not known".
- A seam runs in plain skin (`plainSeams.ts`) where both sides have the same color and the skin does not fold there. It is for comparing only and changes nothing.
- **Use Split 1** takes it whole: one step of Undo, back to all the steps from before. The split that was in view is kept as well, so it is still there once the design is closed.
- **Take only Hair and Body**: offered for a piece that had the very same shape in both before it was cut further, so the seams round it agree. Not offered when a step reached over several parts (joined again, fitted, enhanced), nor where the two differ from the first cut on.
- A split that would take a locked part away or change it is refused, with Unlock.
- A new height takes the kept splits along (`recipeAt`); their parts are made again when they are wanted. Turned or stretched, or where the whole model was changed before the first cut, a kept split stays as it is, and Compare says how the model has to stand to use it (`splitAway`).
- Kept with the design as `splits`: the steps of each, at most 6. One that cannot be read is left out. A version from before ignores them. After the design is opened again **Make it again** works the steps out anew, from the last step both have in common; the split in view stays as it is, also when that is stopped.

## Moving a seam after the cut (2026-12-29)

**Move a seam** in Split shows the points on the seam of a finished joint. One is dragged on the model, and only that joint is cut again. How it works, and what it does not do: [DRAG_A_SEAM.md](DRAG_A_SEAM.md).

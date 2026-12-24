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
| Draw around a part | Click dots, close with Enter or on the first dot; the line smooths itself; the far side shows faintly through the model | The same, and it follows grooves, takes and gives back single dots, and undoes each step |
| Dots of the far side | Can be hit through the model by mistake, which closed the loop too early | Only with See inside on |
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
- **An uneven line** gets a taper, which can follow it. A peg or a pin needs a flat face, so with those the cut goes flat a little behind the line, as Draw dots always did. The face shown there is a close one, not the exact one.
- **Which connector first.** An eye, a mouth, a belly or a claw: taper. Anything else: a peg where the cut is flat and wide enough, else a taper. Where nothing fits, such as a small claw: none, only the face is shown, and it says that the part is too small for a connector.
- **The view comes closer** when a cut is checked, and looks at it from the side the piece comes off to. After it all of the model is seen again. A dot on the far side shows a hand, and a click on it turns the model to it. It is never dragged from there.
- **Six sides** (owner, 2026-12-24) are at the bottom right of the whole 3D Splitter, not only in a tool, as pictures of the model itself in two rows of three. Until a picture is there, a small cube of our own has that side filled. A click or the keys 1 to 6 look from there at all of the model. While a cut is checked, the cut stays in the middle, as near as it was. The 3D Splitter has no view cube, and gets none: the cube of the 3D Editor and six pictures would be the same thing twice. Where the view is narrow, the pictures go above the bar with Together and Apart, and the bar folds in two.
- **The side panel** has the steps Prepare, Cut, Join and Print. The four tools lie on the model, so they are there in every step and need no scrolling. Only while an older way of cutting has the pointer (a line across the model, dots, a colour to choose) they make way, because a line may start where they are. A tool takes the place of the whole panel and comes back to the step Cut.
- **By name.** A list of what was found (arms, legs, eyes) chooses without pointing. It is the way by keyboard, and the view turns to what was chosen.
- **The old sections stay for now.** "Split off an object" and "Cut straight" still have what the tools do not: the brush, colours, a slanted cut by numbers, dividing a large part. They go when the tools have those too.
- **Magnets** are not offered while a cut is checked. They are chosen after it, with the joint, as before.
- **What only the cut finds out.** The check looks at the face and the connector. That a part is joined to something else as well, beside the line, is found when it is cut: nothing is cut then, it says why, and offers to cut flat there instead.
- **Not yet.** Dots cannot be set by keyboard. One click takes one claw, not all of a foot at once.

## Done means

- The two real figures: every limb, eye and claw that the owner takes off by hand comes off with **Click a part** in at most three clicks, and the same ones with **Draw around it**. Pictures with the parts fully apart, from the front and from behind.
- What a click would take lights up within 0.1 s of the pointer resting there; the preview follows a slider within 0.3 s; both measured on the larger figure.
- Someone who has never seen it can say from a picture of each step what to press next. At most about seven choices in view.
- By keyboard, in both themes, at 1024 × 768.
- Open until a print: how wide the gap of the plug must be for each filament.

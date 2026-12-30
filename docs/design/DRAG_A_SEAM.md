# Drag a seam

A figure is cut, and one seam runs a little beside the color line. Until now that meant: Go over the parts, find the part, change its line, Use this line, Cut again. This does it in one movement: the seam shows its points, one is dragged, and on letting go only that joint is cut again.

## What the person does

1. In Split, once there are parts: **Move a seam**, then the name of the part. The one that is chosen on the model is marked. The two parts are shown together, with the seam and its points on them.
2. Drag a point. It keeps to the surface and jumps to the groove or the color line beside it, and the line beside the point goes along that edge for as long as the edge goes on beside it. It never goes further than the point and back again, but where the next point lies further still. The line always goes through the point. Hold Alt, or turn off **Snap to edges**, to put the point just where the pointer is. The new line is there at once; nothing is cut while dragging.
3. Let go. After a short moment (1.2 s, `splitterDefaults.seamDrag`), in which another point can be taken hold of, the joint is cut again. **Cut now** does not wait. Both parts come back. One Undo brings back both as they were.

Escape or Cancel leaves everything as it is. **Take point N away** is for the point that is chosen. The numbered list of all points, for the keyboard, waits behind **Points**.

## How it works

Nothing new cuts. The pieces are those of "Go over the parts" (`reopenPlan`, `recutPlan`, `rejoin.ts`), joined into one step:

| Step | What is used |
|---|---|
| Show the two parts together | `reopenPlan`: the model as it was before the cut, with the plan. The cut parts wait aside |
| Points on the seam | `editPlanLine`: `planDots` for a line, `planEdgeDots` for an area of color |
| Drag, snap, line | `dragDot`, `edgeDot`, `redrawSeam`. While a point moves, the two stretches beside it are drawn at once through the points and laid on the skin (`ontoSkin`); the exact line follows when it rests. Where finding the way along an edge takes less than 80 ms it is shown live, otherwise when the point rests (`followed`, `followedLine`). Each of the two stretches takes all of its edge, or only a share of it: the largest with which the line goes no more than 0.1 mm further than the dragged point, and does not come back within 0.8 mm of itself (`seamDrag.beyondMm`, `tongueMm`): a thinner tongue on either part could not be printed |
| A straight cut | It stays one: `bentPlane.ts`, see below |
| Let go | `keepPlanLine`, then `recutPlan`: the two parts are joined where they met, and cut along the new line |

**Only the stretch that was dragged changes.** The line through the points strays up to 0.6 mm from the seam that was cut, so taking all of it would move the seam all the way round. `seamMove.ts` tells the stretches beside a moved point from the others. Of an area of color, a triangle changes sides only where it lies nearer to a moved stretch than to one that stayed; of a line, the stretches that stayed are taken from the old line, point for point.

**What stays.** Every other part, to the last corner, with its connectors, paint and name: `recutPlan` compares and otherwise puts everything back. A locked part cannot be moved, nor a seam beside it that would change it. When the new line cannot be cut, the parts are as before and the page says why. Where a joint of a planned split cannot be cut without all the others, nothing is cut either: the new line waits under Go over the parts, and the page says so. Parts beside it that had to be cut again with it are named.

**A straight cut stays straight.** Its face is where it was, with its flat back and its peg. Only near the moved stretch it rises or falls to the new line, and is level again after 2.5 times the height, 4 mm at least (`splitterDefaults.seamDrag.bend`). The step of the file keeps its plane and its places and gets the line besides (`bend`); a file from before has none and opens as it did. Its edge is not made smooth afterwards, as that of a cut along a color line is: each part would be changed by itself, and the two would no longer lie against each other. Only the places the straight cut went through are cut: what the raised face meets besides stays joined. A trial on a real figure showed why: drawn anew as a loop, a straight cut across a thick body was refused after a move of 2 mm.

**Any other line goes through the points as they were put.** One that bends away from one plane by more than 0.2 mm is not cut straight. Behind it goes the flat floor for a peg, as for any line. Round a thick body such a floor does not always fit; then the cut is one smooth face through the line (`loopPlug`), which has no flat floor. When fewer connectors fit after the move than before, the page says so.

**How the two parts were laid by hand** goes with them: the side that lies down, what a part is laid for, and how a dome is held (`carryOver`, also for Go over the parts). A side stays when the part still stands on at least half of what it stood on (`restsOn.ts`, `splitterDefaults.seamDrag.rest`). One that would now stand on a bump is laid like the others, and the page says so. “Printed already” does not go with them: the new parts are not printed yet.

**Only looked at.** When the model goes to another tab while the points are shown, the parts come back and nothing waits. A point that was moved and not cut yet is let go, and the page says so.

**Said early when it cannot be.** What the two parts are joined to does not depend on the new line. So the joining begins in a worker of its own as soon as the points are shown (`seamHeld`, `rejoinAhead`), while points are dragged. Where the parts beside the seam cannot stay as they are, the points go away and the page says so and what to do instead. Where they can, the joined body is there when the seam is cut, so the cut is that much quicker. It is the same body either way.

## Cuts that have no plan

A cut made by hand, and any cut of a file that was closed and opened again, has no plan in memory. For those the plan is read from the steps of the file (`seamPlan.ts`): the cut that parted the two, and the later cuts beside it, which stay. The same cut is made again with the new line: an object with its area changed, a line with its points moved, a straight cut with its face going to the moved line.

Said plainly, and nothing done, where that is not possible: a part was smoothed or repaired after the cut (it would be lost), or a later cut goes across this seam.

## Not in this

Seams of rings (a rim round a shell). Two seams at once. A seam that should go round something in front of it is drawn anew with Draw around it.

## What else is known of the parts (2026-12-29)

- A plan that was stopped: only the joint of the seam is cut again, and what was stopped waits for Continue. The kept plan always holds the model from before its first cut, also after Continue (`PlanCut.before`).
- Locks belong to the cut parts. While a plan is gone over, its part is locked with them; that lock is not kept in the plan (`ownLocks`).
- A new height scales the plane, the places and the line of a moved straight cut in the kept plan (`itemAt`) as among the steps (`stepAt`).
- What is kept beside the model by the names of parts goes from the old name to the new one, and back with Undo (`partHeirs.ts`). So far these are the settings of a part in Print.
- A cut by hand has two parts. Any other piece of `strayPiece.leastMm3` or more is named "Loose piece" and told, as after a plan.
- A piece of the same cut under 0.1 mm³, without a name or a lock, is a crumb (`seamDrag.crumbMm3`): it is joined again with the two parts before the new cut (`handPlan`). One with a name or a lock stays; the bent flat cut is then not possible, and the cut goes along the line with the usual play. Any larger piece is a part and stays. When a crumb does not come off again, the message says so.

# Drag a seam

A figure is cut, and one seam runs a little beside the color line. Until now that meant: Go over the parts, find the part, change its line, Use this line, Cut again. This does it in one movement: the seam shows its points, one is dragged, and on letting go only that joint is cut again.

## What the person does

1. In Split, once there are parts: **Move a seam**, then the name of the part. The one that is chosen on the model is marked. The two parts are shown together, with the seam and its points on them.
2. Drag a point. It keeps to the surface and jumps to the groove or the color line beside it. The new line is there at once; nothing is cut while dragging.
3. Let go. After a short moment (1.2 s, `splitterDefaults.seamDrag`), in which another point can be taken hold of, the joint is cut again. **Cut now** does not wait. Both parts come back. One Undo brings back both as they were.

Escape or Cancel leaves everything as it is.

## How it works

Nothing new cuts. The pieces are those of "Go over the parts" (`reopenPlan`, `recutPlan`, `rejoin.ts`), joined into one step:

| Step | What is used |
|---|---|
| Show the two parts together | `reopenPlan`: the model as it was before the cut, with the plan. The cut parts wait aside |
| Points on the seam | `editPlanLine`: `planDots` for a line, `planEdgeDots` for an area of color |
| Drag, snap, line | `dragDot`, `edgeDot`, `redrawSeam`. While a point moves, the two stretches beside it are drawn at once through the points and laid on the skin (`ontoSkin`); the exact line follows when it rests |
| Let go | `keepPlanLine`, then `recutPlan`: the two parts are joined where they met, and cut along the new line |

**Only the stretch that was dragged changes.** The line through the points strays up to 0.6 mm from the seam that was cut, so taking all of it would move the seam all the way round. `seamMove.ts` tells the stretches beside a moved point from the others. Of an area of color, a triangle changes sides only where it lies nearer to a moved stretch than to one that stayed; of a line, the stretches that stayed are taken from the old line, point for point.

**What stays.** Every other part, to the last corner, with its connectors, paint and name: `recutPlan` compares and otherwise puts everything back. A locked part cannot be moved, nor a seam beside it that would change it. When the new line cannot be cut, the parts are as before and the page says why. Where a joint of a planned split cannot be cut without all the others, nothing is cut either: the new line waits under Go over the parts, and the page says so. Parts beside it that had to be cut again with it are named.

**Through the points as they were put.** A line that bends away from one plane by more than 0.2 mm is not cut straight. Behind it goes the flat floor for a peg, as for any line. Round a thick body such a floor does not always fit; then the cut is one smooth face through the line (`loopPlug`), which has no flat floor. When fewer connectors fit after the move than before, the page says so.

## Cuts that have no plan

A cut made by hand, and any cut of a file that was closed and opened again, has no plan in memory. For those the plan is read from the steps of the file (`seamPlan.ts`): the cut that parted the two, and the later cuts beside it, which stay. The same cut is made again with the new line: an object with its area changed, a line with its points moved, a straight cut as a line once it is no longer flat.

Said plainly, and nothing done, where that is not possible: a part was smoothed or repaired after the cut (it would be lost), or a later cut goes across this seam.

## Not in this

Seams of rings (a rim round a shell). Two seams at once. A seam that should go round something in front of it is drawn anew with Draw around it.

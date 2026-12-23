## Changelog

### 2026-12-23 Curves, ready-made shapes and faces on drawn cookies (W-63, slice 6)

- With Change, pull the dot in the middle of a line and it becomes a curve through that place; pull it straight and it is a line again. Elsewhere the line is moved as before.
- Choose a corner and type how **Round** it is, or pull its small handle. 0 makes it sharp again. A round corner stays smooth when lines are moved, sized or scaled; a size that leaves no room for it is refused and says the most there is room for.
- **Ready-made**, a sixth tool: heart, star, flower, cloud, egg, oval, fluted circle, hexagon, plaque and gingerbread person as lines and curves that can be changed, within 0.1 mm of the library shapes at 65 mm.
- What is drawn inside the edge of a cookie is now pressed by the stamp instead of being left out: closed shapes whole, lines as wide as the rim. The page shows it as "Pressed by the stamp", and the list says what becomes of each shape. Too near the edge, too thin or too close together is said in plain words on the page with the size. The existing values for line width, gaps and distance to the edge are used.
- Moving a corner beside a curve, or typing a size of a curve, no longer pulls the rest of the drawing out of shape where the rules let it stay.
- Fixed: a circle, curve or line that was begun and left no longer leaves a lone point or an empty undo step.
- Fixed: a click on the undrawn rest of a curve's circle no longer chooses the curve, and Show all no longer makes room for the middles of flat curves, which are hidden until their curve is chosen.
- Fixed: the plan of a drawn cookie under All tools showed the cutter wall mirrored against the cookie. The parts themselves were right.
- No change to the saved file or to a manufacturing value.

## Test results

### 2026-12-23 W-63 slice 6 (branch `claude/draw-curves`)

Windows, Chrome. Self-review only.

- Unit, `curves.test.ts`: a bent line goes through its three points and back to the same line; rules it cannot keep are named; round corners between lines and curves stay smooth (below 1e-6 rad) when moved, sized, scaled and bent; typed sizes and rules of a box hold with all its corners round; no point is left behind.
- Unit, `readyMade.test.ts`: each shape is closed, solved and within 0.1 mm of its original in both directions at 65 mm.
- Unit, `drawnOutline.test.ts`: a heart of lines and curves gives the set of the ready heart (within 0.2 mm in each direction, cookie area within 0.5 %); eyes and a smile are pressed at their place and the set builds without errors, with the cutter of the empty cookie; shapes in shapes, the distance to the edge, thin and crowded parts. With nothing inside the result is the same as before.
- Browser, `draw-curves.spec.ts`: bending, rounding, undo of each step, a heart with two eyes and a smile from the drawing to the finished set, 1024 x 640 in both themes with the accessibility check.

NOT TESTED: a print, pressing dough, a screen reader, a tablet, real beginners.

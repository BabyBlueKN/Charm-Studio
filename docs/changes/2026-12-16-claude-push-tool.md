## Changelog

### Push tool: bend the picture by dragging it (W-09)

- A fourth tool beside Select, Cut and Eraser (P): drag an edge or a line and whatever lies under the round pointer bends with it, most in the middle and not at all at the rim. Small, Medium and Large reach 2, 5 and 12 mm around the pointer. The picture follows while the button is down; releasing it is one undo step, Esc gives it up.
- With pieces chosen, only those bend; with none chosen, everything under the pointer does, so parts that touch stay together. A click still chooses a piece. A drag that misses the chosen pieces changes nothing and says so. Hidden and locked pieces stay as they are. The cookie's edge and the cutter stay as they are while the picture is inside the edge; pushed past it, the cookie grows with the picture, as it does when a piece is moved there.
- The drag is applied in steps that cannot fold the picture over itself (`contours/push.ts`), and a push that would split a piece or close a hole is refused. A push can squeeze a line below the 0.5 mm minimum; the panel then offers to make it thicker, as after any other change.

## Test results

### Push tool (2026-12-16, Windows, Chrome)

- `push.test.ts`, `designOps.test.ts`: no folding at any length, far corners unchanged, touching pieces keep one shared edge, a drawn line keeps its width, and 50 pushes on the goat cut in two keep every piece and hole.
- 3D builds after random pushes, all closed STLs: 24 bars cut in four (raised and pressed, one and two depths) and the goat, whole and cut with two depths, after 5, 10, 15 and 20 pushes.
- `picture-tools.spec.ts`: the live picture equals the result, the stamp rebuilds and the cookie keeps its size, only the chosen piece bends, Esc and undo. On the goat a move of the pointer takes about 31 ms (development server).
- An independent review found no fault in shapes or in closed 3D models. Fixed after it: a push beside the chosen piece bent others, a drag back to the start made an undo step, closed drawn lines could lose their hole, drawn lines collected points.
- Left: a drawn line is moved by its middle, so one that only touches a shape can come 0.2 to 0.5 mm loose or, with another height, overlap it (the stamp then says so); bending one of two touching pieces of different heights into the other does the same; a thick drawn line must be grabbed near its middle; shapes gain points with every push (the goat: 1,884, after 100 pushes 6,210, and its 3D build takes 3.4 instead of 1.3 s); after more than 100 pushes in one small spot a piece can refuse further ones; a single drag of 30 mm or more can leave a small crossing in a line, which did not open the 3D model. While a push is too far, the view still shows it until release.
- Not done: no pushed stamp was sliced or printed.

## Changelog

### 2026-12-23 Draw your own cookie shape (W-63, slice 2)

- **Draw a shape** is a fifth start on the Cookie Cutter page, on the small start card and in the Create menu. The drawn line is the edge of the cookie; the size is chosen on the next page, the one of the ready shapes, with the same cutter, stamp, rim, clearances and handle hole.
- In the drawing window of the 3D Editor a new drawing can also **Make a cookie cutter**.
- The page says what will not come out as drawn: too narrow for a cookie (not made), widened for the handle, a very thin part made wider, a sharp point shortened, thin dough, and shapes inside the drawing, which are left out. Separate or crossing shapes are refused in the drawing window, where they can be put right.
- **Change the drawing** goes back to it; closing the page keeps it until the cookie is made. The finished cookie does not remember its drawing, and the page says so before it is made. No change to the saved file.

## Test results

### 2026-12-23 W-63 slice 2 (branch `claude/sketch-design`)

Windows, Chrome. Self-review only.

- Kernel, `drawnOutline.test.ts`: the outline of the ready circle and heart, taken as a drawing at another place and size, gives the same sizes, settings and part dimensions as the ready ones; an uneven house at 80 mm is built as stamp and cutter without errors, not mirrored; each message has its shape; six ready shapes get no message.
- Unit, `drawing.test.ts`: outer edge, shapes inside, loose lines, fine curves, and the reasons for refusing.
- Browser, `sketch.spec.ts`: from the start page to a set of 65 mm with the way back to the drawing; two separate shapes; too narrow; from the 3D Editor into the open design.

NOT TESTED: a print, a screen reader, a tablet, real beginners. A browser reload loses the drawing before the cookie is made (slice 4).

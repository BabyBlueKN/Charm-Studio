## Changelog

### 2026-12-29 Letters that stay open have firm lines

- When thicker letters close a small slit, the hole inside stays open only where full lines fit round it with the least gap between them. The bridge over the slit gets the least width as well; it grows into the hole. Smaller new holes are filled as before.

## Test results

### 2026-12-29 Firm lines round new holes

- The phone's five test names ("phone name strokes") pass again, "Bao" and "Nguyễn" too. Before, the first had 1 and the second 5 places under the least width.
- O, 0, B, D, 8, o and e keep their openings at 6 to 20 mm capitals in the usual script font.
- `thicken.test.ts` now also asks for the least width of the bridge over a slit.
- The flat view test finds the part nearest to the middle of the view, because the finished cookie is in view as well.
- The outlines of whole pictures (`same-outlines.test.ts`) are again the ones of December 24, to 0.001 mm; the changed copy for the made-up spots is taken back.
- A face inside a loop with a small opening stays: fine lines in it no longer count as the bridge, and a hole with parts of the drawing in it is never filled. Before, such a face of 31 mm² became one disc of 358 mm².

## Changelog

### Rulers along the edges of the picture (W-12)

- The 2D view has a ruler along its left and its bottom edge. Zero is the middle of the cookie, where the grid's axes cross, and the numbers count outwards to both sides. The chosen pieces are marked on both rulers, and the pointer shows as a line. "Show rulers" is in the Line up menu (Snapping in the full interface) and is remembered; a view too small for rulers leaves them out.
- With inches chosen, the rulers and the grid behind the picture use fractions of an inch. Snapping to the grid keeps its own step in millimetres.
- Show all and the bars over the picture keep clear of the rulers.

## Test results

### Rulers (2026-12-16, Windows, Chrome)

- `rulerScale.test.ts`: distance between lines and between numbers, and round numbers, at every zoom in millimetres and inches.
- 70 Chrome tests around the picture view pass (2 speed tests skipped). `picture-tools.spec.ts`: numbers at the right places in the view, the band as wide as the chosen piece, inches, and switching the rulers off.
- Two tests depended on timing and failed on GitHub's slower machine: the contrast check of the picture tools now waits until the colours have changed theme (it failed on main as well, after PR 111), and the two-window test waits for its message from the change on.

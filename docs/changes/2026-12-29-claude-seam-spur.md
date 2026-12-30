## Changelog

### 2026-12-29 - Dragging a seam: no spur beside the point, and an early answer

- The line beside a dragged point goes no further than the point and back again, also with Alt held or Snap to edges off, and leaves no tongue thinner than 0.8 mm on either part.
- When a seam cannot be moved because of the parts beside it, the page says so while its points are shown, and what to do instead. Before, it said so only after the cut had been tried.
- What a seam is joined to is worked out while its points are dragged, so the cut itself has less to do.
- Connectors are worked out sooner. They come out the same as before.

## Test results

### 2026-12-29 - Dragging a seam: no spur beside the point, and an early answer

- `seamMove.test.ts`: a slanted edge beside the point, and an edge that runs out and back. With the rule left out the old fault is there. A smooth line that dips 0.8 mm past the point is held level with it.
- `seamAfter.test.ts`: the body is joined once, while the points are shown, and the parts come out the same as without. A seam that cannot be moved is told at once and nothing is changed; one whose neighbor can be cut again with it is not refused.
- `snugPeg.test.ts`: the quicker way to look inside a cut face gives the same answer as the plain one, for four shapes and thousands of places.
- Not tested in print.

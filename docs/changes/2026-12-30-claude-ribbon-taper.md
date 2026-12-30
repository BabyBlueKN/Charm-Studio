## Changelog

### 2026-12-30 Wider parts taper, then are flat

- 3D Splitter: a shallow flat back is only made under parts up to 15 mm wide, such as flowers. Wider ones taper from the seam and are then flat, as before. On a band 18 mm wide between hair and a bun, cut faces had shown beside the band all the way round.

## Test results

### 2026-12-30 Wider parts taper, then are flat

- `flatBack.test.ts` (20): bands of 16, 18 and 20 mm between hair and a bun get no such back on either side. The three failed with the code before, where the bun got one. A glove of 20 mm gets none, and something of 12 mm over the same gap is still filled under. The limit is `heldBy.smallMm`; it replaces `flatBack.openShare`, as only wider parts were measured by that.
- One such joint of a real figure, cut alone: the strip of cut face that shows between band and bun was 1.08 mm high on average and 3.16 mm at most, now 0.02 and 0.14 mm.
- NOT TESTED: the whole figure with this change, no print, no slicing.

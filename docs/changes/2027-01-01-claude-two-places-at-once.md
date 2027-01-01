## Changelog

### 2027-01-01: Two places cut in one go, faster

- Two places cut in one go along their edges are faster where no way out is straight for both: up to half the time. For every further way out the search cut the ways it had already seen once more; now it remembers what came of each, and goes on with a cut that it had begun. The parts are the same to the last byte.

## Test results

### 2027-01-01 · Two places cut in one go (branch `claude/two-places-at-once`)

- On a busy PC, without a browser: the made-up figure of `cut-tools.spec.ts` (55,652 triangles), both arms, no connector: 526 s of processor time before; 251, 250 and 237 s in three runs after. Every part, seam and check is the same to the last byte.
- A real figure of 444,378 triangles, two places: 546 s of processor time before, 406 s after, the same to the last byte.
- A real figure of 714,838 triangles, two places: 187 s before, 192 s after, the same to the last byte. Its first way was good, so there was nothing to save.
- Unit: `packages/mesh/test/cutFaster.test.ts` (2 new): the cuts of one search equal those made without the memory, with fewer cuts made, and nothing is taken over for another choice.
- Browser: the test of the two arms in `cut-tools.spec.ts` writes down how long the cut took. Its limit is the same, 180 s. On GitHub: 118 s.

## Changelog

### The next try of a cut is made ahead (2026-12-29)

- While a part is tried straight off, a second worker already makes what comes next if that is refused: the cut along its edge, or the other line for a part that may wait for others. The cut stays the same: what was made ahead is taken only where it would have been made next.
- It is stopped as soon as it is not needed, and is used only where the browser says that the computer has 8 GB and six cores or more, not on a phone, and not for a model of more than a million triangles.

## Test results

### The next try made ahead (2026-12-29)

- `apps/web/src/split/ahead.test.ts`: with and without the second worker the same parts, pictures, seams and words; it is ended as soon as the part comes straight off; where it breaks or never answers, the cut is made as before.

## Changelog

### 2026-12-27: Cutting again is all or nothing

- "Cut again" makes its parts under names of their own and takes them over all at once. Undo afterwards shows, stores and exports the old parts, also when everything had to be cut anew.
- Nothing is stored while it runs. A fault, a stop, or a new part that does not come off leaves the split as it was, says why, and keeps the corrections for the next try. Only a cut that cannot be kept apart from the others makes it cut more; a fault in the program no longer does.
- A plan belongs to the parts it was cut into: another model whose parts have the same names no longer gets it.
- Putting parts back together no longer throws thin skin away: only what is as thin as the rounding of the numbers is a film. The result is weighed against what the cuts took, in volume and in skin, and refused when anything is missing or there twice.
- A locked part keeps its edge, connector, gaps and place in every tool, and is not cut again because of another part. It can still be renamed.
- Undo during a stroke takes back that stroke only; a lock or name set meanwhile stays. Moving the edge by its dots can be undone like every other correction.
- When the last part was joined with the body, the walk says so and offers Undo. One message at the end instead of one for each cut.
- The room of the cuts that stay is kept, so that the same part can be put right again without working it out anew.

## Test results

### 2026-12-27: Cutting again is all or nothing (branch claude/joints-from-part)

- `recutSafe.test.ts` (new): random corrections, locks, undo, redo and cutting again on a small coloured figure; after each step the parts shown, stored and saved as files are the same, triangle by triangle, and the stored split made again from the start gives the same parts. Also a failed part, a program fault, a locked part in the way, and Undo during a stroke.
- `rejoin.test.ts`: thin skin stays, no flaps without thickness, the same mesh with and without the kept rooms.
- On the cuts of a private figure of 400,000 triangles, two corrections put back together in 27 and 57 s with a sound mesh; volume off by at most 0.0011 mm³ and skin by 2.2 mm², which is under what is refused.

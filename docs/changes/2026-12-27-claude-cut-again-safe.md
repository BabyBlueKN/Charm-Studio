## Changelog

### 2026-12-27: Cutting again is all or nothing

- "Cut again" makes its parts under names of their own and takes them over all at once. Undo afterwards shows, stores and exports the old parts, also when everything had to be cut anew.
- Nothing is stored while it runs. A fault, a stop, or a new part that does not come off leaves the split as it was, says why, and keeps the corrections for the next try. Only a cut that cannot be kept apart from the others makes it cut more; a fault in the program no longer does.
- A plan belongs to the parts it was cut into: another model whose parts have the same names no longer gets it.
- Putting parts back together loses nothing real any more, however small or thin: only what the joining itself made between two faces of cuts that coincide is taken away. Nothing on the outside moves by more than 0.002 mm (one number, `planFix.rejoin.edgeMm`), but where a cut that stays took it; else it is refused, and all is cut anew. A real hollow inside a part stays.
- A locked part keeps its edge, connector, gaps and place in every tool, and is not cut again, also not together with the part it lies on. Before the new parts are taken over, each locked part is compared with what it was, with its connectors; when anything differs, nothing changes and it is said. It can still be renamed.
- Closed before the file of a model was written, the model is stored with the parts it had, not with some that were half cut.
- What is held back while parts are gone over belongs to one model and goes with it: another model opened meanwhile is stored with its own cuts, sizes and names. Height, Turn it up, the tools, planning and the ordinary cut wait until the parts are cut again or Cancel is chosen, and that is said; the assistant may only change the plan then. Whatever else takes the plan away brings the cut parts back, with the corrections waiting.
- A part that was loose already after an earlier cut is named and locked like any other. A lock that cannot be compared counts as broken, and nothing changes. Undo does not go past a lock set after the correction; it says which part to unlock.
- A split whose parts were cut again by a trial build, without all sizes of the joining, is refused and opens without its cuts as a new copy: no released version ever wrote one, and today's joining could make it otherwise unseen.
- A part from which another was cut keeps its own name when the parts are gone over again, and names given to corrections that wait are kept. What was chosen by hand for a joint, a room inside or how a part lies goes on with the part that was cut again.
- Undo during a stroke takes back that stroke only; a lock or name set meanwhile stays. Moving the edge by its dots can be undone like every other correction.
- When the last part was joined with the body, the walk says so and offers Undo. One message at the end instead of one for each cut.
- The room of the cuts that stay is kept, so that the same part can be put right again without working it out anew.

## Test results

### 2026-12-27: Cutting again is all or nothing (branch claude/joints-from-part)

- `recutSafe.test.ts` (new): random corrections, locks, undo, redo and cutting again on a small coloured figure; after each step the parts shown, stored and saved as files are the same, triangle by triangle, and the stored split made again from the start gives the same parts. Also a failed part, a program fault, a locked part in the way, and Undo during a stroke.
- `walkSafe.test.ts` (new): two models whose parts have the same keys, opened, corrected, locked, made another size, stopped, undone, closed, opened again and swapped in random order; after each step what is shown is what is stored, for both, and belongs to the model in view.
- `rejoin.test.ts`: a loose cube of 0.09 mm and sheets of 0.004 and 0.01 mm stay on figures of 60 and 1500 mm, a sheet a tenth of a thousandth over a part that stays keeps its two faces within 0.002 mm, a face or strip gone by 0.0018 mm passes and by 0.0025 mm is refused, a hollow inside a part stays, no flaps without thickness, the same mesh with and without the kept rooms.
- Putting back measured on a private figure of 400,000 triangles (150 mm), two corrections of one and of two parts beside cuts that stay: both sound, no place of the old outside lost; the first is 0.0002 mm³ off a volume of 225,807 mm³. 50 to 58 and 83 to 84 seconds on a busy computer (27 and 57 before; the time goes into asking for every place).
- What the real figure showed: the rim of a cut went out by half a thousandth and took a strip of some thousandths off the thin edge of a part that stays; it now goes out by the rounding only. Shells that hold no material, where the skin of a figure goes through itself, are dropped before the outside is checked.
- The doll of the browser test, one sleeve put right: the other parts keep their names and their volumes, nothing else is cut.
- The plans of six private figures, without corrections, are byte for byte what they were before this work.

## Changelog

### 2026-12-27: Cutting again is all or nothing

- "Cut again" makes its parts under names of their own and takes them over all at once. Undo afterwards shows, stores and exports the old parts, also when everything had to be cut anew.
- Nothing is stored while it runs. A fault, a stop, or a new part that does not come off leaves the split as it was, says why, and keeps the corrections for the next try. Only a cut that cannot be kept apart from the others makes it cut more; a fault in the program no longer does.
- A plan belongs to the parts it was cut into: another model whose parts have the same names no longer gets it.
- Putting parts back together loses nothing real any more, however small or thin: only what the joining itself made between two faces of cuts that coincide is taken away. Every place of the old outside that is gone must have been taken by a cut that stays; else it is refused, and all is cut anew.
- A locked part keeps its edge, connector, gaps and place in every tool, and is not cut again, also not together with the part it lies on. Before the new parts are taken over, each locked part is compared with what it was, with its connectors; when anything differs, nothing changes and it is said. It can still be renamed.
- Closed before the file of a model was written, the model is stored with the parts it had, not with some that were half cut. A split cut again by a build from before this one opens with all its cuts.
- A part from which another was cut keeps its own name when the parts are gone over again, and names given to corrections that wait are kept. What was chosen by hand for a joint, a room inside or how a part lies goes on with the part that was cut again.
- Undo during a stroke takes back that stroke only; a lock or name set meanwhile stays. Moving the edge by its dots can be undone like every other correction.
- When the last part was joined with the body, the walk says so and offers Undo. One message at the end instead of one for each cut.
- The room of the cuts that stay is kept, so that the same part can be put right again without working it out anew.

## Test results

### 2026-12-27: Cutting again is all or nothing (branch claude/joints-from-part)

- `recutSafe.test.ts` (new): random corrections, locks, undo, redo and cutting again on a small coloured figure; after each step the parts shown, stored and saved as files are the same, triangle by triangle, and the stored split made again from the start gives the same parts. Also a failed part, a program fault, a locked part in the way, and Undo during a stroke.
- `rejoin.test.ts`: a loose cube of 0.09 mm and sheets of 0.004 and 0.01 mm stay on figures of 60 and 1500 mm, a sheet a tenth of a thousandth over a part that stays is not shaved, no flaps without thickness, the same mesh with and without the kept rooms.
- Putting back measured on a private figure of 400,000 triangles (150 mm), two corrections of one and of two parts beside cuts that stay: both sound, no place of the old outside lost, no corner moved over four roundings; the first is 0.0002 mm³ off a volume of 225,807 mm³. 50 to 58 and 83 to 84 seconds on a busy computer (27 and 57 before; the time goes into asking for every place).
- What the real figure showed: the rim of a cut went out by half a thousandth and took a strip of some thousandths off the thin edge of a part that stays; it now goes out by the rounding only. Shells that hold no material, where the skin of a figure goes through itself, are dropped before the outside is checked.
- The doll of the browser test, one sleeve put right: the other parts keep their names and their volumes, nothing else is cut.

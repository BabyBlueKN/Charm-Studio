## Changelog

### Cutting a part off takes less time (2026-12-29)

- How far a point is from the outside, asked for every flat cut face, is looked for only as far as it matters, with the same numbers.
- Pegs are looked for only on a way that is really cut, and a place too thin for one is left at once.
- The grid a cutter is made from is made once for the part and the rest, not twice.
- The edges of a large body, its search tree and the look for places where it touches itself take a half, two thirds and a fifteenth of the time.
- A refused cut is remembered: asked for again on an unchanged model it is refused at once, with the same words. Split it for me asks up to eight times for a part that waits for another one.
- The ways out are worked out once for a part, also when it is asked for once more with a large loose piece as a part of its own.
- What would catch on the way out is looked for only near the cutter, and what comes loose is taken apart once in a try.
- A try ends early when a loose piece of the rest would go with the part in any case, and too much of it does not belong there.

## Test results

### Faster cuts (2026-12-29)

- `packages/mesh/test/cutFaster.test.ts`: the distances against a plain version on six grids, to the last digit; a choice without a way is planned once, and anew as soon as a corner, a triangle or a size differs; a block with a thin leaf of the rest on it is refused before anything is cut, and at once the second time.
- The edges of 400 made-up meshes with every kind of fault, against a plain version.
- The synthetic figure `tall` (edge 1.3 mm), left sleeve, right sleeve and hair one after the other, each asked for as the app does: 120 s before, 54 s after (processor time). All parts have the same corners, triangles and order of triangles.
- The same through `cutOut` of the app, with all that belongs to it: 154.5 s before, 96.4 s after, all six parts the same corner for corner.
- The settling of the sheet against a plain version on three grids, to the last digit.

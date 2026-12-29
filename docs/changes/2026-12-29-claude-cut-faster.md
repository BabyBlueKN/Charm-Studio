## Changelog

### Cutting a part off takes less time (2026-12-29)

- How far a point is from the outside, asked for every flat cut face, is worked out about 12 times as fast, with the same numbers.
- Pegs are looked for only on a way that is really cut, and a place too thin for one is left at once.
- The grid a cutter is made from is made once for the part and the rest, not twice.
- The edges of a large body, its search tree and the look for places where it touches itself take a half, two thirds and a fifteenth of the time.
- A choice that has no way off is remembered: asked for again on an unchanged model it says so at once, and what the first look found out is used for the second.

## Test results

### Faster cuts (2026-12-29)

- `packages/mesh/test/cutFaster.test.ts`: the distances against a plain version on six grids, to the last digit; a choice without a way is planned once, and anew as soon as a corner, a triangle or a size differs.
- The edges of 400 made-up meshes with every kind of fault, against a plain version.
- A synthetic figure of 39,700 triangles, a sleeve cut off: 30.8 s before, 16.0 s after (processor time), both parts the same corner for corner.

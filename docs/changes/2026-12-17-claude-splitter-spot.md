## Changelog

### 3D Splitter: smooth a spot

- “Smooth a spot” takes bumps, dents and wrong details away from any place of a model, also one that was never cut: click the spots, set their size, and the surface around is carried on over them.
- The spot takes the colour from around it, or keeps what is painted there.
- Repairs and smoothing on large models are faster: only the piece around the place is worked on.

## Test results

### Smooth a spot (2026-12-17, Windows, Chrome)

- `repair.test.ts`: a bump taken off a ball and off a flat face, with the colour from around it or its own; nothing further away moves, cut faces stay.
- `model-split.spec.ts`: two new tests (light 1440 px, dark 1024 px): chosen with the mouse and the keys, taken away again, a ball gone to within 6 mm of the height without it, undone, kept after a reload. All 24 tests of the file pass.
- Three repairs give exactly the same triangles as the released version, so saved designs do not change.
- A private figure of 713,788 triangles: about 4.5 s for a spot (13 s before the speed-up). Of 25 random spots 21 were made smooth and 4 refused; a refusal there can take up to 20 s.
- Full unit run: two cookie cutter tests ran out of time under load and pass alone (35 of 35).
- Not done: nothing was sliced or printed. Details next to a spot that lie inside its size are smoothed too.

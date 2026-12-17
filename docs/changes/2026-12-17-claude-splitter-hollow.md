## Changelog

### 3D Splitter: hollow parts, with a solid bottom

- “Make it hollow inside” for any part: a wall of the thickness you choose stays all around, and the part can stay solid from the bottom up to a height you choose. The outside does not change at all.
- The roof of the room leans 45 degrees and rests on the walls. Where a piece of it would begin in the air, a thin rib stays below it. So it needs no supports inside when the part stands as it does in the view.
- Walls also stay around holes for pegs and around hollows that are there already. A part that is too thin says so.
- Parts cut from a hollow part are hollow too, and each can be changed. It can be switched off at any time and is kept with the model.
- Not print-tested yet.

## Test results

### Hollow parts (2026-12-17, Windows, Chrome)

- New unit tests (`hollow.test.ts`, 4): wall and skin, nothing that begins in the air, solid bottom, hollows and peg holes, no room. `recipe.test.ts`: one more.
- `model-split.spec.ts`: 2 new tests (light 1440 px, dark 1024 px): saved, solid bottom, too thick a wall, parts cut later, open again, off. No WCAG A/AA violations.
- Six private figures, wall 2 mm: 61 to 68 % of the volume is hollow, in 14 to 23 s each. Thinnest wall 2.0 mm or more. Layer by layer (0.2 mm): less than 0.1 mm² of roof further than 0.8 mm from what is below it. Ribs thinner than 0.8 mm in at most 2 layers, slits between ribs narrower than 0.8 mm in a few (up to 7 mm²).
- Not done: nothing was sliced or printed.

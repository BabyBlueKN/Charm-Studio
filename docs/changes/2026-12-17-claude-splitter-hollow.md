## Changelog

### 3D Splitter: hollow parts, with a solid bottom

- “Make it hollow inside” for any part: a wall of the thickness you choose stays all around, and the part can stay solid from the bottom up to a height you choose. The outside does not change at all.
- The roof of the room leans 45 degrees and rests on the walls. Under a wide flat lid it is made of ridges, 20 mm apart. Where a piece of it would begin in the air, a thin rib stays below it. So it needs no supports inside when the part stands as it does in the view.
- Walls also stay around holes for pegs and around hollows that are there already. A part that is too thin says so.
- Parts cut from a hollow part are hollow too, and each can be changed. It can be switched off at any time and is kept with the model.
- Not print-tested yet.

## Test results

### Hollow parts (2026-12-17, Windows, Chrome)

- Unit tests (`hollow.test.ts`, 6): wall and skin, nothing that begins in the air, solid bottom, flat-topped and lying parts, hollows and peg holes also when thinner than the grid, no room. `recipe.test.ts`: one more. Whole suite: 1,243 passed, 5 skipped.
- `model-split.spec.ts`: 18 of 18 passed, 2 of them new (light 1440 px, dark 1024 px): saved, solid bottom, no room left, parts cut later, open again, off. No WCAG A/AA violations.
- Six private figures, wall 2 mm: 59 to 66 % of the volume is hollow, in 11 to 17 s each. Thinnest wall 2.07 mm. Layer by layer (0.2 mm): less than 0.1 mm² of roof further than 0.8 mm from what is below it.
- 145 random shapes (9 of them without room): walls as asked, skin unchanged, sound meshes. In 2 of them the crest of the roof is flat for a moment; the one measured is a strip 2.4 mm wide that rests on both sides, so a short bridge.
- An independent review found seven faults before this: a wall that could miss a very thin hollow in a huge part, a wall around a thin hole that hung in the air, flat-topped parts left nearly solid, an old choice that came back after undo, a wall slightly too thin, slowness on long thin triangles, and one failed part that stopped the others. All are corrected.
- Not done: nothing was sliced or printed.

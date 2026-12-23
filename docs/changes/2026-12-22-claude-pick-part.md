## Changelog

### Click a part, the engine (CX-56a)

- 3D Splitter, engine only (CX-56a; nothing on screen yet): "Click a part". `pickModel` works out once per model what a person can mean, from areas of colour, limbs and what stands out behind a short edge or crease; `pickPart` turns points to add and to leave out into areas with their edge lines, ready for the dots and the curved cut, with a kind and a name when known, or a plain reason when there is nothing to give. A leg that runs smoothly into the body in the same colour is taken to its joint.
- Every closed edge of an area can be had (`edgeLoops`), not only the longest. The limb edge and the tidying of a chosen area share one faster solver for the cheapest border (`SmallestCut`).

## Test results

### Click a part, the engine (CX-56a), 2026-12-23

- `packages/mesh/test/pickPart.test.ts`: 18 tests on made-up figures: limbs in the body's own colour and in another, a flush patch, an eye of two colours, an ear, two touching limbs, points left out without slivers, holes or islands, a limb that was not found told from the body with a second point, points that contradict each other, odd meshes, the same answer twice, an edge that takes dots and cuts.
- The new solver gave the same result as the two it replaces on 3,000 random graphs, 28 areas and 12 limbs.
- Two private figures (184,000 and 394,000 triangles), one click in the middle of each limb, eye, claw, belly, mouth, tail and shell: 29 of 29 took the right thing. In one, the mouth leaves out one of its lower teeth.
- Time on a busy PC: preparation 4 to 5 s and 8 to 12 s; one click on a thing found 0.1 to 6 ms. On the larger figure points that join or leave out took 50 to 250 ms in the middle, 40 to 160 ms when only lighting up (`light`): above the goal of 100 ms where large areas are joined.
- Known limits: a hand, foot, toe or finger split off its own limb with a point to leave out gets a ragged or uneven border. NOT TESTED: in the app, in print.

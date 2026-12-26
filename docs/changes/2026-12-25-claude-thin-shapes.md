## Changelog

### 2026-12-25 - Colour tools stay on thin shapes

- Touch up colours works on thin shapes, such as the ribbons of a lacing 1 mm wide (owner, 2026-12-25: "all the 3 tools and none worked properly on the crosses"). Patch: a wrong bit that runs into the large area beside it takes the colour of the shape it is on, up to its foot. Stripe: where the usual grooves find next to nothing, it looks for finer ones. Brush: "Stay inside the lines", on from the start, keeps a stroke on the ribbon, strand or fold it goes along, however wide the brush is; on a surface without edges near it paints as before. Saved designs come out as they were (`packages/mesh/src/within.ts`).

## Test results

### 2026-12-25 - Colour tools stay on thin shapes

- Typecheck, lint and build clean; all unit tests pass in four parts (952, 1016, 931 and 933); touch.spec in Chrome: 11 passed.
- Private trial on the lacing of one princess: Patch, Brush and Stripe each repair a bitten ribbon 1 mm wide. On six princesses, 42 actions each, no damage to the mesh; most take about a second, the slowest 11 s.
- Not judged by eye on all six, and some Patch clicks still say that the area is too large.

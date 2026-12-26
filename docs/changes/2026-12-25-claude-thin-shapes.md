## Changelog

- Touch up colours works on thin shapes, such as the ribbons of a lacing 1 mm wide (owner, 2026-12-25: "all the 3 tools and none worked properly on the crosses"). Patch: a wrong bit that runs into the large area beside it takes the colour of the shape it is on, up to its foot. Stripe: where the usual grooves find next to nothing, it looks for finer ones. Brush: "Stay inside the lines", on from the start, keeps a stroke on the ribbon, strand or fold it goes along, however wide the brush is; on a surface without edges near it paints as before. Saved designs come out as they were (`packages/mesh/src/within.ts`).


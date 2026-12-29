## Changelog

### Print: how each part prints

- New group "How each part prints", for all parts or for one: click a part on the plate, or choose it from the list. What it takes is shown before and after, in hours and grams.
- Layers: "Even" as before, or "By itself", thin on gentle curves and thicker on steep walls, with a slider from finer to faster. The plate shows in colors how thick the layers will be, also while the slider is dragged. This takes the place of the switch "Layers follow the shape"; a design where that was on comes out as before.
- Parts of one color print as one object with one set of layers. Where one of them wants its own, the finer layers count for all, and the page says for which parts.

## Test results

### How each part prints, 2026-12-28

- `packages/bambu3mf/test/shapeLayers.test.ts`, `packages/bambu3mf/test/ownSettings.test.ts`, `apps/web/src/print/bands.test.ts`. Browser: `apps/web/e2e/print-how.spec.ts`, `apps/web/e2e/print-contact.spec.ts`.
- Sliced with Bambu Studio by `tools/bambu/how-parts-check.ts`, a shape 63 mm high on the A1: 46 min with even layers, 55 min by themselves, 72 min at the finest and 39 min at the fastest end; the thickness read from the G-code is as chosen.
- Not tested in print.

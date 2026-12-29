## Changelog

### Print: how each part prints

- New group "How each part prints", for all parts or for one: click a part on the plate, or choose it from the list. What it takes is shown before and after, in hours and grams.
- Layers: "Even" as before, or "By itself", thin on gentle curves and thicker on steep walls, with a slider from finer to faster. The plate shows in colors how thick the layers will be, also while the slider is dragged. This takes the place of the switch "Layers follow the shape"; a design where that was on comes out as before.
- Parts of one color print as one object with one set of layers. Where one of them wants its own, the finer layers count for all, and the page says for which parts. Above the end of a lower part only the others count. Parts that end within 0.001 mm of each other count as ending together, so the list of heights never goes down again (4,000 made-up groups in the tests).
- The colors follow the sliders on large models too: the graphics card puts them on the parts.
- Filling: "Light", "Normal" or "Strong", each denser in pegs, thin necks and under flat tops, or "Even" as before. Under "More: a place of your own" one part can be denser or lighter between two heights. "Show on the parts: Filling" shows where.
- Print order: where one color or part is printed after another, a list with numbers, also over the parts. Drag to change it. A red line says at once when the printer would hit a part that is done, no file is made of such an order, and one press brings back the lowest first and the tallest last.

## Test results

### How each part prints, 2026-12-28

- `packages/bambu3mf/test/shapeLayers.test.ts`, `packages/bambu3mf/test/ownSettings.test.ts`, `packages/bambu3mf/test/densePlaces.test.ts`, `packages/bambu3mf/test/turns.test.ts`, `packages/render/test/placeColours.test.ts`, `apps/web/src/print/bands.test.ts`. Browser: `apps/web/e2e/print-how.spec.ts`, `apps/web/e2e/print-contact.spec.ts`.
- Sliced with Bambu Studio by `tools/bambu/how-parts-check.ts`, a shape 63 mm high on the A1: 46 min with even layers, 55 min by themselves, 72 min at the finest and 39 min at the fastest end; the thickness read from the G-code is as chosen.
- A colored ball of 703,920 triangles in Chrome: working out new layers and colors takes 1 to 6 ms for each step of the slider; the longest pause between two pictures while dragging was 130 ms, the others up to 82 ms.
- One color, 10 mm beside 30 mm, sliced in both orders: above the lower part the taller one has its own layers again, 0.28 mm at the fastest end and 0.20 mm when even.
- Filling, same shape: 12.5 g even, 11.8 g light, 13.9 g normal and 17.9 g strong; the lines in the G-code are denser where the page shows it. Order: three pillars were printed in the G-code in each of three orders as chosen.
- Not tested in print: how the layers look, how much stronger a denser filling makes a part, and an order of one's own.

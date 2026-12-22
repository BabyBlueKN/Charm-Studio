## Changelog

### 2026-12-21 See inside: a see-through view of the plan (CX-44)

- **Owner request after KitCut:** see where the cuts and connectors go inside the model before it is cut.
- **3D Splitter:** a "See inside" button (scan icon) in the bar under the 3D view, next to Together–Apart and Colour by part. It is off by default and also shown when the model is still one part. It is not offered on the plates.
  - It fades the model to 25 % opacity, over 160 ms, or at once with `prefers-reduced-motion`.
  - **Planned cut faces** are drawn on top in orange at 45 % opacity, with depth testing off:
    - the places of a straight cut being set up;
    - the flat cuts of a Split it for me plan, as the face their plane makes through the part, worked out in the view. Only the one place the plan cuts is drawn: the loop, with its holes, around the plane's point, else the loop nearest it. This is how `pieceAt` in the mesh package cuts.
    - its cuts along an edge, as the line they follow.
  - **Pegs** are drawn on top in cyan at 55 % opacity, with their edges.
  - **Pockets: not as specified.** The spec asks for plugs, pegs and pockets in cyan. Pockets are not drawn: a pocket is only a hole in a part's triangles, and the page has no shape for it. The peg drawn where it sits is the only marker of its pocket. With the parts apart, the pockets show only faintly through the faded model.
  - **Not shown:** plugs and bars made by filling and connecting (cleanSplit) are merged into the parts' triangles, and the page has no separate shape for them. Showing them needs data from the worker, which is CX-43's area. The button's tooltip says that they are not shown yet.
- **Code:**
  - `packages/render/src/seeInside.ts` holds the `SeeInside` overlay, the fade, the light and dark edge colours and the render order. Overlays are drawn after the model and every other helper, at render order 8 to 11.
  - `sectionOf()` cuts closed meshes with a plane into a face with holes, optionally only at the place near a point.
  - Faces worked out are kept as plain arrays while See inside is off. Only what the graphics card holds is freed, and a face is forgotten once the plan no longer has its cut.
  - `PartsView` gains `setSeeInside`, `setPlanned`, `seeing()` and `PartItem.connector`.
  - Overlays are hidden from picking and from pictures, and everything they add is freed when See inside is turned off, when a part goes and when the view goes.
  - The dev hook `window.__charmStudio.splitter.seeing()` reports the model's opacity and the cuts and connectors drawn.

## Test results

### 2026-12-21 See inside (CX-44)

- New `packages/render/test/seeInside.test.ts` (6 tests). They check that:
  - overlay materials have depthTest and depthWrite off and render order 8 or more;
  - planned cuts are orange at 0.45 and pegs cyan at 0.55;
  - the peg and cut-face edge lines exist, and their colours change with the theme;
  - a cut face lies on its plane, 400 mm² for a 20 mm box, and a ring gives 300 mm², its hole left out;
  - the model fades to 0.25 and back, and the overlays follow the parts as they move;
  - everything made is freed when turned off, when a part goes and on dispose, and the parts' own shapes never are;
  - with two separate boxes and the plan's point in one, there is one face of 400 mm², not two; with the point off both, the nearest one is drawn;
  - cut faces are kept across off and on, with the same arrays, and forgotten when no longer planned;
  - after dispose it is off and empty, and later calls build nothing.
- New Chrome e2e in `model-split.spec.ts`, light at 1440 px and dark at 1024 px:
  - a ring with a planned straight cut: See inside on, the model at 0.25, 2 cut faces;
  - cut with pegs: at least 2 connectors, and another planned cut drawn, depth testing off;
  - axe (WCAG 2 A/AA) passes with See inside on;
  - off again: the model at 1, nothing drawn, and the geometries held by the view are fewer.
- `sectionOf` on a UV sphere of 1,001,112 triangles, Node through vitest, 5 runs each, two rounds:
  - before (CX-44 first version): median 226 ms and 260 ms, best 164 ms and 166 ms;
  - after (no allocations per triangle): median 42 ms and 61 ms, best 30 ms and 35 ms.
- The e2e also checks that the bar under the view, with all three controls, fits inside the view at 1024 px.
- Not covered by a browser test: the flat cuts of a Split it for me plan drawn as faces. Their face comes from `sectionOf`, which only the unit tests check.
- No physical prints or slicing: this only changes the view.

### 2026-12-22 Lead: See inside in the production build check

- CI's production build check failed both See inside tests: they read `__charmStudio.splitter.seeing()`, which is there on the dev server only. The app was not at fault. On the production build the test now checks the button, the cuts, the pegs and the layout, and leaves out what is drawn (opacity, counts, memory held), which is read on the dev server.
- PASS, Chrome: 2 of 2 on the dev server, 2 of 2 on the production build. Typecheck and eslint clean.

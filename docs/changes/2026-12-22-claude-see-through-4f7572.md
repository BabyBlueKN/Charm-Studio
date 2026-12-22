## Changelog

### 2026-12-22 See inside: a see-through view of the plan (CX-44)

- **Owner request after KitCut:** see where the cuts and connectors go inside the model before it is cut.
- **3D Splitter:** a "See inside" button in the bar under the 3D view, next to Together–Apart and Colour by part. It is off by default and also shown when the model is still one part. It is not offered on the plates.
  - It fades the model to 25 % opacity, over 160 ms, or at once with `prefers-reduced-motion`.
  - **Planned cut faces** are drawn on top in orange at 45 % opacity, with depth testing off:
    - the places of a straight cut being set up;
    - the flat cuts of a Split it for me plan, as the face their plane makes through the part, worked out in the view;
    - its cuts along an edge, as the line they follow.
  - **Pegs** are drawn on top in cyan at 55 % opacity, with their edges.
  - **Pockets** have no shape of their own in the page. The peg drawn where it sits is their only marker.
  - **Not shown:** plugs and bars made by filling and connecting (cleanSplit) are merged into the parts' triangles, and the page has no separate shape for them. Showing them needs data from the worker, which is CX-43's area. The button's tooltip says that they are not shown yet.
- **Code:**
  - `packages/render/src/seeInside.ts` holds the `SeeInside` overlay, the fade, the light and dark edge colours and the render order. Overlays are drawn after the model and every other helper, at render order 8 to 11.
  - `sectionOf()` cuts closed meshes with a plane into a face with holes.
  - `PartsView` gains `setSeeInside`, `setPlanned`, `seeing()` and `PartItem.connector`.
  - Overlays are hidden from picking and from pictures, and everything they add is freed when See inside is turned off, when a part goes and when the view goes.
  - The dev hook `window.__charmStudio.splitter.seeing()` reports the model's opacity and the cuts and connectors drawn.

## Test results

### 2026-12-22 See inside (CX-44)

- New `packages/render/test/seeInside.test.ts` (4 tests). They check that:
  - overlay materials have depthTest and depthWrite off and render order 8 or more;
  - planned cuts are orange at 0.45 and pegs cyan at 0.55;
  - the peg and cut-face edge lines exist, and their colours change with the theme;
  - a cut face lies on its plane, 400 mm² for a 20 mm box, and a ring gives 300 mm², its hole left out;
  - the model fades to 0.25 and back, and the overlays follow the parts as they move;
  - everything made is freed when turned off, when a part goes and on dispose, and the parts' own shapes never are.
- New Chrome e2e in `model-split.spec.ts`, light at 1440 px and dark at 1024 px:
  - a ring with a planned straight cut: See inside on, the model at 0.25, 2 cut faces;
  - cut with pegs: at least 2 connectors, and another planned cut drawn, depth testing off;
  - axe (WCAG 2 A/AA) passes with See inside on;
  - off again: the model at 1, nothing drawn, and the geometries held by the view are fewer.
- Not covered by a browser test: the flat cuts of a Split it for me plan drawn as faces. Their face comes from `sectionOf`, which only the unit tests check.
- No physical prints or slicing: this only changes the view.

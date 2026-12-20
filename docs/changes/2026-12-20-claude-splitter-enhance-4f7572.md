## Changelog

### 2026-12-20 - Enhance, and one part in two pieces (CX-36)

- **Enhance** (owner S2): a new panel in the 3D Splitter. One button makes the selected part (or the whole model) finer and smooth: every triangle becomes four (Loop's rule) up to three times, until most edges are flatter than 8°. Edges sharper than 40° stay sharp, the faces of cuts and their edges stay as they are (so parts still fit each other), and the surface is laid through the points of the model, so a ball keeps its size and small details their height. Each new triangle keeps the triangle it came from, and with it its colour. The panel shows the triangle count; a part that would pass 1,500,000 triangles is refused with a plain message (cut it into smaller parts first). It is one step: undo, redo and reopening work. Settings in `splitterDefaults.enhance`.
- **Divide in two** (owner S10): in Cut straight, choose "Divide in two" and draw a line across the selected part with the mouse. The part is cut there, straight in the way it is looked at; the smaller piece gets the chosen connector across the new face (Automatic, Plug, Rectangles, Peg or None), loose, to be glued, and stands on it while it prints. Faces of earlier cuts stay faces of a cut. It is one step: undo, redo and reopening work.
- Both are saved in the model's steps (`EnhanceStep` with the settings it was made with; `DivideStep` with the line, the way in and the connector) and refused when damaged.

## Test results

### 2026-12-20 - CX-36, Windows, Chrome

- PASS - `npx vitest run packages/mesh apps/web/src/split`: 26 files, 242 tests. New: `enhance.test.ts` (closed, volume kept, creases and cut faces kept, colours kept, refusal over the budget), `divide.test.ts` (a patch on a ball in two with rectangles; cut only; plain refusal), `recipe.test.ts` (both steps read back, damaged ones refused).
- PASS - Chrome `model-split -g "CX-36"`: Enhance on a faceted ball (360 → 5,760 triangles) and undo; Divide in two on a box along a drawn line and undo.
- Measured (Node, this machine): Enhance of a ball 360 → 5,760 triangles in 0.02 s; 6,240 → 24,960 in 0.03 s; 89,400 → 357,600 in 0.22 s; 703,920 refused at once (one step would make 2.8 million).
- NOT RUN - filament, time and support of divided parts against the part printed whole (Bambu Studio slice); NOT TESTED - connector fit across a divided face (no print yet).

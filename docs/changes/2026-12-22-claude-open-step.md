## Changelog

### 2026-12-22 W-26b: open STEP files as exact shapes

- **3D Editor, Open:** STEP files (.step, .stp) open by the Open button or by dropping them. Each solid becomes a part of its own, with its name from the file where it has one, at its place in the file. They are exact shapes, not triangles: they can be moved, turned, mirrored, joined with and cut by other shapes, rounded, bevelled, hollowed, and saved as STEP and STL again. Before opening, the app says how many parts there are, how big they are and which units the file uses; sizes are always shown in millimetres.
- **Size:** Width, Depth and Height of an opened part change together. The kernel build here can only make exact shapes bigger or smaller in all directions alike, so the Resize handles stay off for them.
- **Opening is one undo step,** in a tab of its own. The project keeps the shapes themselves, so the STEP file is not needed again.
- **A file that cannot be opened is explained:** empty, damaged or cut short, not a STEP file, only surfaces, only pointers to other files, over 100 MB, over 1,000 parts. Loose surfaces beside solid parts are counted and left out; parts with faults are named as such.
- **Schema 26:** a new kind of part, `imported`. Older projects open unchanged.
- **Code:**
  - `packages/kernel/src/occt/step.ts` reads the solids; `packages/io/src/step.ts` reads names and units from the text, because this OpenCascade build has no `STEPCAFControl_Reader`. A name goes to its solid through the entity the solid was made from, not by order.
  - `packages/kernel/src/stepReader.ts`: reading runs in a second geometry worker that ends afterwards. Cancel stops it at once, and a file that breaks it does not touch the open design.
  - `packages/kernel/src/occt/bounds.ts`: exact bounds of every part, ours too, ask OpenCascade only for faces that can reach past the corners. The results agree with the old way to 5e-7 mm; a part of 1,174 faces takes 0.2 s instead of 28 s.
  - Parts from a file with more than 300 faces are drawn with fewer triangles on small round edges (`displayTessellation.detailed`). Saved files are not affected.
  - The time limit for the kernel grows with the size of the opened shapes.
- **Limits:**
  - Colours in a STEP file are not read.
  - The 3D Splitter does not open STEP files.
  - Rounding or bevelling a part with very many edges is slow: 34 s for all the bottom edges of the part with 1,174 faces. The app stays usable meanwhile.

## Test results

### 2026-12-22 W-26b: STEP files

- New `packages/kernel/test/step.test.ts` (13 tests): names, places, sizes and volumes; an assembly with one bolt used twice; millimetres, centimetres and inches; each message for a file that cannot be opened, and that the reader works after them; bigger, turned, mirrored, cut, joined, rounded, bevelled; out as STEP and back with the volume within 1e-6 mm³; from a saved project without the file, the same volume to the last digit; bounds against OpenCascade's own.
- New `packages/io/test/step.test.ts` (4) and `packages/document/src/imported.test.ts` (6): the text of the file; one undo step, sizes, damaged projects, a schema 25 project unchanged.
- 14 deliberate faults put into the code one at a time: each made at least one of these tests fail. With .step taken out of the list of files, both Chrome tests fail.
- New `apps/web/e2e/open-step.spec.ts` (2, Chrome): two parts saved as STEP, opened, undone and redone, one made bigger and rounded, saved, opened again after a reload, saved as STL (volume within 0.05%) and as STEP, and that opened again (volume within 1 part in 10⁹).
- Times in Chrome on the dev server, with other work running on the PC:

| File | Read | Then on screen | Longest pause of the page |
|---|---|---|---|
| 162 faces, 0.6 MB | 3.2 s | 3.9 s | 0.35 s |
| 1,174 faces, 4.7 MB | 4.9 s | 5.1 s | 0.32 s |

- In Node, 12 parts with 14,088 faces together (61 MB): read in 60 s, built and drawn in 67 s, 451 MB of kernel memory. Not tried in the browser.
- Only files written by OpenCascade (our own export and an assembly) and edited copies of them were used; files from other CAD programs were not tried.

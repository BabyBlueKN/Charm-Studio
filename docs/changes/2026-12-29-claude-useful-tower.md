## Changelog

### 2026-12-29 Something to keep in place of the prime tower

- A whole figure in several colors on a printer that changes tools (Bambu Lab H3C, P3C) can have a pencil cup, a castle or a plant pot beside it in place of the usual tower: "Use the tower for something" on the Print page, with pictures and what each takes more. The usual tower stays the first choice, and the page says "Not tried in print yet".
- Each filament of a layer has a ring of its own in its wall, wide enough for what a tool needs after a change (46 mm³, of which the slicer's lines make 40 or more; the usual tower gives 34 to 44). A layer with fewer filaments has a thinner wall, and one without a change just the outermost ring, so there is no gap. The wall leans 45 degrees at most and needs no support. The colors come out as rings and stripes.
- Where the figure is too low, or there is no room beside it, the usual tower stays and the page says so. Not offered together with contact layers of another filament.
- Saved designs and models open as before; the choice is one of the browser. Files with the usual tower stay the same.

## Test results

### 2026-12-29 Something to keep in place of the prime tower

- Tests of the shapes passed: enough of each filament on every layer with a change, closed meshes, no overhang over 45 degrees, the opening stays free, the block or the tower stays where a shape has no place. A browser test chooses each and reads the saved file. TypeScript, and ESLint on the changed files, passed.
- Sliced with Bambu Studio 02.09.02.65 on its command line for the H3C, a made-up figure of 100 mm in eight filaments (`tools/bambu/useful-tower.ts`), and every change read from the G-code. With each of the three shapes all 354 changes go into the piece before they touch the figure, never the other way round. Least before the figure: cup 40.1 mm³, castle 36.8 (one change, else over 40), plant pot 43.1; usual tower 34.2.

| | tower or piece | whole print | time | our estimate |
|---|---|---|---|---|
| usual tower | 20.9 g | 52.3 g | 1 h 52 | 53.0 g, 1 h 53 |
| pencil cup | 46.2 g | 77.9 g | 2 h 38 | 84.9 g, 2 h 47 |
| castle | 53.0 g | 84.8 g | 2 h 51 | 90.4 g, 3 h 03 |
| plant pot | 47.7 g | 79.3 g | 2 h 35 | 81.7 g, 2 h 46 |
| neither | none | 31.0 g | 1 h 26 | 32.4 g, 1 h 38 |

- Found by slicing: Bambu Studio leaves its tower out of a plate "by object" only from the second object on. The file now switches it off where a figure stands alone with its piece. And the first layer of one filament again takes a change too, so it has its full ring.
- 36 of the 354 changes are for the piece alone: the program counts a filament on a few layers where the slicer does not print it in the figure.
- NOT TESTED: no print.

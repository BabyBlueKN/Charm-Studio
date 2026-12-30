## Changelog

### 2026-12-29 Something to keep in place of the prime tower

- A whole figure in several colors on a printer that changes tools (Bambu Lab H3C, P3C) can have a pencil cup, a castle or a plant pot beside it in place of the usual tower: "Use the tower for something" on the Print page, with pictures and what each takes more. The usual tower stays the first choice, and the page says "Not tried in print yet".
- Each filament of a layer has a ring of its own in its wall, wide enough for what a tool needs after a change (42 mm³). A layer with fewer filaments has a thinner wall, and one without a change just the outermost ring, so there is no gap. The wall leans 45 degrees at most and needs no support. The colors come out as rings and stripes.
- Where the figure is too low, or there is no room beside it, the usual tower stays and the page says so. Not offered together with contact layers of another filament.
- Saved designs and models open as before; the choice is one of the browser. Files with the usual tower stay the same.

## Test results

### 2026-12-29 Something to keep in place of the prime tower

- Tests of the shapes passed: enough of each filament on every layer with a change, closed meshes, no overhang over 45 degrees, the opening stays free, the block or the tower stays where a shape has no place. A browser test chooses each and reads the saved file. TypeScript, and ESLint on the changed files, passed.
- SLICING PENDING: `tools/bambu/useful-tower.ts` reads the first plastic after every change from the sliced files of a made-up figure in eight filaments.
- NOT TESTED: no print.

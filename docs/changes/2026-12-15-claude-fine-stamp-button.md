## Changelog

### Save a stamp for an X2D with two nozzle sizes

- Save for printing, More options: "Stamp for a Bambu Lab X2D with two nozzle sizes" saves the visible stamps with the R23.5 recipe (0.2 mm on MAIN for the picture, 0.4 mm on AUX for the rest) as `<cookie>-X2D-TwoNozzles-NotSliced.3mf`. The same button is on the all-tools export page. When a stamp does not fit the recipe, the page says why in plain words.
- The file is a starting point for the separate two-nozzle slicer, and the page and the message after saving say so. The main button still saves shapes only, and no gate is marked as passed.
- Waits for the owner: the decision of 2026-12-12 keeps unverified exports geometry-only, and this file has print settings in it.

## Test results

### Two-nozzle stamp from the app, 2026-12-15

- `goat.png` at 65 mm, saved with the new button in Chrome, then sliced with `Charm_X2D_Slicer_V2_3.py` (SHA-256 104089a5…29f7; boundary Z4, fine top 0.5): exit 0, "validated candidate", 1 h 24 min, 15.14 g.
- Flow, measured from the G-code: MAIN 0.2 at most 2.02 mm³/s against the limit of 2 (rounding of the coordinates), average 1.0 to 1.5 in walls; AUX 0.4 at most 20.65 against 21. `cow-face.svg` from the earlier run: 2.02 and 20.66.
- `simple-finish.spec.ts`: 7 passed, one of them new (file name, printer, stamp only, reason when a stamp does not fit, contrast and layout at 1024 × 768). `packages/bambu3mf`: 23 unit tests passed. Export and flow browser tests: 9 passed. All unit tests: 836 passed, 5 skipped. Typecheck and eslint clean.
- NOT RUN: opening the sliced file in the Bambu Studio window, a check with the printer connected, any print.

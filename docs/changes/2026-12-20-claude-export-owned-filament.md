## Changelog

### 2026-12-20 The picked filament's colour in every saved file

- **Owner, 2026-12-20:** "When I design a cookie cutter and pick a filament, if it is already in my inventory, the export 3MF file should also have that color, the default is no color selected."
- **With print settings** (Fast, Fine detail, Ultra fine detail): the saved Bambu project already used the filament picked from My filaments, with its colour and Bambu settings. This is now covered by a browser test.
- **Shapes only:** each part now carries its filament's colour as a standard 3MF colour (`basematerials` with `displaycolor`), so it opens coloured. As on screen and in the full export, a part without a filament of its own uses the first one. `Targets.json` names the colours.
- With no filament picked, Shapes only writes no colour at all.

## Test results

### 2026-12-20 Filament colour in saved files

- `@charm-studio/bambu3mf` unit tests: 32 passed, including 3 new ones (no colour when none is picked; each part's colour and the first-filament fallback, written before the objects; colours named in `Targets.json`).
- Chrome `my-filaments` and `export`: 11 passed, plus the new test "Save for printing carries the picked filament, with print settings and as shapes only". It imports the goat, picks Bambu PLA Matte Plum from a made-up order, and reads the saved files: Shapes only has `#950051FF` on both parts, and Fine detail has `filament_colour` `#950051` with Bambu PLA Matte settings.
- Typecheck and ESLint pass.
- Not checked: how Bambu Studio shows the colour when it opens a Shapes only file.

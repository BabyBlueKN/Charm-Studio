## Changelog

### Faulty edges and filament colors

Show in red draws one mesh and counts every connected place, even when only some edges are shown. Owned filaments match both spellings of the unnamed color. The warning threshold stays at 15% in the shared defaults. Joined shapes keep each triangle's color.

## Test results

### Faulty edges and filament colors

Three tests failed before the fixes. Two holes drew separately, an old color name lost its match, and a second shape lost its paint. A separate check already recorded a lid with slicer support off.

All 96 focused tests passed. With 20,001 separate triangles, the worker returned one mesh with 20,000 rods and counted 20,001 places. Lint passed with 25 warnings. The full typecheck found five errors in an unrelated ignored test. Tracked sources passed. No browser, slicing, or physical print checks ran.

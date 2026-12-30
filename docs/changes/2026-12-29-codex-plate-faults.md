## Changelog

### 2026-12-29 Print placement, brim widths and filling estimates

- A turned part keeps its chosen position when its inside brim contributes to a shared outside brim. Placement reserves the shared width and translation subtracts only the margin in the part's own footprint.
- Print reports the part height and printer limit before placement. The final plate check also checks the highest point after translation. Opened files keep the existing warning behavior.
- Parts grouped by color keep the widest applicable brim width, including when the brim runs both outside and inside.
- Height ranges change estimated time and filament only where the part has room for sparse filling. Saved settings and the file format are unchanged.

## Test results

### 2026-12-29 Print regression checks

Each test file ran separately with one Vitest worker. The default config loader could not write its temporary file, so the passing runs used the native loader.

- `smallBrim.test.ts` passed 17 tests. Before the fix, the centers of two turned parts were 10 mm apart instead of the requested 14 mm.
- `printTrue.test.ts` passed 14 tests. Placement already rejected excessive height, but the message omitted both heights and the final check missed a translated part 1 mm over the limit. The exact limit passes. Outside-only inheritance already worked. The combined inside and outside brim exported 6 mm instead of the selected 10 mm before the fix.
- `densePlaces.test.ts` passed 16 tests. Before the fix, increasing filling in a solid bottom region added about 0.99 g and 37 seconds. Solid top and bottom regions now leave both estimates unchanged. A mixed range matches its sparse portion.
- ESLint passed on all eight changed TypeScript files. Self-review only. No full suite, typecheck, browser, native round trip, slicing or physical print checks.

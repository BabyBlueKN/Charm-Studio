## Changelog

### 2026-12-28 W-70f — Test joints on their side

Choose the lying piece in the existing fit test. A square peg and a half-round pin rest on flat faces. Their side holes have the same six gaps as the standing piece, from 0.05 to 0.30 mm per side. Numbers on top of a separate strip give hole diameters from 1.9 to 2.2 mm for 1.75 mm filament.

The fit list keeps sideways results separately by printer, nozzle and filament. Version 1 results remain standing results. For square pegs, Your test uses the sideways gap for a hole closer to horizontal than vertical, then the standing gap if available, then the usual setting. Plans estimate the direction before cutting. Existing joints use the receiving part's print orientation when the gap is chosen. Changing orientation later does not rewrite a chosen dimension.

### 2026-12-28 W-70f — Keep both test results across pages and devices

Older pages still read and write the standing list in version 1. The current page moves sideways results from early combined lists to a separate browser key on load. Sync compares each row's edit or removal time separately. The reader rejects sideways taper results.

Sideways round pins use the gap of the pin tested standing up, never that of the half-round one, with a word that they can come out tighter. Manual cuts use the preview direction and plans account for connector tilt. Changing printers or nozzles clears the plan's test selection for future edits and preserves dimensions already chosen. The plan recomputes its active connector set only when the items, default connector or print direction change.

## Test results

### 2026-12-28 W-70f — Second review regressions

Single-worker Vitest passed for fitResults (9) and model (37), one file at a time. The new cases first reproduced the older-page overwrite risk, migration on reload, conflicting sync edits, a sideways taper, the mismatched probe, manual cut direction, planned tilt and a stale printer selection. The sync checks cover both merge orders and a removed row. TypeScript and ESLint passed. The browser storage assertion was updated but Playwright was not rerun. No new slice or print.

### 2026-12-28 W-70f — Geometry and saved results

Single-worker Vitest passed for fitPiece (7), fitResults (5) and model (34). Checks covered closed meshes, bed contact, one A1 plate, walls, marks, bridge span, measured clearances including alternate steps, filament bores, old and new results, and gap choice. The longest nominal bridge is 6.6 mm. Support-free printing is a design goal assessed from geometry only. Nothing was sliced or printed. No fit is proven.

### 2026-12-28 W-70f — In the browser and in the slicer

`fit-test.spec.ts`: the six tests there were passed, and a seventh saves the lying piece, keeps its gaps beside those of the standing one and shows each only in its own list. The saved file was sliced once by Bambu Studio 02.09.02.65 for the A1 with a 0.4 mm nozzle and PLA Tough+: no support in the G-code, 7.6 g, 32 min. Not printed: no fit is proven.

### 2026-12-29 Second reading of the lying fit piece

- 46 unit tests and the three Chrome tests of the test piece and the plan pass, the last with a round pin on its side that takes the tested gap. Before that all seven Chrome tests of the file ran; the one that failed is among the three. Types and lint pass. Not printed.

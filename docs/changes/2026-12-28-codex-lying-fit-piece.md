## Changelog

### 2026-12-28 W-70f — Test joints on their side

Choose the lying piece in the existing fit test. A square peg and a half-round pin rest on flat faces. Their side holes have the same six gaps as the standing piece, from 0.05 to 0.30 mm per side. Numbers on top of a separate strip give hole diameters from 1.9 to 2.2 mm for 1.75 mm filament.

The fit list keeps sideways results separately by printer, nozzle and filament. Version 1 results remain standing results. Choosing Your test uses the sideways gap for a hole closer to horizontal than vertical, then the standing gap if available, then the usual setting. Plans estimate the direction before cutting. Existing joints use the receiving part's print orientation when the gap is chosen. Changing orientation later does not rewrite a chosen dimension.

## Test results

### 2026-12-28 W-70f — Geometry and saved results

Single-worker Vitest passed for fitPiece (7), fitResults (5) and model (34). Checks covered closed meshes, bed contact, one A1 plate, walls, marks, bridge span, measured clearances including alternate steps, filament bores, old and new results, and gap choice. The longest nominal bridge is 6.6 mm. Support-free printing is a design goal assessed from geometry only. Nothing was sliced or printed. No fit is proven.

### 2026-12-28 W-70f — In the browser and in the slicer

`fit-test.spec.ts`: the six tests there were passed, and a seventh saves the lying piece, keeps its gaps beside those of the standing one and shows each only in its own list. The saved file was sliced once by Bambu Studio 02.09.02.65 for the A1 with a 0.4 mm nozzle and PLA Tough+: no support in the G-code, 7.6 g, 32 min. Not printed: no fit is proven.

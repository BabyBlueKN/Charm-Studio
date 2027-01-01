## Changelog

### H3C loading, positioning and tower messages

- Tool 8 of the H3C gets the 2.85 mm TPU and nothing else; a second such roll on a plate is an error. How thick that filament is stands in the printer catalog.
- "Position for me" on one part leaves every other part as it lies. The tilt of a figure and its foot are one step for Undo and Redo and are kept with the design (recipe version 5, only for designs with such a foot).
- One object after another: a plate that would need more filaments than the printer holds becomes two. On a printer with tools, one object with too many colors is named before saving; with an AMS it is saved as before, as a second AMS can be there.
- When neither the cup nor the usual tower fits, Print says that a purge block stands there and what the plate takes, before saving and in the save summary.

## Test results

### H3C-MENDS

- Five faults of a review with made-up shapes, each with a test that failed before: `finalJob.test.ts` (thick roll, second thick roll, ten colors in two plates, head clearance, nine colors in one object, AMS as before), `load.test.ts` (rolls in the wrong tool, an older AMS beside the tools), `goals.test.ts` (other part untouched, tilt and foot), `TowerUse.test.ts` and the save summary.
- Nine files without these faults (H3C, A1, X2D; by layer, in turn, with the cup) are the same byte for byte as on main at 4be2df15f, with the clock held still.
- Nothing was sliced or printed.

## Changelog

### December 31, 2026. Printing several files

Print keeps fine layers on separate plates and hand-picked brim widths and sides on separate objects when they differ. Copies follow the order chosen on their own plate. If a useful tower is too tall, Print keeps the plain tower and explains why.

By file keeps painted parts with their source. Removing the last file that uses a color clears its filament choice. Turning a part and undoing the turn keep its own colors. Undo restores hand placements after a copy count changes elsewhere.

## Test results

### December 31, 2026. Printing several files

Eight regressions reproduced with made-up shapes. Six complete 3MF archives matched the starting revision byte for byte by SHA-256 with a fixed clock. They cover one, two and four colors, both print orders, A1 and X2D. The automatic brim test keeps its 240 mm and 246 mm cases. Separate checks cover hand choices. No slicing or physical printing.

All 1,165 tests in 134 files passed in 471.12 seconds. Lint passed with 25 warnings elsewhere. Typecheck reported five errors in one unrelated ignored mesh test. A separate check of 2,045 files passed with eight ignored scratch tests excluded. No test limits changed. Self-review only.

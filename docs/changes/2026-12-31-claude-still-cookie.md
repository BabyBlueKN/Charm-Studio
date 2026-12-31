## Changelog

### 2026-12-31 - Thin walls and slots in a cutter

- A long notch could leave a wall or a slot about 0.02 mm wide. The app caught it and blocked the file. Now the cutter fills that gap as it builds the bore, edge, wall or lip. It only fills gaps that are as narrow as a hair for a good part of their length, so the ready-made shapes keep every point. Older cutters keep their shape. No size in the standard changed.

## Test results

### 2026-12-31 - Thin walls and slots in a cutter

- Six checks failed before the fix. The notches were 12 mm deep and 6.355, 7.355 or 10.355 mm wide, with 40 and 150 mm bores. All six now keep the bore size, pass the wall and slot checks, and form one valid OCCT solid each.
- A narrower slit still tests the stop on STL and STEP files. The test leaves about 0.008 mm for the blade.
- All 85 tests across five files passed across two runs. One check of 57 gaps took 134.5 seconds and timed out on the first run. It passed alone in a 106.5 second run with the same limit. Lint on the changed files and the full type check passed.
- Chrome could not reach the local test server. No native printer check, slice or print.
- The 92 library shapes at 45 and 100 mm give the same bore, point for point, as before the change (184 compared).

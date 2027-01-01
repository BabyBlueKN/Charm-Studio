## Changelog

### Print and joints

Print cuts the closed holes in an object and names any open helper it skips.
It rejects zero print speeds in imported settings and shows the allowed range.
As in Bambu Studio, 0 stays allowed for overhangs, where it means no slowing down, and for small walls, where it means automatic.

If a magnet pocket had too little wall before hollowing, the joint suggests a smaller magnet.
The joint list gives the fitted size of a reduced connector and says to glue a joint when no connector fits.

## Test results

### Print and joints

The new checks failed first on the mixed holes, wall advice, joint messages and zero speeds.
The block kept all 4,000 cubic millimeters before the fix. The two closed holes now remove 260.
Existing checks already passed for adding files after a sizing failure and naming the piece left without a magnet.
All 161 tests in 12 related suites passed with three workers in 108.37 seconds.
Typecheck and lint on the changed files passed. Repository lint reported 14 errors and 12 warnings.
The separate spelling check flagged four words outside this change.
No browser, slicer or physical print checks.

## Changelog

### Splitting, gears, and saving

- With all three counts at one, Cut into pieces checks the printer. If the part is too large, it says "It does not fit this printer in one piece."
- Sizes beside a cut and the largest piece allow for a full rail on each possible side. The fit warning uses those sizes. Actual rails may be smaller or absent.
- Making a wheel thicker now checks the other wheel's collar even if the first wheel has none.
- Seams in plain skin uses the color of each triangle.
- A number typed as a field appears stays in the field.
- Renaming a design while its tab opens keeps the next edit in the same design.
- A new list of parts replaces an unreadable list. A search that finds no parts leaves the old list stored.

## Test results

### Splitting, gears, and saving

Seven regression tests failed on the old code and passed with the fixes. The first four ran against separate copies of the original code.

- 4. checks the printer when all three counts are set to one
- 5. counts both possible rails after a cut is moved
- 6. stops a thicker wheel without a collar from hitting the other collar
- 7. excludes a seam along a color change from plain skin
- 11. keeps a number typed as soon as the field appears
- 12. keeps one design when its tab opens during a rename
- 13. forgets the unreadable list once a new list is made and closed

9. A temporary test opened a generated STL through the editor import and ran the plate estimate. The import joined 72 corners into 15. Support added 0.0097 g and 3.7 seconds. Bypassing import lost that difference. No change to the estimate.

Self-review only. No browser timing run, slicing, or physical print. The rail check covers the preview, not the final dimensions of a printed part.

The selected suites had 256 passes, three optional memory tests skipped, and one timeout. The groove and cut test took 79 seconds and 73 seconds alone against its unchanged 60-second limit. At most three test workers ran. Lint passed with 25 warnings. The full typecheck found five errors in an unrelated ignored test. TypeScript passed with ignored mesh scratch files excluded.

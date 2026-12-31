## Changelog

### Fixed
- The band cut now reports the largest gap from the line to the seam, including points past the limit. The cut and the rule for keeping it stay the same.

## Test results

### Undo, Redo, text on models, and seam gaps
- A dome on a disk gave two readings for the same seam before the fix. With a 0.001 mm limit and all points allowed, the gap fell from 0.00556 mm to less than 0.000001 mm. Both runs now give 0.00556 mm. All five band tests passed.
- 86 checks passed for model history, saved choices, text, and joins. Another 75 passed for seam checks, lost skin, and smoothing. The other cut limits and speed estimates were checked in code and by math. No print or slice was run.

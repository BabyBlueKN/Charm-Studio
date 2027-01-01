## Changelog

### Changed
- Print, "Parts to print": a brim that a slicer's file leaves to "automatic" is kept as the slicer would make it there. A part that had none gets none, also where it shares an object with others, and a tall part on a small foot keeps its ring.

## Test results

### Automatic brims of a file
- 2027-01-01, claude/automatic-brims: one test in `fileHow.test.ts`.
- A downloaded file of 24 objects, sliced as it was: none of its 19 parts with an automatic brim gets one in the slicer, and none here.
- Not printed.

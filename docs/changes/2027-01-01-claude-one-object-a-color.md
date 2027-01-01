## Changelog

### Changed
- Print by color: where parts of one color have layers, a seam or support settings of their own, they were objects of their own, each with room for the print head round it. They become one object now before a further plate is taken. At each height the thinnest layers among its parts count; seam and support settings are those of the largest part.
- Print by color: a brim takes only the room by which it reaches past its part. A wide brim round a small foot lies mostly below the part itself.

## Test results

### Each color one object
- 2027-01-01, claude/one-object-a-color: three tests in `onePlate.test.ts`.
- A downloaded file of 24 objects in four colors, for an A1: one plate by object with 4 objects, where it took two plates with 10. By the app's own estimate 210 min, before 217 min.
- Not printed.

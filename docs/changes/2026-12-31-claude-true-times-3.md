## Changelog

### Fixed
- The time shown before slicing is closer for shallow bowls and for plates with support the app makes itself. It now counts:
  - that the printer slows down step by step the further a wall leans out, and stays at its slowest from three quarters of a line on
  - the many short lines, and the ways between them, on top of support made of small steps, and only where a step is wide enough to be filled
  - the whole outside wall of parts with a single wall
  - no closed top where the file asks for none

## Test results

### Time before slicing, with support of our own under wide parts
- 2026-12-31, claude/true-times-3, against plates sliced with Bambu Studio. "Before" is claude/true-times-2. Two plates of shallow bowls on support of our own: 27 % and 26 % too short before, 7 % and 5 % now. Two more of the same set: 8 % short before, 2 % now; 15 % short before and now (X2D, 0.2 mm nozzle, a part with no such support).
- Shapes of them sliced alone, without the time to get ready: the support from 30, 26 and 27 % too short to 3 and 6 % too long and 12 % too short, the two bowls from 27 and 32 % to 17 and 18 % too short.
- 179 other plates, in four groups. Time within 10 %: 34 of 55 (before 34), 39 of 49 (before 40), 9 of 19 (before 9), 47 of 56 (before 46); average off 9.5, 7.2, 9.2 and 5.3 % (before 10.3, 7.2, 9.3 and 6.4 %). Grams stay as they were or get a little closer.
- Two made-up shapes are new among the files of `tools/bambu/numbers.test.ts`, a shallow bowl and a ring with a top of small steps: 11 % too short and 19 % too long before, 5 % and less than 1 % now. All 26 are within 10 %.
- Worse: one H3C plate whose support is a stack of closed slabs went from 36 % to 43 % too long, as faces buried inside such a stack are counted as tops. The app does not make such support.
- All of it is measured against the slicer, not against a print.

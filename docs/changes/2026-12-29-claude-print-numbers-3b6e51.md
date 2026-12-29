## Changelog

### 2026-12-29 - Print: fewer changes of color, and nearer numbers (W-70d)

- The Print page says when another way up for the painted parts, or another order, saves changes of color, with the minutes and grams beside it. One button lays the parts so, one step takes it back, and the choice is saved with the design.
- Hours and grams before slicing are nearer to Bambu Studio. On 20 made-up files (both printers, 0.2 and 0.4 nozzle, one to four colors) time was up to 126 % off and is now 9 % at most; weight was up to 36 % off and is now 4 % at most.
- Print page: links under the settings stand on lines of their own; two of them touched and read as one.
- Places painted for support count with the same nearer numbers.
- What was wrong: a fixed time was counted for every part on every layer; support under level faces weighed three times too much; the slower second nozzle of the X2D was not counted (with 0.2 mm it also lets only a quarter through); an A1 flushes less at a change than the file says; shells that reach into each other counted twice.

## Test results

### 2026-12-29 - Fewer changes of color, and nearer numbers

- Unit tests: the way up with the fewest changes, the count by layers, what is worth a hint, and the chosen side through undo, saving and opening.
- `tools/bambu/numbers.test.ts`: 20 files against what Bambu Studio's command line said, each within 10 % of time and weight. New unit tests for flushing on the A1, the second nozzle and shells that overlap.
- 42 sliced plates of figures that were not fitted: half within 8 % of the time and 6 % of the weight, nine of ten within 19 % and 13 %. Three parts on our own ribs: 9 % and 1 % at most. The furthest off have much support under curved faces.
- `changeTime.test.ts`: the time for a change on eight blocks sliced before, not used for fitting, is within 11 % (before: within 25 %).
- Painted support, five sliced samples on the A1: whole weight within 7 %, time within 11 %.
- Not proven: no real print was timed or weighed.
- Browser: `print-less.spec.ts` (hint, accessibility check, button, undo).

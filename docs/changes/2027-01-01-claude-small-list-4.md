## Changelog

### Six small faults in Print and Split (Jan 1, 2027)

- Taking an edited design back to several files keeps copies and joined feet by part and filaments by color. The page lists choices it cannot keep. A failed read leaves the previous entry in place.
- Undo restores the turns and prior placements of parts held after Position for me.
- When Split has only the colors saved in Edit after a reload, it warns that the original picture is unavailable.
- The assistant counts every piece toward the requested limit and reports the total.
- A design with two nozzle sizes lists them beside the printer.
- Hollow grid pieces keep a wall behind each sliding rail.

## Test results

### Six small faults in Print and Split (Jan 1, 2027)

- Before the fixes, refreshing lost the copy count, a failed read removed the entry, and switching designs could leave a duplicate. Undo skipped a held part. The picture and nozzle warnings were missing.
- A synthetic plan made 5, 6 and 7 pieces for limits of 3, 4 and 5. The assistant now returns 3, 4 and 5. The tests use a simulated cutting worker.
- Two bars and a ball were each cut in half. The hollows originally reached 2.33 and 2.88 mm into the rails. They now stop 2.17 and 1.63 mm behind them. The ball had no rail. All six meshes passed the closure checks. Minimum sampled walls were 2.13, 1.58 and 2.70 mm for requests of 2, 1.5 and 2.5 mm.
- Vitest passed 94 tests in nine files with one worker in 166.97 seconds. The separate reload test passed with a painted box and a simulated reload. It checked the enlarged geometry and the warning, without decoding a picture.
- ESLint passed on the changed files. The change file and spelling checks passed. The full typecheck reported five possible undefined values in an unrelated ignored test. TypeScript passed on 2,152 project files with nine ignored files excluded.
- No browser, slicer or physical print checks. Independent review is pending.

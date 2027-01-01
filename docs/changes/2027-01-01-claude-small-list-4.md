## Changelog

### Six small faults in Print and Split (Jan 1, 2027)

- Print takes new settings and filaments from Edit unless someone changed them in the list. Support exclusions from another file stay temporary. Print reports the refresh and any lost placement, hold, printer choice, turn, painted support or height. A failed read leaves the previous entry in place.
- Undo restores the turns and prior placements of parts held after Position for me.
- After a reload, Split warns about a missing picture only for a mesh that used one. An optional flag records this in new imports. Older designs open without the flag or warning.
- Without a limit, the assistant cuts the plan as shown and reports the total. It says when there are already more pieces than requested.
- A design with two nozzle sizes lists them beside the printer.
- Hollow grid pieces keep a wall behind each sliding rail after reopening or cutting again. Older cached grid cuts are calculated again.

## Test results

### Six small faults in Print and Split (Jan 1, 2027)

- Before the fixes, refreshing lost the copy count, a failed read removed the entry, and switching designs could leave a duplicate. Undo skipped a held part. The picture and nozzle warnings were missing.
- A synthetic plan made 5, 6 and 7 pieces for limits of 3, 4 and 5. The assistant now returns 3, 4 and 5. The tests use a simulated cutting worker.
- Two bars and a ball were each cut in half. The hollows originally reached 2.33 and 2.88 mm into the rails. They now stop 2.17 and 1.63 mm behind them. The ball had no rail. All six meshes passed the closure checks. Minimum sampled walls were 2.13, 1.58 and 2.70 mm for requests of 2, 1.5 and 2.5 mm.
- Vitest passed 94 tests in nine files with one worker in 166.97 seconds. The original reload test expected a warning for a painted box without a picture. The revised test checks both cases.
- ESLint passed on the changed files. The change file and spelling checks passed. The full typecheck reported five possible undefined values in an unrelated ignored test. TypeScript passed on 2,152 project files with nine ignored files excluded.

### Review fixes

- Before the fixes, Print kept 3 walls and 15% fill after Edit changed them to 5 and 40%. A shared color kept the old filament. Turning on support for all left a part without support.
- With six parts already present, a simulated plan stopped at six without a limit. It now makes nine. A limit of three leaves all six in place and explains why.
- After a stored grid cut was reopened, the hollow reached 2.33 mm into a rail. The test now passes the same 2 mm wall check after reopening and on both pieces of a later cut.
- A painted box without a picture triggered a false warning. Both simulated reload cases now pass.
- Twelve focused tests passed in five files with one worker. The picture import check used simulated bytes. The browser test timed out waiting for the server. The sandbox denied local connections.
- The full project typecheck and ESLint on the changed files passed on the revised code.
- No slicer or physical print checks. Independent review is pending.

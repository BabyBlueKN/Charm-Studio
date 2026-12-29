## Changelog

### 2026-12-29 - Lock a finished part

Every part in the Splitter's list has a lock. A locked part keeps its shape, its seam, its connectors and its colors while you cut, plan or clean the parts beside it. Anything that would change it is refused in one line, with Unlock beside it. Locks are saved with the design and are one step of Undo. A design with a lock cannot be opened in an older version of Charm Studio; designs without one are saved as before.

## Test results

### 2026-12-29 - Lock a finished part

- `keptJoints.test.ts`, 11 tests: square pegs both ways round, leaning pegs, round pins, tapers, loose pegs, magnets. The locked half is the same after the part beside it was cut.
- `lock.test.ts`, 5 tests with the app's own code and both its workers: the saved file of a locked part is the same after a cut beside it, after other connector choices, after Undo and Redo, and after the design is opened again. A cut through its connector is refused and changes nothing.
- `lockParts.test.ts`, 3 tests, and one more in `recutSafe.test.ts`: colors, damaged locks, and a plan that is made again.
- `kept.test.ts`: splits kept before give the same files as before.
- Not tested in print.

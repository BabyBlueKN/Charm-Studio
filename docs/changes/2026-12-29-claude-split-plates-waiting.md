## Changelog

### 2026-12-29 - Print no longer stays at "Working on the plates"

- Two choices soon after one another, such as Variable filling and then Strong, could leave the plates at "Working on the plates" until something else was changed. Ending the first now leaves the second alone, and the page asks again when its work was ended by something else.

## Test results

### 2026-12-29 - Print no longer stays at "Working on the plates"

- `beside.test.ts`: a new test with a stand-in for the worker that answers late; it failed before the repair and passes after it. Seen on GitHub in `print-how.spec.ts`, once in two runs.

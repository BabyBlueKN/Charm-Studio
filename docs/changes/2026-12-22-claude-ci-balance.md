## Changelog

### 2026-12-22 - The checks on GitHub are shared out more evenly

- The splitter's browser tests have two machines of their own and the other tests five. Before, a test file always went to one machine as a whole, and the one with the splitter's tests took 33 minutes while the others took 12 to 17. The limit is 45.
- The check of the finished build runs beside the unit tests instead of after them. Together they took 37 minutes.
- A tagged version is kept only when the browser tests have passed too. Before, the unit tests and the check of the build were enough.
- The tests are the same.

## Test results

### 2026-12-22 - Which machine runs which browser test

- Times from the logs of PR 221, by the clock: 105 minutes of browser tests, 23.8 of them in `model-split`; unit tests 16.5 minutes, finished build 19.1.
- `playwright test --list` on Windows: 387 tests in all; 28 and 28 on the splitter's machines and 68, 71, 69, 62 and 61 on the others. The seven lists together are the full list, with no test twice.
- The splitter's tests start from a fresh page each, and share only a list of page errors that is emptied before each test, so any order is fine.
- The step for tagged versions has not run: it needs a tag.

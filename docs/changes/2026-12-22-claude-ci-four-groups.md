## Changelog

### 2026-12-22 CI: browser tests in four groups

- The development browser tests run in four groups at the same time instead of three. The same tests run; each group is smaller, so a slow machine no longer reaches the limit of 45 minutes.

## Test results

### 2026-12-22 · Why the browser tests were cut off · GitHub Actions

- PR 197, browser (2): cancelled at 45 minutes after 103 of 109 tests, none failed. The same group of PR 198 took 29 minutes on another machine.
- `npx playwright test --list` with four groups: 93, 95, 71 and 79, together all 338 tests, each once.

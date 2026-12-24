## Changelog

### 2026-12-24 - The tests of opening a split model again moved to the splitter part

- CI: the browser tests of opening a split model again (`quick-reopen*`) run with the splitter's tests. In "app" they took about 17 minutes of one part, which then ran into the 45 minute limit on a slow machine. Every test still runs, and the limit is the same.

## Test results

### 2026-12-24 - Tests counted before and after the move

- By `playwright test --list`: 57 + 541 tests before, 66 + 532 after, 598 in all both times. Part 4/5 of "app" was cancelled at 45 minutes with 93 tests passed and none failed (PR 297).

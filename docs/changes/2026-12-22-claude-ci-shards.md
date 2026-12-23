## Changelog

### 2026-12-22 - Six machines share the browser tests on GitHub

- Four took 14 to 29 minutes of tests each. On a slow machine one ran into the limit of 45 minutes with every test passing (PR 217, first run). Six take 9 to 21 minutes. The tests are the same.

## Test results

### 2026-12-22 - Times of the browser tests on GitHub

- Times by file from the four logs of PR 216: 63 files, 96 minutes; the longest are `model-split` (15), `simple-start` (6) and `app` (5). By `playwright test --list --shard`: 26, 27, 14 and 29 minutes on four machines; 17, 15, 21, 9, 15 and 19 on six.
- The stopped run against the one before, 102 tests in both: the splitter tests took 1.47 times as long and all others 1.51 times. The machine was slow, not the change.

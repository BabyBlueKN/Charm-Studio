## Changelog

### 2026-12-28 - The tests on GitHub finish sooner

- Twenty machines share the tests by measured time instead of twelve by number, so two changes can be tested side by side in forty jobs. Nothing is left out: a test checks that every file runs on exactly one machine.

## Test results

### 2026-12-28 - Even shares for the CI (branch `claude/ci-forty`)

- Before: a run of main took 45 minutes with parts of 14 to 45 minutes. The times of 613 test files from that run give shares of 15 to 17 minutes.
- Counted before and after: 770 browser tests on the development server and 76 on the finished build, each exactly once.
- `tools/ci-share.test.ts`: every unit and browser file on exactly one machine, the shares within a quarter of each other, a new file counted too.

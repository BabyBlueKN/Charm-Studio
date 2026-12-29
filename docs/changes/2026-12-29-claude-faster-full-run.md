## Changelog

### Even shares for the full run of the checks (2026-12-29)

- The full run takes 13 machines instead of 20, with the same tests: a browser machine now works in two lanes side by side, each with a server of its own.
- All browser tests are shared out by times measured in real runs; only the longest file is cut into parts. Before, one machine needed 24 minutes and another 8.
- All machines start at once; the short job that looked at the change first, and cost a second wait in line, is gone.
- `node tools/ci-ready.mjs <branch>` says "OK TO MERGE" as soon as the last machine is green, without the wait of the closing job.
- `node tools/ci-times.mjs <run id>` renews the times from the logs of a full run.

## Test results

### The shares of the full run (2026-12-29)

- `tools/ci-share.test.ts`: every browser test runs in exactly one lane, the parts of the longest file on different ones, and the times are read from the logs of Vitest and Playwright.
- `tools/ci-plan.test.ts`: no job of the full run waits for another, only documents switch work off, and the answer before merging is yes only when every machine is there and green.

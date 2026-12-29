## Changelog

### Even shares for the full run of the checks (2026-12-29)

- All browser tests are shared out over fifteen machines by times measured in real runs; only the longest file is cut into parts. Before, one machine needed 24 minutes and another 8.
- `node tools/ci-times.mjs <run id>` renews the times from the logs of a full run.

## Test results

### The shares of the full run (2026-12-29)

- `tools/ci-share.test.ts`: every browser test runs on exactly one machine, the parts of the longest file on different ones, and the times are read from the logs of Vitest and Playwright.

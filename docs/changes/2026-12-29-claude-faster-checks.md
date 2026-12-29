## Changelog

### A short run of the checks for drafts (2026-12-29)

- A draft pull request gets a short run on four machines: lint, types, the build, the unit tests its change can reach and the browser tests that belong to it. Its name says that it is not enough to merge.
- The full run is as thorough as before. It runs when a pull request is marked ready, on each push to a ready one, on main, for a tag and by hand, and ends with one job, "All checks passed".
- A ready pull request that changes only documents gets the checks for documents.
- `docs/development/CHECKS.md` says how it works.

## Test results

### The short run of the checks (2026-12-29)

- `tools/ci-plan.test.ts`: the table of browser tests against the files, what a change reaches, what fits in the time, documents, and the workflow.

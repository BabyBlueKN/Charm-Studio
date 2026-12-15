## Changelog

### 2026-12-15 — One change file per change

- Changelog and test-result entries now go in `docs/changes/<YYYY-MM-DD>-<branch>.md` (sections `## Changelog` and `## Test results`) instead of the top of `CHANGELOG.md` and `docs/TEST_RESULTS.md`, which every parallel PR edited at the same lines and so conflicted. `node tools/fold-changes.mjs` folds them in, newest first, at milestones; `npm run lint` validates them. Agreed with the redesign session after PR 48 was blocked three times by such conflicts.

## Test results

### 2026-12-15 · Change files (lead, branch `claude/change-files`)

- Fold run in a scratch copy: two change files (one with both sections, one changelog only) folded newest first above existing entries, test results into their own file, folded files deleted, README kept; a file with an unknown section is refused by `--check`. `npm run lint` passes with the new check.

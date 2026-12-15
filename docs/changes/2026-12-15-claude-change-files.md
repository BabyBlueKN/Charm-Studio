## Changelog

### 2026-12-15 — One change file per change

- Changelog and test-result entries now go in `docs/changes/<YYYY-MM-DD>-<branch>.md` (sections `## Changelog` and `## Test results`) instead of the top of `CHANGELOG.md` and `docs/TEST_RESULTS.md`, which every parallel PR edited at the same lines and so conflicted. `node tools/fold-changes.mjs` folds them in, newest first, at milestones; `npm run lint` validates them. Agreed with the redesign session after PR 48 was blocked three times by such conflicts.

## Test results

### 2026-12-15 · Change files (lead, branch `claude/change-files`)

- `tools/fold-changes.test.ts` (5 tests, now in `npm test`): the whole entry moves up one level with its own subsections kept under it; every error case (bad name, unknown or repeated section, text before the first section, missing ###, no entries); new entries newest first under the title with older history kept byte for byte (code block with blank-line runs, table); CRLF kept; a file with no entries yet; the script folds three files newest first by date then name into both files, deletes them and keeps README; a bad file stops the run before anything is written.
- Review fixes (redesign session): heading shift by one level for the whole entry; only the seams normalised; both outputs computed before writing.
- Vitest 609 passed; lint (with the new check) and typecheck clean.

# Change files

One file per change, so parallel branches never edit the same lines of `CHANGELOG.md` or `docs/TEST_RESULTS.md`.

- Name: `docs/changes/<YYYY-MM-DD>-<branch>.md`, with `/` in the branch name written as `-` (for example `2026-12-15-claude-redraw.md`).
- Content: two headed sections, `## Changelog` and `## Test results`. Under each, write the entry exactly as it would appear in that file, starting with its own `### ` heading (folding turns `###` into `##`). Either section may be left out if it has nothing.
- Language: American spelling (color, center, gray), as in every text of the app. `npm run lint` lists British words in shown texts and in change notes from 2026-12-31 on; `node tools/spelling.mjs --write` puts them right. Names in the code stay as they are.
- Folding: `node tools/fold-changes.mjs` moves every change file into `CHANGELOG.md` and `docs/TEST_RESULTS.md`, newest first (by the date in the file name, then by name), and deletes the folded files. Run it at milestones and releases, not in every PR. `--check` validates the files without changing anything.

`CHANGELOG.md` and `docs/TEST_RESULTS.md` stay the project's records; until a change is folded, its change file is its entry.

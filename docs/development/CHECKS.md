# The checks on GitHub

| You do this | GitHub runs this | Machines |
|---|---|---|
| push to a **draft** pull request | the SHORT run | 4 |
| mark a pull request **ready**, or push to a ready one | the FULL run | 20, and two very short jobs |
| push to **main**, a tag `v*`, or Actions, CI, Run workflow | the FULL run | 20, and one very short job |
| a ready pull request that changes **documents only** | lint and the unit tests that read those documents | 1, and two very short jobs |

**Before merging, look for the job "Full run / All checks passed".** It is there only after a full run (or after the checks for documents, when nothing else changed). A green draft is not enough: its run and its jobs are called "SHORT run, not enough to merge".

## What the short run does

`tools/ci-plan.mjs` compares the pull request with main. Each of the four machines works out the same plan and does its own share.

1. Lint, types and the build, always and whole.
2. The unit tests that reach a changed file through what they import, start or read. The nearest first.
3. The browser tests that changed, then those that belong to the changed files by the table in `tools/ci-areas.mjs`. A file without a row belongs where the files that use it belong.

Each machine has about seven minutes of tests. What belongs to the change and does not fit is **named in the summary of the run** ("only the full run has time for them"). Not sure what a file does, or a new library: tests of the whole program are taken.

Things to know:

- A failed job started again keeps the kind of its run. A short run stays short, also when the pull request is ready by then.
- Marking a pull request ready stops its short run and starts the full one.
- To get a full run without marking it ready: Actions, CI, Run workflow, and choose the branch. In a terminal: `gh workflow run ci.yml --ref <branch>`.

## When you add a test

- A unit test: nothing to do.
- A browser test: add its name to the rows of `tools/ci-areas.mjs` that it looks at. Until then it belongs to every change of the app, after the others.
- `tools/ci-plan.test.ts` tells when a name in the table is no longer a file, or when a source leads to no row.

## What the owner of the repository could set

Nothing has to be set for this to work. To let GitHub itself refuse a merge without a full run: Settings, Branches, a rule for `main`, "Require status checks to pass", and choose only `Full run / All checks passed`.

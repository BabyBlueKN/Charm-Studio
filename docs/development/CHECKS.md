# The checks on GitHub

| You do this | GitHub runs this | Machines |
|---|---|---|
| push to a **draft** pull request | the SHORT run | 4 |
| mark a pull request **ready**, or push to a ready one | the FULL run | 13, and one very short job at the end |
| push to **main**, a tag `v*`, or Actions, CI, Run workflow | the FULL run | 13, and one very short job at the end |
| a ready pull request that changes **documents only** | lint and the unit tests that read those documents | 1; the others stop after a few seconds |

**Before merging, look for the job "Full run / All checks passed".** It is there only after a full run (or after the checks for documents, when nothing else changed). A green draft is not enough: its run and its jobs are called "SHORT run, not enough to merge".

That last job needs a machine of its own, and when many runs are waiting it can stand in line for half an hour after everything has passed. GitHub has no way to let one job go first. This gives the same answer as soon as the last machine is done:

    node tools/ci-ready.mjs <branch>          # now
    node tools/ci-ready.mjs <branch> --wait   # waits for the answer

Only a line that begins with `OK TO MERGE` means yes. It asks for every machine of every part, of the newest commit of the branch, and never takes a short run.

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

## How the full run is shared out

- Three machines take the unit tests, two the finished build, eight the browser tests. `tools/ci-share.mjs` gives each about the same number of minutes, by the times in `tools/ci-times.json`. A test checks that every file runs on exactly one of them.
- All machines start at once. No job waits for another one, as each wait is a second place in the line. Each machine asks by itself whether only documents changed.
- Google Chrome is on GitHub's machines already; it is installed only where it is missing.
- A browser machine works in two lanes side by side (`tools/ci-lanes.mjs`), each with a server of its own and one test at a time. In the log every line begins with its share, for example `[5/16]`; the end of a lane says `passed` or `FAILED`.
- The longest browser file (`model-split`, 26 minutes) is cut into three parts, shared out like files.
- When some machines take much longer than others, renew the times from one or two full runs that passed, and commit the file: `node tools/ci-times.mjs <run id> <run id>`. The run id is the number in the address of the run.

Measured on two full runs of 2026-12-29: about 355 machine minutes, of which the tests are 95 %. Checkout, installing and building take 40 seconds a machine. The waiting times written into the browser tests add up to 3 minutes of 285, so they were left alone. One browser test at a time leaves half of a machine idle: two shares side by side on one machine took 22 and 23 minutes, alone 19 to 24.

## When you add a test

- A unit test: nothing to do.
- A browser test: add its name to the rows of `tools/ci-areas.mjs` that it looks at. Until then it belongs to every change of the app, after the others.
- `tools/ci-plan.test.ts` tells when a name in the table is no longer a file, or when a source leads to no row.

## What the owner of the repository could set

Nothing has to be set for this to work. To let GitHub itself refuse a merge without a full run: Settings, Branches, a rule for `main`, "Require status checks to pass", and choose only `Full run / All checks passed`.

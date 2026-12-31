## Changelog

### Cut checks (CX1-CUT-CHECKS)

- A small ring with skin inside it now identifies a scrap on the cut face. A ring with skin outside it still identifies a hole.
- Plane checks measure the area and width of the portion of each triangle on the wrong side. A rim that is hardly across does not join two places to one.

## Test results

### Cut checks (CX1-CUT-CHECKS)

- Before the changes, two synthetic regressions failed. A scrap appeared as a hole, and a 32 mm² strip counted as eight 5 mm² patches.
- Afterward the tests of the cut check and of the split view pass. `npm run typecheck` passed.
- Self-review only. Full suite, lint, build, browser tests and independent validation were not run.

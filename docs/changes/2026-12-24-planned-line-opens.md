## Changelog

### 2026-12-24 - Change the line of a planned cut: the click is no longer lost (CX-45b, CX-67)

- **The pencil beside a planned part always opens its line.** When the row lit up, or the plan was drawn anew, just after the click, nothing happened and nothing was said; mostly on a slow computer. Only a real change to the plan leaves the line closed now.

## Test results

### 2026-12-24 - Change the line of a planned cut: the click is no longer lost (CX-45b, CX-67)

- New test in `dots.test.ts`: the plan is drawn anew and lights up while the dots are on their way. It fails with the old check and passes with the new one.
- Found by the browser test on the built app in GitHub's checks (`model-split.spec.ts`, "The line of a planned cut opens as dots"); the same test passed on the dev server.

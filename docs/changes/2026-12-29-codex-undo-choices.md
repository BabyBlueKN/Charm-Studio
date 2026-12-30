## Changelog

### Splitter remembers individual choices

Undo and Redo now restore hollowing, wall thickness, solid bottom height, loose peg holes, part names and print orientation without reversing a cut. Clearing protected places is one step that restores both the worker's protection and the saved design.

Including a planned part, renaming it, changing its connector or locking it each takes one step. Name fields commit on blur or Enter. Connector sliders commit on release. Repeating the same choice preserves Redo. Names and pegs assigned by a cut stay with that cut. The saved design format is unchanged.

## Test results

### Splitter choice history

Before the fix, 13 new regression cases failed across the model and plan histories. The protection case uses two brushed areas and checks the worker, the saved design and the visible protection state.

After the fix, 102 tests passed in 307.08 seconds with `npx vitest run apps/web/src/split/cutTool.test.ts apps/web/src/split/model.test.ts apps/web/src/split/planChosen.test.ts apps/web/src/split/repairKept.test.ts --maxWorkers=1`. Coverage includes name drafts in both plan views, the connector commit, two successive wall edits, reopening a saved design, and Undo and Redo after naming a hand-cut part.

ESLint passed on all 11 changed TypeScript and TSX files. No browser tests or full suite were run. Native slider and focus events remain unverified in a browser.

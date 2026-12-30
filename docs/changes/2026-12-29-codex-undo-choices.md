## Changelog

### Splitter remembers individual choices

Undo and Redo now restore hollowing, wall thickness, solid bottom height, loose peg holes, part names and print orientation without reversing a cut. Clearing protected places is one step that restores both the worker's protection and the saved design.

Including a planned part, renaming it, changing its connector or locking it each takes one step. Name fields commit on blur or Enter. Connector sliders commit on release. Repeating the same choice preserves Redo. Names and pegs assigned by a cut stay with that cut. The saved design format is unchanged.

Undo after a plan is cut takes back the whole cut in one step. The plan is there again with every choice made in it, and the next Undo goes to before the plan: single steps only count while the plan is open. Undoing a name takes back that name alone, so names that other parts got since stay. A name given to a part in Edit is a step of Edit and not a second one in Split.

## Test results

### Splitter choice history

Before the fix, 13 new regression cases failed across the model and plan histories. The protection case uses two brushed areas and checks the worker, the saved design and the visible protection state.

After the fix, 102 tests passed in 307.08 seconds with `npx vitest run apps/web/src/split/cutTool.test.ts apps/web/src/split/model.test.ts apps/web/src/split/planChosen.test.ts apps/web/src/split/repairKept.test.ts --maxWorkers=1`. Coverage includes name drafts in both plan views, the connector commit, two successive wall edits, reopening a saved design, and Undo and Redo after naming a hand-cut part.

The full run then failed in older tests. Two of them asked for what was wrong in the code (`recut.test.ts`, "has the same paint after Stop, Undo and Redo", and `sharedModel.test.ts`, "filaments chosen before and after it"): they pass again unchanged. The others counted choices that had no step before, and now say which step goes first (`recutSafe.test.ts`, `quick-reopen.spec.ts`, `model-split.spec.ts`, `clean-split.spec.ts`, `split-walk.spec.ts`). New: the wall of a hollow part, typed and by an arrow key, one Undo each and Redo, in the browser; names in `planChosen.test.ts` and `sharedModel.test.ts`, each failing before its repair. The wall has no slider.

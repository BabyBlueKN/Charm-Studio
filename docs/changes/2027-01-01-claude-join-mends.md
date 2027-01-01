## Changelog

### Changes carry over between Edit, Split, and Print (January 1, 2027)

- When you keep two versions, Print opens the changed shape from Edit. From Split, it asks before using the split version.
- Painted areas carry their assigned filament colors into Split. Changing a filament color counts as a change.
- Split checks every part before deleting a group. If a lock prevents the deletion, Split names the locked part and keeps the whole group.
- Undo and Redo of Hide and Show carry over between Edit and Split.
- Print uses the new name of the last part left after a split. Long names stay whole on the way back to Edit.

## Test results

### Changes carry over between Edit, Split, and Print (January 1, 2027)

- CX-JOIN-MENDS. All 12 regression cases for the six faults failed on the original code. The tests use generated shapes, a simulated tab, and worker code running in memory.
- All 181 tests in 11 focused files passed. They cover both routes to Print, changing and clearing filament assignments, Hide and Show, and reopening a group deletion and undoing it in one step.
- The wider state and Split run started during editing. It had 1,992 passes, four skips, and seven failures. Five of those seven passed on the final code with one worker. Two support tests in `holds.test.ts` still exceeded 400 seconds.
- The root typecheck, ESLint on the changed files, and the change file check passed. The spelling check found four issues in an unrelated, ignored mesh test. The same spelling rules found none in the changed files.
- A filament color written in capital letters counted as a change of a split kept before. Found in review; the new test failed before the fix.
- No browser, slicer, or physical print checks.

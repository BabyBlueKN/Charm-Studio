## Changelog

### 2026-12-29 Shared loose peg holes after another cut

When a cut divides a joint with loose pegs chosen by hand, the pieces keep the original peg positions wherever the holes and surrounding walls still fit. A peg that no longer fits is omitted from both parts, with a warning. The selector shows the number on each piece.

New cuts store the original peg geometry in the optional joint field `shared`. Existing recipes without that field retain their independent choices. No peg layout number was assigned. Older readers that ignore the field cannot reproduce the new placements.

## Test results

### 2026-12-29 Shared loose peg holes on a generated block

Before the fix, the two new worker cases produced six pegs instead of three and three instead of two. After the fix, a clear cut retained all three centers with three corresponding holes on each side. A cut through one center left two pegs and four holes. Independent layout 11 choices still produced six pegs.

- `npx vitest run apps/web/src/split/pegs.worker.test.ts --maxWorkers=1` passed 9 tests in 93.90 s.
- `npx vitest run apps/web/src/split/sharedHoles.test.ts --maxWorkers=1` passed 1 test in 17.44 s, including Undo, Redo, reopening and a single warning.
- ESLint passed on all seven changed TypeScript and TSX files. Self-review only. No browser or physical print checks.

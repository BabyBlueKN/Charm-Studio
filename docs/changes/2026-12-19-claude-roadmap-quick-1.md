## Changelog

### 2026-12-19 Quick moves, Check wording, project state

- **W-39 Quick moves:** "Move by" under Position moves the selected parts by a typed distance, in one undo step. "Copy again" in the right-click menu makes another copy, moved as far as the last copy was from its original, also in one undo step.
- **W-16d:** the Check step's words come from `state/wording.ts` (`CHECK_WORDS`, `checkSummary`), with no copy of them in `FlowBar.tsx`.
- `my-filaments.spec.ts` waits for the saved design to load after the reload, instead of reading it at once (CI read nothing there once).
- `docs/memory/PROJECT_STATE.md` refreshed. It still described 2026-12-14: schema 13 and main CI failing.

## Test results

### 2026-12-19 Quick moves, Chrome

- Typecheck passed. ESLint on the changed files passed.
- `quick-moves.spec.ts` passed. It covers Move by and its undo, three copies 30 mm apart, and that Copy again is one undo step.
- `my-filaments.spec.ts` on main: 21 of 21 passed over 3 repeats. The CI failure has not been reproduced locally.
- The Move by row was checked by eye in the 3D Editor properties.

## Changelog

### 2026-12-29 - Dough helper: Undo of a deleted recipe loses no other one

- With 100 dough recipes: delete one, add a new one, then press Undo. All 101 were there, but after opening the app again the last one was gone. Now every recipe stays. A new recipe still needs a free place among the 100.

## Test results

### 2026-12-29 - Dough helper: Undo of a deleted recipe loses no other one

- `dough.test.ts` has one more test: all places taken, one deleted, one added, Undo, read again as after opening the app, and again after the next change. It fails without the repair.

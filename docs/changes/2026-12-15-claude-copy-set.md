## Changelog

### A copied cookie set is a set of its own (W-30)

- Copying a stamp together with its cutter and handle, also inside a group, ties the copied cutter and handle to the copied stamp. Before, they stayed tied to the first stamp, so changing the copy left its cutter at the old shape.
- A cutter or handle copied on its own still belongs to its stamp. In older files, where a handle has no link, both the handle and its copy get one when the set is copied.

## Test results

### W-30, 2026-12-15

- `packages/document/src/duplicateSet.test.ts` (4 tests) and `apps/web/e2e/copy-set.spec.ts`: a copied set at half size gets a smaller cutter, the first set keeps its size, and no part lies on another.
- Typecheck, ESLint and all unit tests pass.

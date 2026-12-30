## Changelog

### 2026-12-29 - A split you kept stays kept (3D workspace)

- "Keep this split" at a new size, then Undo: the split no longer disappears. It goes along to the size you go back to, with the name you gave it. Only Delete takes it away.
- With "Cookies and 3D in one tab" switched on, the Undo button over "Print several files" takes back a step of that page, not one of the cookie behind it.

## Test results

### 2026-12-29 - Kept splits on every way back

`keptSplits.test.ts` has the case that lost a split (failed before), the same with a new name and with Delete, and ways drawn by lot over cuts, sizes, Edit, Undo, Redo, closing and opening. After each step nothing may be gone from the list in view or from the store. 300 ways had nothing gone; before the repair way 29 lost one.

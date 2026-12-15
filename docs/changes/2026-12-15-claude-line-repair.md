## Changelog

### 2026-12-15 — Join and close lines

- With line pieces selected, the pieces panel offers **Join lines**, which connects the nearest ends into one line and bridges any gap with a straight segment, and **Close line**, which turns an open line into a loop. Both are one undo step. The assistant can do the same with `join_lines` and `close_line`, for requests such as repairing a gap in a drawn line.

## Test results

### 2026-12-15 · Line repair (lead, branch `claude/line-repair`)

- `apps/web/src/ai/designCommands.test.ts` (11): cut a line, join the two parts back across the gap (exact point order), close a line into a loop; both operations refuse anything that isn't an open line piece.
- `e2e/jumpsuit.spec.ts` (Chrome): after step 12's cut, Close line closes the pouch line again, and undo restores the cut. All 18 steps pass.

### 2026-12-15 · Export validation and slicing (lead, this machine)

- `node tools/validate/run.mjs`: exported geometry 89 passed, 0 failed (watertight, scale, sections). The printer catalog check reported 28 failures because the installed Bambu Studio profiles (02.09.00.74) are older than the catalog's (02.09.00.89); this is an environment difference, not an export fault.
- Bambu Studio (02.09.02.65) loaded and sliced every export: A1 0.2, X2D 0.2, X2D 0.4, both mixed-filament cases and the browser export. Every plate sliced, and the layers end on the feature heights (2.5, 4 and 7 mm). 78 passed, 6 failed. All 6 failures are the same: Bambu Studio resets `filament_prime_volume` from our 30 to its installed profile's 45 on save. That is a purge setting, not geometry, and it follows the profile version gap above.
- This is digital and slicer validation only; nothing has been physically printed or measured.

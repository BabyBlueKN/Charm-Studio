## Changelog

### 2026-12-19 Best way up (W-24a, first slice)

- **3D Editor, Arrange, "Way up" (Best way up):** turns the selected part so it needs the least support, then sets its lowest point on the plate. It uses the same support estimate as the 3D Splitter (`packages/mesh/src/wayUp.ts`, `splitterDefaults.wayUp`). The estimate runs in a worker on the part's exact export mesh.
- It's one undo step. The message gives the estimated support before and after and says it is only an estimate; the slicer makes the real supports. If the part is already the best way up, it says so instead.
- Cookie cutters, stamps, handles and lock parts are left out: they keep the way up from the Charm standard (PRINT_READY_PARTS section 2).
- **Not yet:** the "No support" and "Strongest" choices, the three small pictures to choose from, and supports in the 3MF (W-24b).

## Test results

### 2026-12-19 Best way up, Chrome

- Typecheck passed. ESLint on the changed files passed.
- `state/wayUp.test.ts` passed. It covers the rotation onto a direction, including the opposite one, and that the lowest point ends on the plate.
- `way-up.spec.ts` passed. A cone standing on its tip is turned and stands on the plate. Asked again, the app says it is already the best way up. One undo restores the original rotation and height.
- a11y, smoke, menu and shortcuts: 15 passed.
- **NOT RUN:** comparing the estimate with a slicer's support weight. That is a "done when" condition of PRINT_READY_PARTS and is still open.

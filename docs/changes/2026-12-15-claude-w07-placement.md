## Changelog

### 2026-12-15 — Workspace W-07: choose how dropped shapes and artwork attach

- The status bar has a "Drop on" choice and an offset, used by everything dropped on the 3D view:
  - **Auto** (default): the face under the pointer, else the build plate, as before.
  - **Selected object:** only the selected object, even when something is in front of it. For stamp artwork this is the selected stamp: the explicit target when Auto would pick another one. Outside that stamp's outline the drop is refused.
  - **Workplane:** the active workplane (the build plate when none is set), in the workplane's own axes.
  - **Free:** the exact point under the pointer, upright, off the grid.
  - **Offset (mm):** a gap between the surface and a dropped basic shape, along the surface's normal.
- Holding Alt while dropping a basic shape ignores the grid for that drop.
- Stamp artwork always sits on a stamp's artwork base, whatever the mode; the offset does not apply to it.
- Basic shapes now have the drop preview too: their footprint where they will land, and the target's name.
- Cookie library shapes show their ghost while dragged too.
- The preview and the drop use one plan (`state/placement.ts`), so they agree. The mode and the offset last for the session; they are not saved in the project.

## Test results

### 2026-12-15 · W-07 placement modes (lead, branch `claude/w07-placement`)

- `state/placement.test.ts` (5 tests): auto face and snapped plate point with an offset, and the exact point with the grid off; selected object through an object in front; a turned and raised workplane; free on a sloped face; artwork under the pointer and on the selected stamp, outside its outline, and locked.
- `e2e/artwork.spec.ts` "placement modes…": a box dropped Free with 2.5 mm offset stands 2.5 mm up and its preview sits over the pointer's exact plate point (1e-3 mm); artwork is refused with no stamp selected; the selected stamp takes a heart.
- Full run on the branch: typecheck and lint clean; Vitest 639 passed, 5 skipped; Chrome 84 passed (12.5 min).
- The reload test no longer fails when a slow machine reads the design before the autosave has loaded (one CI run on main failed that way).

## Changelog

### 2026-12-22 — W-08: one snapping for the 2D view, the 3D handles and the sketch editor

- **One engine.** `state/snapping.ts` now also works in 3D and for turns and sizes. `state/partSnap.ts` gives it the parts and the plates, `state/sketchSnap.ts` the points of a sketch. The pull is 6 px on the screen in all three places, at any zoom and turn of the view, and Alt turns it off. Before, Alt did nothing in 3D, and the 3D handles and the sketch always went to the grid, however far away its next line was.
- **Moving a part in 3D** lines its sides and middle up with those of other parts and of the plate, stands it on top of another part or level with it, puts a corner on a corner, keeps a clean gap of 5 mm beside a part (the gap that Arrange uses), and makes equal gaps between three. A thin line shows what it lines up with, and gaps have their size beside them.
- **Turning** goes in steps of 15° as before, and also stops parallel to a neighbour or straight with the plate. The angle is shown.
- **Resizing** goes to the size of a neighbour, else to the grid, and shows the size. What is shown while dragging is what the part becomes; before, it was rounded only on release.
- **Sketches:** a point lands on other points, the middle of a line and the origin, or comes straight above or level with a point. The automatic Horizontal or Vertical of a new line is left out when the constraints there already say so.
- **It holds on.** A target that has caught keeps hold until another one is clearly nearer (1.5 px), so nothing flickers between two targets. This is new in the 2D view too: a target catches at 4.5 px and lets go at 6 px.
- **Snap menu** (the magnet) in the 3D Editor's status bar and, as "Line up", in the sketch editor. The choices are the same ones as in the 2D view; the grid stays the project's own setting. The texts in Settings and in the list of shortcuts say so.
- A drag along one direction leaves the other two, and the turn, exactly as they were typed.
- Fixed: in the Flat view the handles for turning hardly turned a part.

## Test results

### 2026-12-22 · W-08 snapping in 3D and in sketches (worker session, branch `claude/snapping`)

- `snapping.test.ts` (50 tests, 23 new) and `sketchSnap.test.ts` (6, new), with answers worked out by hand: sides, middles, heights, plates, corners, clean and equal gaps, a reach for each direction, zoom, axis locks, Alt, two targets close together, turns and sizes.
- `e2e/snapping.spec.ts` (7, new) drags the real handles and points in Chrome and reads the numbers: a clean gap, side to side, on top, equal gaps at four views (two zooms, two directions, Flat), 9 px away free, Alt pressed and let go of, a press without a drag, turns in both views, a neighbour's size, a sketch closed with each constraint once, and the shared choices.
- Speed with 200 parts and a part of 400 000 triangles on the plate, in Chrome with other work running: the snapping of one pointer move took 0.5 ms (median; the slowest of 30 took 2.7 ms), the start of a drag 0.4 ms. The time to draw a frame was not measured.
- Chrome: 134 passed, 2 skipped, 0 failed, in two runs: the new spec with artwork, viewport-edit, advanced, app, detail, carry, settings, file-settings, shortcuts, view-cube, a11y, a11y-flow and workspaces; then flow, simple-properties, simple-finish, smoke, cookie, lessons, visual, render and quick-moves. The other specs were not run.
- Vitest, full run on a PC that other work kept at 100%: 2068 passed, 9 skipped, 22 failed in 12 files of the kernel, the mesh tools, the sketch solver, filaments and line widths. Of the failures looked at, all were time limits. All 22 passed when run again by name: 20 together, the last 2 (`cutter.test.ts`, `duolock.test.ts`) each alone. There was no full run without a failure.
- Typecheck, lint on the changed files and the production build are clean.
- Looked at in Chrome, light and dark, 1024 and 1440 px wide.
- Not tested: touch and pen, a Mac, and a long real session.

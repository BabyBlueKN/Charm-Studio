## Changelog

### 2026-12-23 Drawing in the whole window (W-63, slice 4)

- **Draw a shape** fills the window: tools with names on the left, **Your shapes** on the right, Back at the top, the state and the main button at the bottom. Undo and Redo of the top bar work on the drawing while it is open. Blend shapes and Follow a path keep their windows.
- Your shapes has a row for each closed shape, and an amber one for a line that is not closed yet. Pointing at a row lights the shape up; pressing it chooses the shape for Wide and High. An outline and the holes in it are one shape.
- With **Change** everything can be dragged: a point, a line, a whole shape from its inside. Typed sizes and rules are kept; a pinned shape stays and it is said. The space bar or the right mouse button slides the picture, the wheel or − and + zoom.
- An unfinished drawing stays with the tab of its design: after Back, another tab, another workspace or a reload it is there again, and never in another design. The start pages then say **Go on drawing**. Closing the tab asks first. It is kept in this browser beside the design; the saved file is unchanged and does not have it.
- A drawing on a side of a part keeps its place when something else is built on meanwhile.
- Undo also works while a size field has the focus, as long as nothing is typed in it.

## Test results

### 2026-12-23 W-63 slice 4 (branch `claude/draw-page`)

Windows, Chrome. Self-review only.

- Unit, `packages/sketch/test/shapes.test.ts`: the list of shapes (holes, rings, open and crossing lines, joined points), sizes of a shape with its hole, dragging a line and a shape with typed sizes, rules and pins. `state/drawings.test.ts`: a drawing for each tab, coming back, storing, unreadable data.
- Browser, `draw-page.spec.ts`: list, dragging, sliding and zooming; leaving and coming back, a reload, two designs with a drawing each, a closed window; changing a part's drawing; a drawing on a surface; 1024 × 640, 900 and 880 px wide in both themes with accessibility checks; by keyboard.
- `sketch.spec.ts` uses the Undo and Redo of the top bar now. Its test of leaving with a question is about Follow a path; the drawing page does not ask any more.
- Final run: 459 unit tests in the sketch, state and ui folders of the app, packages/sketch and packages/persistence; 390 browser tests in 56 files that open the start page, tabs, the drawing or use keys, 8 skipped by their own conditions, none failed. Typecheck, lint of the changed files and build pass.

Not tested: a screen reader, a tablet, real beginners, a browser without room to store.

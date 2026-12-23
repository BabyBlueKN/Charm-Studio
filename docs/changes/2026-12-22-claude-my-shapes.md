## Changelog

### 2026-12-22 My shapes: keep your own cookies and add them to any design (W-11)

- A cookie that was imported, traced or drawn can be kept with "Save as my shape": on the stamp's card, and in the right-click menu of the stamp, cutter or handle. The name is filled in from the design.
- "My shapes" stands above the ready-made shapes in the Add panel, with a picture of each cookie. One search covers both. One click adds the whole cookie: outline, inner lines, size, settings, and its cutter and handle if it had them. Dragged onto a stamp, its lines are added to that stamp.
- A shape can be renamed, and deleted with an Undo. A name that is taken gets a number; nothing is replaced.
- All shapes can be saved to one file and added on another computer. A damaged shape in a file is left out and counted; a file of another kind is refused in plain words.
- Shapes are kept in the browser's database, up to 500. When there is no room, or the window does not allow storage, the app says so. Two windows do not overwrite each other's shapes.
- Shapes that were saved from the pieces of a picture before are taken over once and work as before. Saving a second one under the same name now keeps both, where it used to replace the first.
- The search box in the Add panel shows one focus ring in place of two that cut into the text.
- A kept cookie is stored as a small project with one set, so the project format has not changed. A cookie with a part that is cut in two cannot be kept until the pieces are put back together.

## Test results

### 2026-12-22 W-11 My shapes (branch `claude/my-shapes`)

Windows, Chrome, port 5193, two workers. Self-review only.

- Same geometry (`packages/kernel/test/savedCookie.test.ts`): three sets were kept, read back and added to another design, then built by the real kernel. Stamp, cutter and handle have the same volume, bounds and measured values, and the same surface mesh point for point. The sets: the goat with its own clearance, height and thickness; an engraved picture on a fixed heart with the lock; the goat with pieces of different heights, turned and mirrored.
- Unit tests, whole suite: 2008 passed, 9 skipped, 0 failed. New ones cover shapes saved in the old way, damaged and hostile files, a full disk, refused storage and two windows writing at once. Typecheck, lint on the changed files and the production build pass.
- Playwright: 60 passed, 5 skipped (the assistant specs that need the preview server or a fake CLI), 0 failed, over `my-shapes`, `shapes`, `cookie`, `simple-start`, `simple-properties`, `menu`, `a11y`, `a11y-flow`, `visual`, `designs` and `assistant`. `my-shapes` goes from importing the goat to adding the kept shape in a new design, in light and dark at 1024 and 1440 px, with axe on the Add panel and the save window, and compares the geometry keys and volumes. After a last change to the focus ring of the search box, `my-shapes`, `shapes`, `a11y` and `visual` were run again and pass.
- Found by the file test and fixed: the worker that reads a file did not start, because it loaded a module with React in it. The path helpers now have a module of their own.
- NOT RUN: a browser whose disk is really full or a real private window (both are simulated by making the browser's storage calls fail), Firefox and Safari, slicing and printing.

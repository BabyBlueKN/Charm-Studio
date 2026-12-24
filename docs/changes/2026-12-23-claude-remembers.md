## Changelog

### 2026-12-23 - A design remembers its drawing, and what Ungroup took apart (W-63, W-68)

- A cookie made with "Draw a shape" keeps its drawing, also after saving, closing and opening. "Change the drawing" opens it with the same lines, curves, sizes and rules. "Use this drawing" puts the new shape, the lines inside and the cutter in as one step; size, name, colours, handle and settings stay.
- When the cookie was changed after it was drawn, a question comes first: what the drawing brings back, and "Leave the cookie as it is".
- Group gives an ungrouped picture back to the point, also after the file was closed. If a piece was moved, deleted or changed, Group keeps the pieces together, and a "?" beside it says so.
- Escape closes an open "?" in the 3D view and no longer lets go of the chosen pieces instead.
- File format: schema 29, written only for a design that remembers something. Other designs are still written as 28 and open in the version before. That version refuses a file of 29 with the message to update the app.

## Test results

### 2026-12-23 - A design remembers its drawing, and what Ungroup took apart (W-63, W-68)

- Unit: `packages/document/src/remembers.test.ts` (47), `apps/web/src/state/lineGroups.test.ts` (16), `apps/web/src/state/remembers.test.ts` (1), `designCommands.test.ts` (the assistant groups after the file was opened again). A file written by the version before (`fixtures/designs/schema-28.wcad`) opens as it was and is written as 28 again. Broken, huge and untrue memories are dropped and the design stays.
- 3MF: every file in it is the same, byte for byte, for a design with both memories and the same design without them (the zip notes the time of day, so the files inside are compared).
- Goat, 65 mm, saved from the app: picture 423 KB, made of 5 pieces 1404 KB, ungrouped into 48 pieces 1865 KB, of which the memory is 5 KB. After opening, Group gave the same points for all 5.
- Suites of document, persistence, ai, tools, the saved-cookie kernel test, and state, sketch, ai, ui, phone and export of the app, one worker: 961 passed, 1 skipped, 1 timed out at 120 s while the browser tests ran beside it (the whole goat, `designOps.test.ts`, not changed here); alone it passed in 96 s. The tests of the 3D Splitter and the Print tab were not run.
- Browser, one worker: `remembers.spec.ts` (7) with sketch, draw-*, my-shapes, picture-tools, ungroup, sizes and simple-properties: 85 passed. Mouse and keyboard, axe in both themes, 1024 by 768. In Verdana: `remembers.spec.ts` and `small-windows.spec.ts`, 13 passed.
- Not tested: a real tablet, a real screen reader, a stamp with a backing shape of its own, and a print.

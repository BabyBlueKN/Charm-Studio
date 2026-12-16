## Changelog

### Workspaces with design tabs, tools left, objects and properties right (W-61)

- Three workspaces at the top: Cookie Cutter, 3D Editor and 3D Splitter. Each has its own row of open designs, as tabs. A tab keeps its design, undo steps, selection, file and view. Tabs can be renamed, closed, and opened in another workspace as well; they come back after a reload (without the older undo steps).
- New and Open use a tab of their own, so they no longer ask about unsaved changes. Closing a tab leaves the design in My designs.
- Tools are on the left. In the 3D Editor the ribbon became a panel of named groups that fold; in Cookie Cutter, Add and Handles joined the tools. The Add panel opens beside the tools, no longer covers the object list, and steps aside while something is carried.
- The object list moved to the right, with the properties of the chosen object under it in the same column. The header with the name stays in sight. Pointing at a row lights up the part in the 3D view; Enter goes to the properties and Escape back; the line between the two can be dragged.
- Handles and Sketch are pages inside Cookie Cutter and the 3D Editor, not tabs.
- 3D Splitter: a first tool that cuts a part made in Charm Studio in two, straight through, in one of three directions and at an exact place. Put it back together undoes the cut later on, from either piece; until then the picture and size of that cookie stay as they are, because only one piece would change. Project files are schema 18. Opening STL or 3MF files, drawn cuts and joints are not built yet.
- Outlines of joined and cut parts no longer draw every small wall face of a stamp or cutter.

## Test results

### W-61 workspaces with design tabs (2026-12-16, Windows, Chrome)

- Unit and kernel tests: 1022 passed, 5 skipped. New: `cut.test.ts`, `park.test.ts` (document) and `cutStraight.test.ts` (kernel): on all three axes the volumes of the two pieces add up to the whole, and a part that is put back together has the volume and place it had.
- Browser: a full run of 209 tests had 194 passed, 5 skipped and 10 failed. Nine were tests of the old layout or of timing, now corrected. The tenth showed that the Add panel hid half of the 2D view while something is carried; it steps aside now. A corrected test then showed that Delete stayed hidden in My designs after a tab was closed; fixed. All ten passed afterwards. After these last changes every test that uses the Add panel, tabs or My designs was run again: 132 passed, 2 skipped.
- `workspaces.spec.ts`: rows of designs per workspace, undo per design, reload, rename, close, list to properties and back, the cut, work that is still running when another design is opened. No WCAG A/AA violations in the three workspaces, light at 1440 px and dark at 1024 px. With a wider font the top bar fits from 1024 px.
- Production build and its preview tests: passed.
- Two independent reviews found 28 problems, among them cut pieces that turned into solid blocks, work that landed in the wrong design and a lost link to the saved file. All are fixed.
- The first run on GitHub (Linux, a wider font) found the bar above the picture cut off at the side; it takes a second row now. 21 related tests pass with Verdana.
- Not done: no cut part was sliced or printed.

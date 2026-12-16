## Changelog

### Workspaces with design tabs, tools left, objects and properties right (W-61)

- Three workspaces at the top: Cookie Cutter, 3D Editor and 3D Splitter. Each has its own row of open designs, as tabs. A tab keeps its design, undo steps, selection, file and view. Tabs can be renamed, closed, and opened in another workspace as well; they come back after a reload (without the older undo steps).
- New and Open use a tab of their own, so they no longer ask about unsaved changes. Closing a tab leaves the design in My designs.
- Tools are on the left. In the 3D Editor the ribbon became a panel of named groups that fold; in Cookie Cutter, Add and Handles joined the tools. The Add panel opens beside the tools and no longer covers the object list.
- The object list moved to the right, with the properties of the chosen object under it in the same column. The header with the name stays in sight. Pointing at a row lights up the part in the 3D view; Enter goes to the properties and Escape back; the line between the two can be dragged.
- Handles and Sketch are pages inside Cookie Cutter and the 3D Editor, not tabs.
- 3D Splitter: a first tool that cuts a part made in Charm Studio in two, straight through, in one of three directions and at an exact place. Put it back together undoes the cut later on, from either piece; until then the picture and size of that cookie stay as they are, because only one piece would change. Project files are schema 18. Opening STL or 3MF files, drawn cuts and joints are not built yet.
- Outlines of joined and cut parts no longer draw every small wall face of a stamp or cutter.

## Test results


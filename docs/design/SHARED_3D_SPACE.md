# One 3D space for the 3D Editor and the 3D Splitter

Decided 2026-12-26 (owner: "make sure all the 3D workspaces share the same UI elements and same object").

**Who owns what.** The 3D Splitter owns the model: the file as it was opened, its colours or picture, and the list of steps that were
done to it. Every split can be made again from these. The 3D Editor has a design of the same name whose parts are made from it: one mesh
part for each part of the split. `apps/web/src/state/sharedModel.ts` joins the two and remembers which part is which, also after a reload.

**When something is copied.** Only when one goes to the other tab, and only when something changed since. Triangles go through a worker, so
the page stays usable. While one works in a tab, there is no second copy that has to be kept up to date.

**From the 3D Editor to the 3D Splitter.**
- Moved, renamed, or parts of a split laid apart: the model stays as it is. New names of parts come along.
- Turned or resized as a whole: nine numbers in the steps (`pose` in the recipe). No triangle is copied and the picture stays sharp.
- Anything else (parts taken away or resized on their own, other colours, exact shapes added): the design is written as a new model file,
  with one colour for each triangle, at most 16 colours, as the 3D Editor has them.
- A GLB, OBJ or STL opened in the 3D Editor: the Splitter gets the file itself. After a reload the file is gone from memory, and the
  design is written as a file as above.

**A split is never lost silently.** When a model that has steps comes back with another shape, the app asks: "Use the changed shape" or
"Keep my split". With the first the changed model is opened as a new one, and the one with the split stays in Your 3D models. With the
second nothing changes, and the question comes again only after the next change.

**Undo.** Each tab has its own steps. What comes from the Splitter is one step in the Editor, so Undo there brings the parts from before
back. A size that comes from the Editor is like a size typed in the Splitter: its steps start there.

**The view.** Both tabs use the same cube, Home, Show all, Flat, six sides, plate and colours, at the same place (`ui/ViewCube.tsx`,
`ui/SixViews.tsx`). The camera goes along with the model. A right drag turns and a middle drag moves in both. A left drag on nothing
turns the model in the Splitter and draws a selection box in the Editor, where several parts can be chosen.

**Cookie Cutter.** It has its own designs. One goes to another tab only when it is asked for.

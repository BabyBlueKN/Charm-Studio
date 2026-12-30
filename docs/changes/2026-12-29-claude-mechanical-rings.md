## Changelog

### 2026-12-29 Mechanical: solid plastic round threads is never lost on the way

- A part that comes back into Edit after a cut in the 3D Splitter keeps the solid plastic round its threads and inserts, also in a saved design and at another size.
- So does a model that is joined with a part that has such a hole, and a part that got a text after its hole.
- On a page with parts of several files it comes along from our own GLB files and from the model in view, whichever way a part is turned. A 3MF file cannot bring it; the page says so in one line.

## Test results

### 2026-12-29 Solid plastic on the way back

- Through the app's own code: a model with a hole goes to the 3D Splitter, is cut in two, and comes back into Edit; the half with the hole has the solid place, the other has none, also after saving and opening.
- Joined with a turned part, made twice as large with Undo, with a text on top, and with damaged entries in a file: the design opens and they are left out.
- On a sheet: from a file, at twice the size and laid on its side, only in the part that has the hole; the line for a file for the slicer.

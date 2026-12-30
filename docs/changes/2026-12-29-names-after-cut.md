## Changelog

### Choose by name works after a cut, on every part

In Click a part, "Or by name" was refused after a first cut ("That is the flat face of a cut") for each part that the cut went through. Every name in the list now takes something: on every part, after Undo, in a kept split that is opened again, and on a part of one color. What cannot be taken off is not in the list. The list also has the other parts: choose one, and its names are there, without a click on the model.

### One slip in a drawn loop costs only itself

A loop that crossed itself once lost Snap to edges all the way round. Now only the stretches that cross do.

### Cut says when a taper has no room

When Cut was pressed before the app had tried the taper, and it had no room, another connector took its place and nothing was cut, without a word. Now it says so, and what to press.

## Test results

### NAMES-AFTER-CUT-1, 2026-12-29

- Two made-up figures cut across and from side to side, four cuts, with their colors and in one color: every name on both parts is taken, on skin and not on the cut face, with a line to cut along. Before, in eight such cuts in one color, each of the 11 parts that had names had at least one that was refused.
- With the tool itself on a figure of one color: a kept split opened again, the other part from the list, one more cut, and Undo, which gives the same names as before it.
- Cut pressed at once where a taper has no room: it is said, nothing is cut, and the second press cuts.
- A loop of 6 mm in a line round a patch of another color: the other half lies within 0.5 mm of the edge.
- Plans of Split it for me do not use either change.

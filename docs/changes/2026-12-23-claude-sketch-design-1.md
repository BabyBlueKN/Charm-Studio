## Changelog

### 2026-12-23 Drawing a shape: nothing gets lost, plain words (W-63, slice 1)

- The drawing window no longer throws a drawing away. A click beside it does nothing; Escape ends the line, then lets go of what is chosen, and closes only when nothing would be lost; Cancel and × ask first.
- Undo and Redo in the window (buttons and the usual keys) for everything in it: lines, sizes, rules, height, the outlines of Blend shapes and Follow a path. A line being drawn goes back corner by corner. In the design the drawing stays one step.
- An open shape says "Not closed yet." in amber, marks its loose ends and offers **Close the shape**.
- The fifteen rule buttons, their list and the helper line are under a closed "More: exact sizes and rules". It is open from the start for a drawing that has typed sizes.
- Plain words in the window and in the properties of a drawn part: Pull it up, Spin it round, How high, Slanted sides, Level, Upright. Word list in FRIENDLY_UI.
- A click on a point with Change only chooses it; before, it could move the point to the pointer.
- Keys pressed while nothing in the window has the focus no longer reach the design behind it.

## Test results

### 2026-12-23 W-63 slice 1 (branch `claude/sketch-design`)

Windows, Chrome. Self-review only.

- Unit: closing open lines (one line, two shapes, small gaps, ends on each other, curves, branches), undo history, and what is said about a drawing.
- Browser, `sketch.spec.ts`: a house with too many Escapes and clicks beside the window, undo while drawing, closing it with the button, one undo step in the design; leaving with and without a drawing; a drawing, a blend and a path made before open and save with the same data; undo returns to the outline where the change was made.
- `advanced.spec.ts`, `snapping.spec.ts`, `tabs.spec.ts` pass with the new words.

NOT TESTED: a screen reader, a tablet, real beginners. Reloading the browser still loses a drawing that is open (slice 4).

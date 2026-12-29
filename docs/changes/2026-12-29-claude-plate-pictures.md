## Changelog

### 2026-12-29 - All plates beside each other

- Print several files: "All plates" shows every plate as a small picture with its colours, time and grams. Drag a part from one plate to another, or move it with the arrow keys (W-83 e)
- The small plates over the 3D view say about how long each takes and how much filament, before the layers are worked out

## Test results

### 2026-12-29 - All plates beside each other (W-83 e)

- Unit tests: one scale for all pictures, taken from the outermost part, never more than the plate; where a part is seen on it.
- Browser test in Chrome (`print-files.spec.ts`): four parts on one plate with its time, grams and three colours; one is dragged to "New plate", a second one from picture to picture; the arrow keys move one there and back and stay with it; Enter chooses it in the list; a plate's name opens that plate alone; nothing covered or cut off, accessibility check clean. It runs with the pull request.
- Not tested: on a touch screen. There a part is moved with "Plate" in the list.

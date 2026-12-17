## Changelog

### 3D Splitter: pegs to join the parts

- “Join the parts with pegs” is a switch. On: every cut with enough room gets one or two square pegs, with a hole in both parts. Off: the parts are as they were cut. It can be changed at any time and is kept with the model.
- The pegs are loose. So the cut faces stay flat and can lie on the plate without supports, and the pegs are printed lying down. Square, so that a part cannot turn.
- Pegs show between the parts when those are moved apart. They are saved with the parts, as one file, lying flat.
- No hole comes nearer than 1.2 mm to the outside or to another hole. Where a peg does not fit, or would keep the parts from going together, Charm says so, with the reason.
- The room around a peg can be set (0.15 mm on each side to begin with). “Save the test piece” gives a small block with six holes, 0.05 to 0.3 mm, and two pegs, to find the best fit on your own printer.
- Not print-tested yet. The sizes are start values from the research.

## Test results

### Pegs (2026-12-17, Windows, Chrome)

- New unit tests (`pegs.test.ts`, 12): two pegs in a wide cut with the gap asked for, measured on the finished parts; one thinner peg in a narrow one; none through a thin wall; crossing cuts and slices with a wall between any two holes; a face against several parts; a slab above the floor; no pegs that keep parts from going together; a part around another; pegs laid flat; the test piece.
- An independent review found holes of neighbouring cuts running into each other, parts locked by their pegs, wrong “no room” answers and a save without pegs while the switch was on. Planning and checking are now one step that knows the holes already made. After that, on 130 random models with 2 to 4 cuts: 1.37 mm or more between any two holes in a part, and nothing taken away but the holes. 573 random necks: no planned peg lost. Round rods: 1.34 mm or more to the outside.
- `model-split.spec.ts`: 16 tests pass, two of them new: switch on, save (holes and pegs measured in the files), test piece, another gap, undo and redo, open again, switch off. No WCAG A/AA violations in light at 1440 px and dark at 1024 px.
- Six private figures, each cut at two heights: pegs in all twelve cuts, every changed part passes the check, 3 to 7 s. Three of them in the app: 6 to 10 s, worked out beside the next cut.
- Before a hole is made, the hole with its wall is compared with the exact parts: all of it has to lie inside them.
- Not done: nothing was sliced or printed, so no fit is confirmed.

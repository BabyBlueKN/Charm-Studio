## Changelog

### Cutting a part again and closing a drawn line

- When you split a face that already has holes, each piece keeps the holes that fit there. The matching part keeps those holes in the same places. If the cut crosses a hole or leaves too little wall, a warning names the part and tells you how to move the cut. Earlier saved cuts keep their original results.
- Closing a line checks the new dots and the curve between them. If the curve runs onto a hidden area, the app tries the dots you drew. If that also fails, it asks you to move a dot or show the area.

## Test results

### A block cut twice and a line near a hidden edge

- On a 120 × 60 × 40 mm block, a second cut 10 mm from the center kept three loose pegs in their original places. Replaying the old separate choices still made six. The checks also covered round pins, pieces of filament, and the positions and pole markings of two pairs of magnets.
- Before the change, closing the line moved all six dots to a hidden edge. Afterward all six stayed visible. A separate check hid the curve between visible dots.
- All 257 tests in 11 files passed, including checks for locked parts. A final run of nine focused tests also passed. The volume of the matching part stayed the same to four decimal places in cubic millimeters. A cut through a hole and one leaving too little wall both left out the affected hole. Undo, Redo, and reopening kept the expected positions. The warning named the part.
- These were checks on the computer. No physical fit test was made.
- Pointer speed is unchanged. Moving the end of a line can change which paths are possible and how the app ranks them. Reusing the earlier search would require checking which distances and paths changed, then comparing every point with a fresh search on at least 50 random lines, including close parallel grooves and ties.

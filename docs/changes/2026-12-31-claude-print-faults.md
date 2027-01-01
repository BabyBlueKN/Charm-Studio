## Changelog

### Fixed
- Print several files: the nozzle is always shown, beside the printer's name and in a Printer group with the nozzle and the plate, where it can be changed. When it is another than 0.4 mm and only left from an earlier print, a line at the top says so, with Use 0.4 mm and Keep.
- The check "Starts in the air" and Position for me also name wide pieces that join the rest within 1 mm of height, such as the six petals of a bowl. Before, a piece had to grow alone for 1 mm to be named. What joins within half a millimeter may still be missed.
- Position for me is also there for parts of several files and for a design that is open in Edit, with one Undo, which goes back to how the parts lay before the first press and gives places set by hand back. It lays parts by its own rule, which counts what may fall over.
- Print several files: our own smooth support can be ticked for each part, with its grams and minutes. It is never made there by itself. A design that is open in Edit is taken to that page with one press, as its own page has no support of ours yet; what was chosen for it there stays until the design is changed.

## Test results

### Several files: nozzle, pieces in the air, Position for me and our support
- 2026-12-31, claude/print-faults, on made-up shapes (a bowl with six petals that join after 0.5 to 0.9 mm, a board on its narrow end): before, petals that joined after 0.5 or 0.7 mm were not named at all; now all six are. Of 70 different parts of real plates only one is newly named, and it is the same one with a limit of 4, 6 or 8 mm² of width.
- With our support ticked for the bowl nothing begins in the air any more. The saved file has the 0.4 mm nozzle that was chosen, the slicer's support off for each part, and our support as a body of its own.
- No print has shown any of this yet. A thin bowl that is stood on its edge is still only named as one that may fall over: what would hold it there is not part of this change.

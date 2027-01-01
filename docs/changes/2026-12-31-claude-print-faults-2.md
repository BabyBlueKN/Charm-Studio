## Changelog

### Fixed
- Print: one part may have its own layer height. When a part is chosen under "How each part prints" and the layers are Even, a row "Its layers" sets the height for that part alone. Parts of one color with the same height stay one object, others become an object by themselves. Where parts share a prime tower, or with a support filament for the top layers, all keep the even layers, and the page says so.
- Print: a model without any colors can be printed after Split. It prints in one filament. Before, the page said that the model has no colors. A model whose picture is missing or cannot be read is still named as such.
- Print several files: a design that is taken to this list from its own page brings its printer, nozzle and plate along when the list is empty. When the list already has parts, a line says what differs.
- A file that is saved for printing no longer has the name of a file that was opened during the same visit: "Lamp.3mf" is saved as "Lamp, to print.3mf".
- Print several files: a line says when the print settings and the painted support of an added file are not used there, and what to do to print with them.
- Print several files: parts of one file that have the same name but another size have the size behind the name. A part that is not ticked is called "not printed" instead of "printed already".
- Opening a 3D file: the line about repaired parts says which ones. A part that only had triangles without any area is no longer called repaired: these go by themselves.

## Test results

### Own layer heights, models without colors, and names in Print
- 2026-12-31, claude/print-faults-2, on made-up shapes: ten new or changed tests fail without these changes and pass with them. Nine print files that none of this should touch are the same byte for byte as before.
- Four made-up blocks of one color with layers of 0.08, 0.12, 0.2 and 0.12 mm on an A1 plate, sliced with Bambu Studio from the command line: three objects, each with its own height in the sliced file. Before, it was one object with 0.2 mm everywhere. The time from the slicer is 1 h 13 min, our estimate 1 h 15 min.
- Sliced, not printed.

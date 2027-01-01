## Changelog

### 2027-01-01: From opening a figure to saving the print file

- Unused points no longer change the size of a new figure. Older splits keep their saved scale and cuts. Saved designs keep their coordinates.
- "Painted like the model" keeps the other figure on the plates in its own colors.
- A copy marked not to print in a 3MF opens hidden. The page says how many copies were left out of printing.
- The Print list says when a checked part is hidden in the view and will still print.
- Smoothing reports an upper bound for movement across whole triangles. It can run high, especially when many faces change.

## Test results

### 2027-01-01: Figure import, print choices and smoothing

- Nine checks failed on the original code. After the fixes, 370 tests in 15 files passed with three workers. Typecheck and lint on the changed files passed. The full spelling check flagged four words in an unrelated, ignored test.
- A 20 mm box with an unused point at 80 mm reached 100 mm and cut into 10 and 90 mm. After saving and reopening a cut, the old split kept its 25 mm surface and the new one kept 100 mm. Version 6 records sizing by the surface for affected OBJ files. Point colors, picture coordinates and face order matched the clean input.
- The multiple-file export measured 100 mm after reopening the 3MF. A separate 3MF had two painted parts and two more in their own filament slots. Both 0 and false hid a copy without printer settings. Only a checked hidden part got the print reminder.
- Before the fix the report said 1.25 mm where an edge midpoint moved 1.355983 mm. The new bound covered it. On a 500,000 triangle grid with a 10 mm radius change, median measurement time over five runs was 12.3 ms with the same triangles and 456 ms with one diagonal flipped. The old check took 1.70 seconds in one run. These times exclude smoothing itself.
- Generated shapes only. No browser walkthrough, native slicer check or physical print.

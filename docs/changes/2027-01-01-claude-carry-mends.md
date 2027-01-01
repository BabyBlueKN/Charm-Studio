## Changelog

### 2027-01-01: From opening a figure to saving the print file

- Unused points no longer change the size of a new figure. Older splits keep their saved scale and cuts. Saved designs keep their coordinates.
- "Painted like the model" keeps the other figure on the plates in its own colors.
- A copy marked not to print in a 3MF opens hidden. The page says how many copies were left out of printing.
- The Print list says when a checked part is hidden in the view and will still print.
- The H3C save check includes filaments that only a waiting figure uses.
- Taking a kept split restores its tilted foot from the recipe when the browser has no saved print choices.
- When printing one object at a time, the Print page shows the waiting figure's filament even if a different roll was selected for support contact.
- Smoothing checks both surfaces before refining the movement bound. It keeps an upper bound across whole triangles even when it reaches the work limit.

## Test results

### 2027-01-01: Figure import, print choices and smoothing

- Nine checks failed on the original code. After the fixes, 370 tests in 15 files passed with three workers. Typecheck and lint on the changed files passed. The full spelling check flagged four words in an unrelated, ignored test.
- A 20 mm box with an unused point at 80 mm reached 100 mm and cut into 10 and 90 mm. After saving and reopening a cut, the old split kept its 25 mm surface and the new one kept 100 mm. Version 6 records sizing by the surface for affected OBJ files. Point colors, picture coordinates and face order matched the clean input.
- The multiple-file export measured 100 mm after reopening the 3MF. A separate 3MF had two painted parts and two more in their own filament slots. Both 0 and false hid a copy without printer settings. Only a checked hidden part got the print reminder.
- Before the fix the report said 1.25 mm where an edge midpoint moved 1.355983 mm. The new bound covered it. On a 500,000 triangle grid with a 10 mm radius change, median measurement time over five runs was 12.3 ms with the same triangles and 456 ms with one diagonal flipped. The old check took 1.70 seconds in one run. These times exclude smoothing itself.
- Generated shapes only. No browser walkthrough, native slicer check or physical print.

### 2027-01-01: Four fixes from review

- Before the fixes, the H3C save check failed while reading the third filament, versions 5 and 6 lost the tilted foot, and the Print lookup returned PETG for a waiting PLA roll. All 42 tests in seven web files passed after the fixes. The H3C test built a 3MF with three filament entries using the export code in the test process.
- Each smoothing test used 24 spots of radius 3 mm and checked 15 points per triangle in both directions. On a ball of radius 20 mm, the sample reached 0.02369 mm and the bound fell from 0.78352 to 0.07369 mm. On a 40 by 30 by 20 mm box expanded with a ball of radius 4 mm, the sample reached 0.58290 mm and the bound fell from 28.33501 to 0.63288 mm. The review did not specify the box dimensions. Both tests require the bound to cover the sample and stay within 0.05 mm of it. Other meshes may have more excess at the work limit.
- On a 500,000 triangle grid with a change of radius 10 mm, median measurement time over five runs was 15.3 ms with the same triangles and 188.1 ms with one diagonal flipped. These times exclude smoothing.
- All 18 mesh repair tests passed, including the original edge midpoint check. Typecheck and lint on the changed code passed. Self-review only. The full suite, browser, native slicer and physical prints were not checked in this review pass.

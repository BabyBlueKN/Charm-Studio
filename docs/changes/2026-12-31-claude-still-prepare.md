## Changelog

### Color lines and grams left

Prepare now keeps the requested limit when it smooths a color line on large triangles. The filament list and the print counter now use the same roll weights as the print plan. If a row says more is left than the rolls can hold, the list still shows the entry and its warning. When a print uses that row, the count starts at the most the rolls can hold. Undo brings the entry back.

## Test results

### A stepped line and two roll counts

On a 100 mm plate with 0.5 mm squares, a color line moved 0.267 mm with a 0.2 mm limit. The test now checks both ends and the middle of each edge against the other line in both directions, within 0.001 mm of the limit. The plate kept its volume.

Two 1 kg rolls showed 2.9 kg in the list total. They now show 2 kg. On a 250 g roll entered as 900 g, a 200 g print left 700 g. It now leaves 50 g, reports 200 g used and restores the 900 g entry on undo.

One local run on a two-color ring with 600,000 triangles took 3.96 s to check the mesh, 10.85 s to inspect it, 7.43 s to clean up colors and 17.46 s to simplify it. Other tests ran at the same time. No speed change was made.

All 290 tests in 15 files passed. The 19 small detail tests passed again after the border check was extended. Lint on the changed code and the project typecheck passed. No browser, slicer or printer tests were run.

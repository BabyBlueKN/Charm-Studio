## Changelog

### Added
- Print several files: one button, "Fewest plates and filament changes". It puts all parts of a filament on a plate together, prints the lowest first and the tallest last, and prints shades of different files that look alike in one filament. Plates, changes, time and filament are shown before and after, one Undo takes all of it back, and small parts are offered for the finer nozzle.
- Saved designs in the list bring along the walls, solid layers, filling pattern, brim, joined foot and smoothing of their parts, and the filaments they were made for. One press prints a part as the others.

### Changed
- Print several files: when a design had support switched on, the list says that it is off here until it is turned on.
- A saved design in the list names the settings that stay behind because they are one choice for all parts there, such as the layer height and where each layer starts.

### Fixed
- Parts of a saved design keep their solid plastic round metal inserts and printed threads when they are printed from the list of several files.

## Test results

### 2026-12-31 - Several files: sliced for real, settings of a design, fewest plates (W-83)
- Sliced with the installed Bambu Studio from the command line, not printed: three made-up files with four parts in four filaments, opened, chosen and saved in the page, for A1 and X2D (`tools/bambu/files-check.ts`). In the G-code of all four files the parts are printed one after another in the order the page says, layers of the dome go from 0.20 to 0.08 mm and are at most 0.001 mm off the list in the file, the other parts keep even layers, the filling is about three times as dense in the place chosen for it, and finished parts stand at least 74 mm (A1, needs 73) and 61 mm (X2D, needs 60) from what is printed after them. Two of the files are after one press on the button. Estimate of the page and time of the slicer: about 1 h 20 min and 80 min on A1, about 1 h and 60 min on X2D.
- Unit tests: 63 passed in the nine files that belong to it (settings of a part, designs, the list, the button, alike shades, costs, the export worker). The whole suite runs with the pull request.
- Chrome, made-up blocks only: 14 tests of printing several files, one of them new. Pictures were looked at at 1440, 1024 and 768 px, light and dark.
- Solid plastic round an insert: two new unit tests, and in Chrome the saved file of a design with a hole for an insert holds it. All 14 tests of several files and the splitter test of an eye and a patch passed.

## Changelog

### Added
- Print several files: layer height, filling, a height range of either, and the print order can be chosen here too, for all parts or for one, right at its name in the list. The parts show their layers or their filling in colors, and the page says what it takes before and after.
- Print several files: saved designs can be added with "My designs", several at once by their pictures, or as a `.wcad` file. They are not opened or changed. Their shapes keep their names, colors, size, and what was chosen for their layers and filling. Cookie parts stay on their own page with the tested settings.
- Files can be dropped on the empty Print page.

### Changed
- "Print files from this computer" opens the window for files at once.
- Parts of several files with the same name are shown with the name of their file. The way "By figure" is now called "By file".

### Fixed
- The list of parts does not jump any more when the time for finer layers becomes known, so a part that is being dragged to a plate is not lost.

## Test results

### 2026-12-31 - Several files: how each part prints, and saved designs (W-83)
- Unit tests: 520 passed in 70 files (Print, printing, the export worker, own settings).
- Chrome, made-up blocks only: 57 tests of Print, saved designs, and reading files. New are three: one press and dropping on the empty page; layers and filling of one part or of all, with the print order, in the page and in the saved file; saved designs beside a file, with names, colors, size, and what is left out.
- Pictures were looked at at 1440 and 1024 px, light and dark. Nothing was sliced and nothing was printed.

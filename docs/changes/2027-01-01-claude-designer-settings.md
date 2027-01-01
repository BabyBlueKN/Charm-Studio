## Changelog

### Added
- Print, "Parts to print": a 3MF file from a slicer prints as its designer set it. Layers, walls, filling, brim, seam, smooth tops, and support with its kind, its slope and its gap come along for each part. One check box on the file, "Print as its designer set it", turns that off. Support that only the file asked for comes to no part of another file. What the list has no place for is named: painted support, layer heights that follow the shape, settings for some heights, brim ears, pauses.

### Changed
- Parts of a saved design take their seam and their kind of support along into the list.
- Plates by color with many objects are worked out much faster, with the same result.

## Test results

### The settings of a file in the list of parts
- 2027-01-01, claude/designer-settings: `fileHow.test.ts` (4 tests), six tests in `sheet.test.ts` (support of one file never comes to another's parts, support that a person turns on comes to all, and what was chosen by hand for a part stays when the box is unticked).
- A downloaded file of 24 objects on four plates: every setting of its parts that the list knows arrives in the saved file. Its plates took 176 s to work out, and take 17 s now; the saved file is the same.
- Looked at in the app with a made-up file of three parts.
- Not printed.

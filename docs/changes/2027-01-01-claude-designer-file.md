## Changelog

### Fixed
- Print, "Parts to print": a 3MF from a slicer whose parts have holes cut by helper shapes ("negative parts"), as for loose connectors, keeps those holes. Before, the helper shapes were left out and the parts came out solid, so a connector had no place. If a part is not closed, its hole cannot be cut, and the list says so with the name of the part.

## Test results

### Holes of helper shapes in the list of parts
- 2027-01-01, claude/designer-file: `cutOuts.test.ts`, 6 tests with a made-up file of boxes: the volume taken out is right to 0.01 mm3, also in a mirrored object; colors and painted support stay on the faces that are left; other objects stay as they are.
- A downloaded file with four such holes in two parts of 69,000 and 104,000 triangles: cut in 0.9 s.
- Not printed.

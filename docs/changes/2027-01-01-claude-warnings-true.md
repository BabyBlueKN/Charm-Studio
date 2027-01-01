## Changelog

### Fixed

- Print: four warnings that spoke without need are quiet. Before saving, the straight top of a window up to 25 mm wide. After slicing, a rough underside of less than 1 mm² on a whole part, a part on a wide foot that was said to be knocked over because of a crumb beside it, and a piece that begins one layer above the plate and is one with a large part right after.

## Test results

### 2027-01-01, claude/warnings-true

- Ten everyday shapes and the plates of five figures, sliced in Bambu Studio for the A1 in layers of 0.2 mm with our own support. Every warning was looked up in its slice. Nothing was printed.
- A window 20 mm wide: each line of its top rests on the wall at both ends, so `hangDefaults.bridgeMm` is now 25 mm (was 10), as the check of the sliced layers has it. 30 mm is still named.
- New sizes in `lookDefaults`: `roughLeastMm2` 1 mm², `crumbMm` 1 mm, `lowMm` 1 mm. Parts with a small foot, pieces that begin higher up and larger rough places are named as before.
- The four new tests fail without the change.

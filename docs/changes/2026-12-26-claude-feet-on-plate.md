## Changelog

### 2026-12-26 · Feet of supports stand on the plate

- An object whose support reaches lower than its main part was written into the Bambu Studio project too low, by that difference. Bambu Studio then reported "laid over the boundary of plate or exceeds the height limit", or cut the feet off when slicing. The lowest printed part now stands on the plate, and the rest is lifted with it.

## Test results

### 2026-12-26 · Feet of supports stand on the plate

- A made-up part with a support foot 0.8 mm below it: before the change the foot was written from -0.8 to -0.2 mm, now from 0 to 0.6 mm with the part above it. A piece that is not printed does not lift the object.
- 144 tests of the Bambu Studio export passed, with type check and lint. Two real projects made with the changed code slice without warnings, and every printed piece in them stands on the plate. Not opened in the Bambu Studio window, not printed.

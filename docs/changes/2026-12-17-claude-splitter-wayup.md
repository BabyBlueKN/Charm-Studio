## Changelog

### 3D Splitter: parts on the plate

- “On the plate” finds for each part the way up that needs least support, and saves the files already turned like that. A part is only turned when that saves something, and you can leave single parts as they stand.
- It says about how much support is needed before and after, and warns when the hollow inside of a part would need support that cannot be taken out.
- Choose your printer: a part that is too big for it is named. “Show on the plate” lays all parts out on the plates of that printer.

## Test results

### The best way up (2026-12-17, Windows, Chrome)

- `wayUp.test.ts`: the space under a table top within 4 % of the exact value; slopes of 45° need none, of 55° do; a table is turned over, also from askew; what would save little stays; nothing is mirrored.
- `plates.test.ts`: parts lie clear of each other and within the plate; too big ones are marked.
- `model-split.spec.ts`: two new tests (light 1440 px, dark 1024 px): turned, left, cut in two, shown on the plate, saved files checked for how they lie, kept after a reload, too big for the printer. All 26 tests of the file pass.
- A private figure cut into three: the lowest piece is turned over and needs about 3.4 cm³ of support instead of 17 (measured with a limit of 40°). 0.5 to 2 s for each piece, up to 5 s for a figure of a million triangles.
- Full unit run: two cookie cutter tests ran out of time under load, as before; they are untouched here.
- Not done: the numbers were not compared with a slicer, and nothing was printed.

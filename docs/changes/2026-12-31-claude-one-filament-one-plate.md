## Changelog

### Changed
- Print: with one filament, a part with its own layer height no longer takes a further plate because of the print head. The parts then go up together, layer by layer, each with its own layers. Where one after another fits on as few plates, where an order was chosen, and with several filaments, nothing changes. Under "Print order" the page then says "all together, so that they stay on fewer plates".

## Test results

### One filament, one plate
- 2026-12-31, claude/one-filament-one-plate: `onePlate.test.ts` with made-up blocks on an A1. Two blocks (150 x 150 x 60 and 60 mm) and nine parts, one of them with 0.12 mm layers: one plate in place of two, and the file has each object with its own layers.
- Two blocks with brims 8 mm wide were sliced: the brims meet between the parts and do not lie on each other.
- 2027-01-01, on main with the print fixes of batch 45 (claude/one-filament-plates): 55 made-up jobs for the A1, the A1 mini and the X2D were built with and without the change. 49 have the same content in every file; the other six have parts with settings of their own in one filament, and each takes one plate in place of two.
- On the page with two blocks and one filament: one plate, the small block keeps its 0.12 mm layers in the saved file, and "Print order" says why they go up together.
- Sliced, not printed.

## Changelog

### Changed
- Print: with one filament, a part with its own layer height no longer takes a further plate because of the print head. The parts then go up together, layer by layer, each with its own layers. Where one after another fits on as few plates, where an order was chosen, and with several filaments, nothing changes. Under "Print order" the page then says "all together, so that they stay on fewer plates".

## Test results

### One filament, one plate
- 2026-12-31, claude/one-filament-one-plate: `onePlate.test.ts` with made-up blocks on an A1. Two blocks (150 x 150 x 60 and 60 mm) and nine parts, one of them with 0.12 mm layers: one plate in place of two, and the file has each object with its own layers.
- Two blocks with brims 8 mm wide were sliced: the brims meet between the parts and do not lie on each other.
- Sliced, not printed.

## Changelog

### Print: every colour is one object, on few and full plates

- With one colour for each part, all parts of a filament are one object, and one colour is printed after another: the lowest first, the tallest last. Parts are turned and set side by side so that as few plates as possible are needed, within the room that the head, rod and lid of the printer need.
- New under "Parts to print": untick a part that is printed already and the plates are made again without it; loose pegs are printed only when ticked; the parts of another figure can share the plates, and a colour that both have is one object.
- Parts lie on a flat side first. A large hollow part, such as hair, lies with its hollow side down, or upside down on a top that was cut flat when it needs no support that way, and low enough for the print head to pass where that costs little more. This holds for new splits and for a split whose parts were never laid; one that was saved with its parts laid comes out as before.
- After "Split it for me" the support is that of Bambu Studio, in the filament of the part. Holders of our own are made only when chosen.
- Parts of 15 mm or less get a file of their own for the 0.2 mm nozzle without being asked, where there are others too. Their brim touches them and their first layer is not drawn in.

## Test results

### Plates by colour, 2026-12-28

- `packages/bambu3mf/test/byColour.test.ts` (21 tests, one or more for each rule), `packages/mesh/test/flatWay.test.ts`, `apps/web/src/printing/printedAlready.test.ts`, `apps/web/src/export/figureSet.test.ts`. Browser: `apps/web/e2e/print-by-colour.spec.ts`.
- Not tested in print.

## Changelog

### 2026-12-22 - A purge piece for each part when parts are printed one after another (CX-52)

- **Save for Bambu Studio in the 3D Splitter asks for the print order of painted parts** (owner, 2026-12-22): all parts together, as before; one part on each plate, each with its own prime tower; or one part after another. The choice is kept in this browser.
- **One part after another**: Bambu Studio makes no prime tower then, so each part with several filaments gets a purge piece in the same object: a column with a place for every filament, as high as the last change, only in filaments the part uses on that layer. Three sizes: 45 mm³ of each filament after a change, which is what the prime tower takes, or 25 or 12. The app says how many grams go to waste.
- The piece stands where Bambu Studio prints it first after every change: further from the part than the part's own areas are from each other, and fully behind the part where that is one area. A flat painted face keeps its colour in the piece through the solid layers below it, as Bambu Studio does in the part. The rule and how it was checked: [BAMBU_COMPATIBILITY](../BAMBU_COMPATIBILITY.md).
- Parts are laid out with the room the print head needs, from the printer's own settings: at least 73 mm between parts on the A1, and only one part higher than 25 mm in a row, printed last. So fewer parts fit on a plate.
- Parts in one colour are on plates of their own colour, as before, and need no piece. A part that ends up alone on its plate keeps Bambu Studio's prime tower, which wastes less.
- Known: this uses more filament and time than one part on each plate, and nearly twice that of all parts together. The part and its piece are one object in Bambu Studio; taken apart there, the piece no longer helps. Sliced only: that the colours come out clean, and that a tall piece stands, is NOT TESTED in print.
- An exported object can hold several parts with settings of their own (`ObjectInput.extra`), and a plate its own print order.

## Test results

### 2026-12-22 · Purge pieces on two real figures · Bambu Studio's command line, A1, 0.4 mm nozzle, 0.2 mm layers, five colours · Windows

- Two of the owner's figures, split in Chrome into 12 and 11 parts, saved in each print order and sliced; `tools/bambu/purge-check.ts` reads what is printed first after every change of filament.
- One part after another, normal piece: 3,795 changes. First plastic into the purge piece (or the tower, for two parts alone on their plates) 3,785 times, into support 6 times, into the part 4 times. Median before the part 42 to 58 mm³ a plate.
- One part on each plate: 3,128 changes, always the prime tower first, median 39 to 59 mm³ on plates with more than one change.
- Filament and time in all: figure one 947 g and 63.6 h on 6 plates, against 776 g and 58.7 h on 13 plates with one part each; figure two 945 g and 59.6 h on 8 plates, against 675 g and 46.7 h on 12. All parts together, layer by layer: 516 g and 34.7 h, and 564 g and 38.5 h, since the parts share their changes.
- What the figures showed and plain shapes did not: a piece beside a part that is one area was printed second (43 of 530 changes on one plate); a gap in the piece did the same (94 of 935); painted tops had no place in the piece in the layers below them. All three are corrected and covered by `purge.test.ts`, the last one by slicing only.
- Not printed: how clean the colours are, and whether a tall piece stays standing, is NOT TESTED.
- Unit tests of `packages/bambu3mf`, `packages/defaults` and `plates.test.ts`: 49 passed. Chrome: the new test and the saving test, see the pull request. Full suites run in CI.

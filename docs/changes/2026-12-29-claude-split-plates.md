## Changelog

### 2026-12-29 - Parts of one split model moved between its plates (W-83 f)

- The Print page shows all plates of one split model beside each other, as it does for several files, with what each takes.
- A part that is dragged to another plate, or moved there with the arrow keys, stays there. The others on that plate are laid round it: as they lie while there is room, else packed anew, else the smallest that is enough goes to another plate, and the page says which. Plates that nobody touched stay as they are.
- A plate can be held: nothing on it moves any more. "Back to the app's plates" undoes everything that was moved or held.
- After every move the room for the print head is checked again, and the page says so. Two parts that are in each other's way are named, and nothing is saved like that.
- It is the same in the picture, the figures and the file, also where the small parts have a file of their own for a finer nozzle. A new cut forgets the places of the parts it makes anew, and each kept split has its own.
- Several files: a file is saved although a part had no room on the plate it was sent to and got another one, as the page says.
- Not for painted parts, for figures that are printed together, and over two printers: there the app lays the plates.

## Test results

### 2026-12-29 - Parts of one split model moved between its plates (W-83 f)

- `packages/bambu3mf/test/handPlates.test.ts` (new): a moved part stays, untouched plates stay to a thousandth of a millimetre, a plate is packed anew where that is enough, the smallest one leaves where it is not, of two tall ones in a row one leaves, a held plate does not move, and a part that has no room is told.
- `printing/handPlaces.test.ts`, `print/useHandPlates.test.ts` (new) and `print/oneJob.test.ts`: what is kept, per file, by part and with the loose pegs.
- `e2e/print-hand-plates.spec.ts` (new): by mouse and by keys, the saved file, holding and going back.
- Nothing was printed. The room for the print head is the one of the printer profiles.

## Changelog

### 2026-12-27: The layers of the support that touch the part, in another material

- **Contact layers** on the Print page: with a roll of PETG in the Inventory, the support of Bambu Studio under a PLA part can touch it in PETG (or in PLA under a PETG part). No gap, closed lines, three layers laid crosswise in turn; the rest of the support and the first layer stay in the filament of the part. Off until chosen. Not yet proven by a print.
- On an X2D the second nozzle prints it where the part leaves that nozzle free. "What goes where" lists the roll.
- **Never without a gap in the same material:** a file we make gets the gap of its profile back, whoever set it to 0. A file that was opened keeps the settings of its maker until a material is changed: a part or a filament given another one, or the contact filament taken away. Then the gap is put back under the parts concerned, and that is said. The design remembers the materials for this (`fromFile.types`, `filePrint.types`, both optional); for designs saved before, only a filament that is gone or one of the part's own material can be seen.
- **Rinse inside the parts** is off on plates where different materials share a nozzle, since a mix of them makes a part weak; the switch says so.
- **Layers follow the shape** stays off only on plates with contact layers, and the switch says so.
- The roll counts among the filaments of the print, with its grams once the layers are worked out, and is used only as long as it is in the Inventory. Sliced figures go when the contact is switched on or off.
- For a split model; not while parts print one after another. A design has no such choice yet.

## Test results

### 2026-12-27: The layers of the support that touch the part, in another material

- **Sliced** with Bambu Studio 02.09.02.65: a made-up table on one leg, 40 by 30 by 20 mm, white PLA Basic with PETG HF. No warning. The contact is the three layers right under the part, with no gap, in PETG; the support below and the first layer in PLA. In one colour on an A1: 4 changes, 8.1 to 15.1 g and 34 to 46 min; on an X2D nothing flushed, 8.0 to 14.3 g and 27 to 36 min. In two colours on an A1: 1 to 4 changes, 10.1 to 15.2 g, 39 to 46 min. About 3.3 g of each is the prime tower.
- `packages/bambu3mf/test/touchFilament.test.ts`: the settings in the saved file, materials that are refused, and a gap of 0 with the same material asked for in five ways, none of which reaches the file; the rinse on plates with and without it; its place in the needs; layers that follow the shape beside it. `apps/web/src/printing/contactFile.test.ts`: a saved file opened again, untouched and changed in four ways, also as an older design. `apps/web/e2e/print-contact.spec.ts`: offered only with such a roll, in the lists and in the file, on an A1 and an X2D; old figures go, and a roll taken off the list is not used.
- **Rinse:** the same table in two colours with PETG contact on an A1, sliced. Our file is flushed exactly like one with the switch off (12.0 g); left on, 0.5 g of the mix would go into the part.
- **Not tested:** a print. On an A1 both materials go through one nozzle, and the slicer flushes by colour alone, here 0.13 g for each change: whether that is enough to keep PETG out of the part is open.

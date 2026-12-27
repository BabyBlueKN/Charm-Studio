## Changelog

### 2026-12-27: The layers of the support that touch the part, in another material

- **Contact layers** on the Print page: with a roll of PETG in the Inventory, the support of Bambu Studio under a PLA part can touch it in PETG (or in PLA under a PETG part). No gap, closed lines, three layers laid crosswise in turn; the rest of the support and the first layer stay in the filament of the part. Off until chosen. Not yet proven by a print.
- On an X2D the second nozzle prints it where the part leaves that nozzle free. "What goes where" lists the roll.
- **Never without a gap in the same material:** a file we make gets the gap of its profile back, whoever set it to 0. A file that was opened keeps the settings of its maker until a material is changed: a part, a filament, a range of heights or a modifier given another one, support switched on or changed here, or the contact filament taken away. Then the gap is put back under the parts concerned, and that is said. The design remembers the materials for this (`fromFile.types`, `filePrint.types`, both optional); for designs saved before, only a filament that is gone or one of the part's own material can be seen.
- **Rinse inside the parts** is off on plates where different materials share a nozzle, since a mix of them makes a part weak; the switch says so.
- **An opened file with rinsing on** where different materials share a nozzle keeps it until something is changed, and the switch shows it as on, with the reason why it is a risk. After a change of material or of the switch it is off, in the file as on the page.
- **File format: schema 30**, only for designs from an opened file that remember its materials. Others are still written as 28 or 29 and open in the version before.
- **Layers follow the shape** stays off only on plates with contact layers, and the switch says so.
- The roll counts among the filaments of the print, with its grams once the layers are worked out, and is used only as long as it is in the Inventory. Sliced figures go when the contact is switched on or off.
- **A figure saved for two printers** waits in the Inventory once for each, with the printer's name, and both count towards the filament that is planned. Before, the second file took the place of the first. Saving again for a printer replaces only that printer's entry. Entries from before stay as they were; print or remove them by hand.
- For a split model; not while parts print one after another. A design has no such choice yet.

## Test results

### 2026-12-27: The layers of the support that touch the part, in another material

- **Sliced** with Bambu Studio 02.09.02.65: a made-up table on one leg, 40 by 30 by 20 mm, white PLA Basic with PETG HF. No warning. The contact is the three layers right under the part, with no gap, in PETG; the support below and the first layer in PLA. In one colour on an A1: 4 changes, 8.1 to 15.1 g and 34 to 46 min; on an X2D nothing flushed, 8.0 to 14.3 g and 27 to 36 min. In two colours on an A1: 1 to 4 changes, 10.1 to 15.2 g, 39 to 46 min. About 3.3 g of each is the prime tower.
- `packages/bambu3mf/test/touchFilament.test.ts`: the settings in the saved file, materials that are refused, and a gap of 0 with the same material asked for in five ways, none of which reaches the file; the rinse on plates with and without it; its place in the needs; layers that follow the shape beside it. `apps/web/src/printing/contactFile.test.ts`: a saved file opened again, untouched and changed in four ways, also as an older design. `apps/web/e2e/print-contact.spec.ts`: offered only with such a roll, in the lists and in the file, on an A1 and an X2D; old figures go, and a roll taken off the list is not used.
- **Every way a material comes to a part** (its filament, paint, a range of heights, a modifier, walls, filling, a filament that goes on from a height, the contact and the rest of the support) is changed by itself, and 60 designs are changed at random in one to four steps. The saved files are read back: none has support without a gap against its own material. `packages/document/src/fromFile.test.ts`: schema 30, designs of 28 and 29 opened and written back unchanged.
- `apps/web/src/inventory/waiting.test.ts`: a figure saved for the A1 and the X2D, the A1 again, and an entry from before; `apps/web/e2e/print-where.spec.ts` counts both on the page after "Save both files".
- **Rinse:** the same table in two colours with PETG contact on an A1, sliced. Our file is flushed exactly like one with the switch off (12.0 g); left on, 0.5 g of the mix would go into the part.
- **Not tested:** a print. On an A1 both materials go through one nozzle, and the slicer flushes by colour alone, here 0.13 g for each change: whether that is enough to keep PETG out of the part is open.

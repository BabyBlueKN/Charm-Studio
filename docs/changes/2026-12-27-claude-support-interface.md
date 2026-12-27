## Changelog

### 2026-12-27: The layers of the support that touch the part, in another material

- **Contact layers** on the Print page: with a roll of PETG in the Inventory, the support of Bambu Studio under a PLA part can touch it in PETG (or in PLA under a PETG part). No gap, closed lines, three layers laid crosswise in turn; the rest of the support and the first layer stay in the filament of the part. Off until chosen. Not yet proven by a print.
- On an X2D the second nozzle prints it where the part leaves that nozzle free. "What goes where" lists the roll.
- **Never without a gap in the same material:** a file we make gets the gap of its profile back, whoever set it to 0. A file that was opened keeps the settings of its maker.
- For a split model; not while parts print one after another. A design has no such choice yet.

## Test results

### 2026-12-27: The layers of the support that touch the part, in another material

- **Sliced** with Bambu Studio 02.09.02.65: a made-up table on one leg, 40 by 30 by 20 mm, white PLA Basic with PETG HF. No warning. The contact is the three layers right under the part, with no gap, in PETG; the support below and the first layer in PLA. In one colour on an A1: 4 changes, 8.1 to 15.1 g and 34 to 46 min; on an X2D nothing flushed, 8.0 to 14.3 g and 27 to 36 min. In two colours on an A1: 1 to 4 changes, 10.1 to 15.2 g, 39 to 46 min. About 3.3 g of each is the prime tower.
- `packages/bambu3mf/test/touchFilament.test.ts`: the settings in the saved file, materials that are refused, and a gap of 0 with the same material asked for in five ways, none of which reaches the file. `apps/web/e2e/print-contact.spec.ts`: offered only with such a roll, in the lists and in the file, on an A1 and an X2D.
- **Not tested:** a print. On an A1 both materials go through one nozzle, and the slicer flushes by colour alone, here 0.13 g for each change: whether that is enough to keep PETG out of the part is open.

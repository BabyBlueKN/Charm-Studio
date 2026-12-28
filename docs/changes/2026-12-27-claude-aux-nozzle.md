## Changelog

### Print: the auxiliary nozzle prints no part unless you choose it

- On a printer whose second nozzle is fed from a roll outside (X2D), "Auxiliary nozzle" now offers "Only support contact" and "Also for parts". The first is the usual one: all colours of the parts come from the AMS, and the roll outside prints only the layers of the support that a part lies on. With the second it still prints no part of 15 mm or less and no thin stripes. The choice is remembered for each printer, and sharing over two printers follows it.
- Painted parts whose colours do not fit into the printer at once are put on more plates by themselves, and the page says why. Before, they stayed on one plate with more colours than there are slots.
- "Tiny parts in their own file, 0.2 mm nozzle": where a figure has parts of 15 mm or less beside larger ones and the printer has that nozzle, saving makes two files. The tiny parts print together, layer by layer, with one prime tower, and never from the auxiliary nozzle, whatever is chosen for it. Both files wait to be printed by their own names.
- What the contact layers cost is also shown under the sliced plates when a figure is shared over two printers or has a file of tiny parts.

### Print: how a figure stood on its plate is kept for learning

- When a figure is saved, the app keeps on this device how well its weakest part stands on the plate, whether that has a brim, and whether the app had warned. What you answer about the print afterwards then says something about the plate. The warning itself is not changed by it: it goes by height against width since the last print, while learning measures the first layer against the height, so the two cannot be joined yet.

## Test results

### The auxiliary nozzle and the file of tiny parts, 2026-12-27

- Unit tests read the nozzle of each filament from the made file, with and without a contact filament, for painted, plain and small parts, and count the colours of each plate when they do not fit at once. The browser tests compare the table on the page with the saved file for both choices, and open both files of a figure with a tiny part. That the cost of the contact layers finds the right plate of two files is a unit test; it was not looked at with real layers. Nothing was printed with these settings yet.
- Lint gives 10 warnings and no error. They are not new: all are in `apps/web/e2e/picture-tools.spec.ts` and `docs/research/charm-split-studio/experiments/e6-slice.ts`, which this change does not touch.

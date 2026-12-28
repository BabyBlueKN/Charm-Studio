## Changelog

### Print: the auxiliary nozzle prints no part unless you choose it

- On a printer whose second nozzle is fed from a roll outside (X2D), "Auxiliary nozzle" now offers "Only support contact" and "Also for parts". The first is the usual one: all colours of the parts come from the AMS, and the roll outside prints only the layers of the support that a part lies on. With the second it still prints no part of 15 mm or less and no thin stripes. The choice is remembered for each printer, and sharing over two printers follows it.
- Painted parts whose colours do not fit into the printer at once are put on more plates by themselves, and the page says why. Before, they stayed on one plate with more colours than there are slots.

## Test results

### The auxiliary nozzle, 2026-12-27

- The unit test reads the nozzle of each filament from the made file, with and without a contact filament, for painted and plain plates. The browser test compares the table on the page with the saved file for both choices. Nothing was printed with this setting yet.

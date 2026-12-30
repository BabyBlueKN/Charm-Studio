## Changelog

### 2026-12-29 - Clean faces on support, on a printer with a nozzle for each filament

- **Print, Support, Contact layers, on an H3C:** the three layers that a part lies on can be printed in Bambu Support for PLA or in PVA, from a roll in the inventory. No gap is left, the rest of the support stays in the filament of the part. PETG is not offered there. On printers with one nozzle, and on the second nozzle of an X2D, support for PLA and PVA are not offered.
- **Position for me** offers it with one button beside a whole figure of which something hangs whichever way it lies. It is never switched on by itself.
- After slicing it says how many grams of that filament are in the support, how often the nozzle changes, and how long that takes.
- An opened file that has Support for PLA against PLA without a gap keeps it that way when something is changed. Before, the usual gap was put back, as if the two would stick.

## Test results

### 2026-12-29 - Clean faces on support, on a printer with a nozzle for each filament

- `touchFilament.test.ts`, `contact.test.ts`, `layWords.test.ts` and `print-contact.spec.ts`: what comes off what, on which printer it is offered, the settings in the file, the button, and that the choice does not go along to an A1. NOT SLICED with Bambu Studio yet, NOT PRINTED.

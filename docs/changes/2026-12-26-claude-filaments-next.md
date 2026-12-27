## Changelog

### 2026-12-26 - Filaments from a picture, with an assistant, and a nearer estimate (W-71, W-70d)

- Inventory, "Add filaments", "From a picture": a screenshot of an order, a receipt, a packing slip or a label is read on this device, and every filament lands in "Check before adding" with its cut-out beside it. Doubtful rows are marked and off. Nothing is sent, and nothing is added before the button is pressed.
- "With Claude or Codex": an assistant on the owner's computer can read the list and propose filaments or grams (`filament_list`, `filament_propose`). They land in the same table. It cannot change the list.
- Filament estimate: flushing by pairs of colours, flushing in turns on two nozzles as the slicer does it, and support. The warning "over 110 g" is gone, since figures in three or more colours now have an estimate like the others.
- "Printed" says which roll is running low now, with the grams left.
- New packages, served with the app and loaded only when a picture is read: tesseract.js, its core and the English data (Apache-2.0).

## Test results

### 2026-12-26 - Filaments (branch `claude/filaments-next`)

- Estimate against Bambu Studio's command line, sliced and not printed. Three plain shapes on the X2D, one after another: 107 g before, 279 g now, 307 g sliced (65 % too low, now 9 %). Together: 7 % too low. A1: 2 % too low one after another, 2 % too high together. 86 plates of figures on the X2D, together: one filament 11 % too low, now 6 %; two 9 %, now 7 %; three or more 29 %, now 11 %. Single plates over 10 g are still up to 37 % too low. 13 plates of figures one after another: 21 to 36 % too high, where solids overlap. Four cookie sets: 7 % too low to 7 % too high. The support numbers were fitted on the same plates. Nothing was weighed.
- Reading 41 made-up order pictures: 140 of 148 rows wholly right, 2 partly, 6 missed, 4 too many, none wrong without a mark. Most of these pictures were used to improve the reader. At the first try new sets gave 21 of 40, 5 of 14 and 6 of 7. No real order was measured.
- The assistant's tools through the real companion and the built app: list, propose, check, add and new grams work. This check found that a paired window was refused on the new route; it is put right and has a test.

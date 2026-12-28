## Changelog

### 2026-12-26 - Filaments from a picture, with an assistant, and a nearer estimate (W-71, W-70d)

- Inventory, "Add filaments", "From a picture": a screenshot of an order, a receipt, a packing slip or a label is read on this device, and every filament lands in "Check before adding" with its cut-out beside it. Doubtful rows are marked and off. Nothing is sent, and nothing is added before the button is pressed.
- "With Claude or Codex": an assistant on the owner's computer can read the list and propose filaments or grams (`filament_list`, `filament_propose`). They land in the same table. It cannot change the list.
- Filament estimate: flushing by pairs of colours, flushing in turns on two nozzles as the slicer does it, and support. The warning "over 110 g" is gone, since figures in three or more colours now have an estimate like the others.
- "Printed" says which roll is running low now, with the grams left.
- The list of filaments is checked before it is written: more than 2000 filaments, or more than 99 rolls of one, is refused in plain words. The last good list is kept beside it, and comes back if the list cannot be read.
- Filaments and saved prints are kept in one store in the browser, and every change is one step over all windows: nothing is lost, doubled or half written. Undo gives back exactly what the change did, also after other changes, and stays until it has worked.
- A list of an older version with too many rolls or filaments is shown as it is, with a line that says what to put right. Nothing is cut.
- A row that was read stays ticked when only its price is in question, without a price until "One roll" or "All 3" is pressed. Prices of a whole line are known by their heading or words. It is off when the filament, the colour, the rolls or the weight is in doubt.
- Approved grams change only the grams of that row. A row that changed meanwhile is asked about again. Rolls of another weight are a row of their own, and two purchases with another price, day or shop stay two rows.
- Pictures are measured before they are opened, and read off the main thread. Weights such as "1,000 g" are read right.
- Several small uses of one spool are added before they are rounded, and "Running low" is said once.
- New packages, served with the app and loaded only when a picture is read: tesseract.js, its core and the English data (Apache-2.0).

## Test results

### 2026-12-26 - Filaments (branch `claude/filaments-next`)

- Estimate against Bambu Studio's command line, sliced and not printed. Three plain shapes on the X2D, one after another: 107 g before, 279 g now, 307 g sliced (65 % too low, now 9 %). The filament for the second nozzle is now the one with which the estimate flushes least: the same shapes, saved anew, take 113 g sliced (110 g estimated, 3 % too low). Together: 7 % too low. A1: 2 % too low one after another, 2 % too high together. 86 plates of figures on the X2D, together: one filament 11 % too low, now 6 %; two 9 %, now 7 %; three or more 29 %, now 11 %. Single plates over 10 g are still up to 37 % too low. 13 plates of figures one after another: 21 to 36 % too high, where solids overlap. Four cookie sets: 7 % too low to 7 % too high. The support numbers were fitted on the same plates. Nothing was weighed.
- Reading 41 made-up order pictures: 133 of 148 rows wholly right with weight, price, day and shop compared exactly, 26 of them once the question about the price is answered; 9 partly (7 lack only the shop), 6 missed, 4 too many. No filament, number of rolls or weight was wrong without a mark. On GitHub's computer, with other letters, 132 of 148 and one number of rolls wrong without a mark: a row without a price beside others that have one is now marked. Most of these pictures were used to improve the reader. At the first try new sets gave 21 of 40, 5 of 14 and 6 of 7. No real order was measured.
- Saved 3MF files, before this branch and after, with the clock fixed: 24 files byte for byte the same (eight of cookie sets, eight of plain shapes, eight of a figure in parts).
- A saved print that cannot be noted as waiting is said, with "Try again". While a change is still being stored, the browser asks before the page closes.
- The assistant's tools through the real companion and the built app: list, propose, check, add and new grams work. This check found that a paired window was refused on the new route; it is put right and has a test.

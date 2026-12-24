## Changelog

### 2026-12-24 - Print page: what each order costs, the purge piece on the plate, "Before you print" (W-65, slices 5 and 7)

- **Print the parts** shows its orders side by side before one chooses: all together, one after another, one on each plate and, for a figure, one colour each. Each says its changes of filament, time and filament. Fast, Balanced and Fine of a design or a figure say time and filament too. Cookie sets show no estimate: it was not checked against their settings. "≈" is our estimate, up to a quarter off; "Show the layers" puts the figures of Bambu Studio in its place for the order that is on.
- **One after another puts a purge piece beside each part that changes colour, on the plate by itself.** It is drawn in its colours and true size, with its weight, how many changes it is for, and why. Drag it or use the arrows; it only goes where it is still printed first after every change, and the print head keeps its room between the parts. "Take away" removes it in one click and says that the colours then mix.
- **Large parts:** one that does not fit on a plate together with its purge piece gets a plate of its own with the prime tower of Bambu Studio. Before, the whole order was refused.
- **Before you print:** four lines with the plate, that it is clean, the nozzle, and how to dry the filament. Below the colours, one line for each filament that is weak across the layers, must not go on a plate, or has no profile for the nozzle. All of it is read from the profiles of Bambu Studio.
- **"For one part only"** now also has how that part lies; nothing on the page is folded away any more.
- **Small ears are gone** from the choices of a brim: Bambu Studio makes none by itself. Designs that have them open as before and print with no brim, as they always did.
- Cookie parts, their settings and every default are as before. No change to the file format.

## Test results

### 2026-12-24 - Print page: what each order costs, the purge piece on the plate, "Before you print" (W-65, slices 5 and 7)

- **The estimate against Bambu Studio 02.09.02.65** (`tools/bambu/estimate-check.ts`, A1, 0.4 mm, a temporary folder for its settings): on two real figures, 12 sets of plates in four orders and three profiles, to which it was fitted, changes were 15 % off at most, time 19 % and weight 12 %. On plain shapes to which it was not fitted, 8 sets: changes 1 %, time 18 %, weight 24 %. For both figures the orders came out in the same sequence by time as in the slicer; on the plain shapes two that were close changed places.
- **What is printed first after a change** (`tools/bambu/purge-check.ts`, now with its own settings folder), read from the G-code of the same two figures saved by the page, one after another: on the plates with purge pieces 1397 changes, 1394 of them into the purge piece and 3 into support, none into a part. The same counts with a piece moved by hand, saved and sliced again. On plates with one part the prime tower takes all.
- Unit tests: orders, moved and missing pieces, parts too large for theirs, the estimate, words and rounding, filament notes, small ears.
- In Chrome, `print-orders.spec.ts`: all four orders known before choosing; pieces moved by arrows and by dragging and put back give the same file as at first; taken away, the file has none; nothing cut off with Verdana and letters at 125 % at 1440 x 900 and 1024 x 768, in both themes; axe.
- `print-tab.spec.ts` as before: with nothing changed the file is the one of the older windows, byte for byte.
- Not tested: a print; how clean the colours come out; the estimate for cookie sets (they show none), for the X2D, for other nozzles and for PETG.

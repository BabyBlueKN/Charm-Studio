## Changelog

### 2026-12-23 - Print: Show the layers (W-65, slice 3)

- **"Show the layers"** on the Print page. Bambu Studio on the owner's computer works out the file, and the page shows each line of it in 3D: a slider goes through the layers in the order they are printed (drag it, use the arrow keys or type a number), coloured by kind of line or by filament, with a legend in plain words. With parts one after another the slider follows the print, so the height goes back to the plate with each part.
- **Above it: time, grams, how much of that is thrown away, and the filament changes.** Thrown away is listed: flushed at changes, tower, purge piece, support, brim. Time and grams are Bambu Studio's; how they divide is worked out here. Support made by Charm Studio itself counts as part of the model, and the page says so.
- **The file that is sliced is the file that is saved**, byte for byte: one piece of code makes it. When something changes, the layers turn grey and the button says "Show the layers again". Slicing can be stopped, and a change stops it.
- **Without Bambu Studio** (no server, slicing off, somebody else, not found) the button is not there and the page says "To see the layers, open Charm Studio on the computer that has Bambu Studio". Nothing is switched on by this change: see DEPLOYMENT.md. Nothing is sent to a printer.

### 2026-12-23 - Print: one row for each filament, and what would throw away less (W-65)

- **Colours are listed by filament**: one row for each, with small dots for the colours it stands for. What is chosen there goes for all of them; opened, each can get a filament of its own or be left out. In a design, kinds of part with the same filament share a row in the same way. The saved file is as before: colours with the same filament always were one filament in it, without a change between them.
- **Where a plate throws away more than it prints, the Layers side says what would save most**, for example "Print Terracotta and Scarlet Red in Orange too: saves about 120 g and 12 hours on all plates together", with one button that does it and one Undo, after which the layers from before count again. Never by itself. Only alike shades are offered (`splitterDefaults.filaments.join`), and each only when it saves about 10 g or more. Judged on a screen, not on prints.

## Test results

### 2026-12-23 - Show the layers (Windows, i7-8700, Quadro P1000, Chrome; other work kept the processor 77 to 96 % busy)

- Unit tests of `bambu3mf`, `render`, the web app's print, printing and split folders and `tools/slicer.test.ts`: 487 pass, 3 skipped as they are set up. New: `shownLayers.test.ts`, `print/layers.test.ts`, cases in `layers.test.ts` and `sliceClient.test.ts`.
- Browser tests without Bambu Studio, with a stand-in for the server: `e2e/print-layers.spec.ts`, 6 pass. With the specs of printing, saving, splitting and phones: 108 pass, 1 skipped as it is set up.
- With Bambu Studio 02.09.02.65 and a server of its own (`tools/bambu/layers-page-check.ts`), one run each unless two numbers are given:

| | From the button to the layers | Largest plate |
|---|---|---|
| Cookie set (goat), 0.4 mm nozzle, Fine detail | 12.8 and 14.7 s | 221,000 lines, 131 layers |
| The same, Fast | 11.8 s | |
| Cookie set (goat), 0.2 mm nozzle, Fine detail | 28.7 to 29.9 s: **over the goal of 15 s** | 801,000 lines, 269 layers |
| The same, Fast | 24.6 s: over the goal | |
| Two real split figures, all together | 61 and 67 s | 1,170,000 lines, 578 layers |
| One of them, one after another, 7 plates | 80 and 82 s | 509,000 lines, 578 layers |

- Dragging the slider with 1,170,000 lines: 16.7 ms between two pictures, slowest tenth 16.9 ms, slowest 24.5 ms. After leaving, the canvas is gone and its graphics context given back.
- The other figure cannot be printed one after another on an A1: it does not fit beside its purge piece. The page says so and offers "Print them all together", as before.
- Not tested: a phone, a computer without its own graphics card, a plate above 2,500,000 lines (then only outside lines are drawn while moving; tested with small plates), other versions of Bambu Studio, and any print.

### 2026-12-23 - One row for each filament, and fewer filaments (Windows, Chrome, Bambu Studio 02.09.02.65)

- The two real split figures, painted, on an A1, with `tools/bambu/layers-page-check.ts --join`: sliced, put together as offered, sliced again. All plates together:

| Figure | Said before | Changes | Thrown away | Hours | So it saved |
|---|---|---|---|---|---|
| 1, all together | Gold in Bronze: about 85 g, 6 h | 1471 to 1205 | 402 to 317 g | 47.2 to 39.5 | 89 g, 7.6 h |
| 1, one after another | Gold in Bronze: about 80 g, 5 h | 1733 to 1491 | 554 to 477 g | 55.4 to 48.8 | 79 g, 6.7 h |
| 2, all together | Terracotta and Scarlet Red in Orange: about 120 g, 12 h | 986 to 461 | 310 to 187 g | 33.0 to 19.2 | 132 g, 13.8 h |

After this the lead made the limit stricter (a difference of 20 in place of 25), since gold printed in bronze is plainly another colour: figure 1 is offered nothing now, figure 2 the same as in the table (terracotta 18 and scarlet 19 from orange). Not sliced again.

The grams were right within a tenth; the hours are said 13 to 25 % too low, since waiting and wiping at a change are not counted.

- In the file: figure 1 has 11 colours in 9 filaments, figure 2 has 10 in 10, before and after this change; only the list on the page is shorter.
- Unit tests: `print/fewer.test.ts`, `split/inkChoice.test.ts`, and those of the reader. Browser tests with 2 workers: `print-layers`, `print-tab` and `small-windows` 19 pass; `small-windows` with FONT=Verdana 6 pass (the last one alone, after the first run was cut off by a time limit).
- Not tested: a print; whether the shades that are offered look alike enough in plastic.

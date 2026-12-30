## Changelog

### 2026-12-29 - Five faults in the print settings of the Print tab

- Undo a cut and make another one: the new parts no longer take over the settings, the "already printed" mark and the place of the purge piece of the parts that were thrown away. Redo still brings them back with the old cut.
- Shared over two printers, what your earlier prints say about a part comes from the printer it is printed on.
- Each split that is kept beside others has its own print settings for single parts, its own "already printed" marks and its own places of the purge pieces, as it has its own names. Taking it back, Undo and Redo bring them along. What is set for all parts is the same in every split.
- A place of denser filling that a part has become too low for is now named on the page: it ends at the top of the part, or is not in the print, and one click sets it right. Before, it was left out without a word.
- Undo after changing from Bambu Studio's support to ours brings Bambu Studio's support back too. Each choice of support is one step. A model that is opened again still has no support of the slicer.
- Shared over two files (two printers, or a fine nozzle for the tiny parts): what is said about parts that may fall over or come loose, and what helps, now comes from the file each part is printed from.
- Shared over two files, a print order set by hand is kept. Where the printer would hit a part in that order, that plate goes lowest first, and the page says so.

## Test results

### 2026-12-29 - Five faults in the print settings of the Print tab

- Unit tests for each: `model.test.ts` (settings after another cut), `densePlaces.test.ts` and `HowParts.test.ts` (filling over the top), `supportUndo.test.ts` (support and Undo), `laidNow.test.ts` (what is said comes from its own file), `turns.test.ts` and `beside.test.ts` (the chosen order over two files). Each failed on the code before.
- Kept splits: `keptPrint.test.ts` cuts a made-up figure two ways and goes back and forth between them, also for one that was kept before its settings were; `splitPrint.test.ts` reads what is stored.
- Browser: `print-how.spec.ts` shares a figure whose order was changed over two printers.
- Nothing was printed or sliced for this.

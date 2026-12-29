## Changelog

### 2026-12-29 - Compare two splits of a figure

Keep this split, below the list of parts, holds on to a split under a name while you try another. Compare shows the two side by side: they turn together, apart or closed, from any side, with the number of parts, parts without support, thin spots, seams in plain skin, and the print time once the Print tab knows it. Take the other split, or only those of its parts that sit in the same seams. Looking changes nothing, taking is one step of Undo, and up to 6 kept splits are saved with the design. When the height of the model is changed, kept splits go along. When it is turned or stretched they stay kept, and Compare says how the model has to stand to use them.

## Test results

### 2026-12-29 - Compare two splits of a figure

- `compare.test.ts`, 5 tests with the app's own code and both its workers: the saved files of each split are the same before and after looking, taking, Undo and Redo; one piece is taken alone and the mix opens again as the same files; a kept split is made again from its steps as the same files; a locked part is not taken away; a kept split at a new height, also after opening the design again; a kept split while the model is turned or stretched, and once it stands as before.
- `splitsKept.test.ts`, 4 tests: which pieces can be taken alone, how steps and names are mixed, and damaged kept splits in a design.
- `plainSeams.test.ts`, 2 tests: seams of known length on blocks and a cone.
- The numbers are estimates from the shape, without the connectors. Not tested in print.

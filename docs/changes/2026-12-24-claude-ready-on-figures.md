## Changelog

### 2026-12-24 - Fix colours follows the picture of a model, not its triangles (CX-62)

- **Eyes, claws and teeth stay as they are painted.** A picture is much finer than the triangles under it, and Fix colours gave each triangle one colour: a round iris got corners up to 0.8 mm off, the white of an eye grey splinters, a sole shards of the colour beside it. Now triangles are divided along the picture where it shows several filament colours, down to 0.2 mm, and the line is laid through those. "Do it all for me" does the same.
- **Soft edges in a picture lend no colour.** The mean of two colours is not spread over the skin beside a line any more.
- **A line past two claws is made even too.** Whether a line may be moved is judged by the skin that changes colour, not by how many patches there are.
- **The split follows the fixed line.** A part planned on a model made ready is cut along its colour line as it is now, at most 0.6 mm from the planned edge, so no notch is left where the two differ.
- **Saved models come out as they did.** The new way is a job of its own in the step (`picture`), with its sizes; a step without it is made as before. An older version refuses a step that has it.
- Models without a picture (colours on their triangles) are fixed as before.
- Known limit: a stripe or dot narrower than the triangles, in a colour that no triangle has all over it anywhere on the model, is still lost.

## Test results

### CX-62, 2026-12-24 (branch `claude/ready-on-figures`)

- Two private painted figures (183,906 and 393,784 triangles), Do it all for me, then the automatic split: 9 and 11 parts, as without the step; volume within 0.001 % of the split without it; every exported file closed. In the browser the whole way, undo, redo and opening again give the same parts.
- Wrong colour within 1.2 mm of the seams, without the step / with the step before / now: 105.5 / 126.3 / 79.4 mm² and 58.7 / 54.6 / 49.6 mm² as shown; 38.1 / 54.4 / 38.6 mm² and 24.9 / 24.8 / 19.9 mm² in the coloured 3MF.
- Not solved: 17 of 31 and 36 of 101 long lines still have teeth over 0.1 mm; pale slivers up to about 1 mm at the edge of a sole, which the step did not make there before. It takes longer: about 17 to 24 s or more, and 45 to 66 s or more.
- Unit tests: `packages/mesh` and `packages/defaults` 904 passed, in a run begun before the last commit; the files it touches again afterwards, 49 passed. Browser: `ready.spec.ts` and `clean-split.spec.ts` 11 passed. Typecheck and lint of the changed files clean. The full browser suite and the build were not run. Nothing was sliced or printed.

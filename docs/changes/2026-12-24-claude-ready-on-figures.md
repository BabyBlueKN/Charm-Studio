## Changelog

### 2026-12-24 - Fix colours follows the picture of a model, not its triangles (CX-62)

- **Eyes, claws and teeth stay as they are painted.** A picture is much finer than the triangles under it, and Fix colours gave each triangle one colour: a round iris got corners up to 0.8 mm off, the white of an eye grey splinters, a sole shards of the colour beside it. Now triangles are divided along the picture where it shows several filament colours, down to 0.3 mm, and the line is laid through those. "Do it all for me" does the same.
- **Soft edges in a picture lend no colour.** The mean of two colours is not spread over the skin beside a line any more.
- **No bits too thin to print.** What is narrower than one printed line (0.42 mm) or smaller than a speck, in a colour that is neither that of the picture there nor that round it, takes the colour round it; beside a soft edge it shows the picture again. A sole keeps its own shade up to its edge instead of getting the pale of a claw, and a line in a sharp corner no longer jumps over a whole triangle.
- **The step is not refused for its own splinters.** Taking out thin triangles beside a new line could make the surface cross itself in a narrow crease, and then all colours were left as they were; they stay in such a place now.
- **A line past two claws is made even too.** Whether a line may be moved is judged by the skin that changes colour, not by how many patches there are.
- **The split follows the fixed line.** A part planned on a model made ready is cut along its colour line as it is now, at most 0.6 mm from the planned edge, so no notch is left where the two differ.
- **Quicker, with fewer triangles left.** Fixing colours along the picture takes about half the time it did at first, with the same result from its searches. Pieces of 0.3 mm instead of 0.2 keep an iris as round; a triangle with only light and shade of one filament on it is joined with others when the model is simplified. A soft blush can get a more jagged edge by that, as shown on the screen.
- **Never all or nothing.** When the lines along the picture do not come out sound, they are laid along the triangles as before, instead of leaving all colours as they were.
- **Saved models come out as they did.** The new way is a job of its own in the step (`picture`), with its sizes; a step without it is made as before. An older version refuses a step that has it.
- Models without a picture (colours on their triangles) are fixed as before.
- Known limit: a stripe or dot narrower than the triangles, in a colour that no triangle has all over it anywhere on the model, is still lost.

## Test results

### CX-62, 2026-12-24 (branch `claude/ready-on-figures`)

- Two private painted figures (183,906 and 393,784 triangles), Do it all for me, then the automatic split: 9 and 11 parts, as without the step; volume within 0.002 % of the split without it; every exported file closed. In the browser the whole way, undo, redo and opening again give the same parts.
- Wrong colour within 1.2 mm of the seams, without the step / with the step before / now: 105.5 / 126.3 / 97.3 mm² and 58.7 / 54.6 / 44.3 mm² as shown; 38.1 / 54.4 / 43.7 mm² and 24.9 / 24.8 / 19.1 mm² in the coloured 3MF. On the first figure that is more than before the bits too thin to print were taken out (79.4 and 38.6 mm²).
- Patches narrower than 0.42 mm over the whole figure, as opened / with the step before / now: 257.0 / 134.2 / 116.7 mm² and 293.7 / 199.4 / 187.8 mm²; of these, given a colour unlike both the picture and what is round them: 0 / 20.4 / 10.0 mm² and 0 / 17.2 / 9.5 mm².
- Not solved: 16 of 35 and 44 of 98 long lines still have teeth over 0.1 mm; the bits of wrong colour above, among them a few dark red ones and a pale one at the rim of an eye. It takes longer: about 17 to 24 s or more, and 45 to 66 s or more, measured before the thin bits were added, which cost some seconds more.
- Unit tests: `packages/mesh`, `packages/defaults` and the two files on this step in `apps/web/src/split` 923 passed; after a last change to how specks are counted, the files it touches again, 53 passed. Browser: `ready.spec.ts` 7 passed; `clean-split.spec.ts` and the private browser test passed before the thin bits were added and were not run again. Typecheck and lint of the changed files clean. The full browser suite and the build were not run. Nothing was sliced or printed.
- Quicker (six private painted figures of 526,000 to 1,109,000 triangles, in node, one at a time): Do it all for me takes 1.74, 1.14, 1.30, 1.14, 1.59 and 1.18 times as long as without the picture, put right for the speed of the PC by a stage that did not change. It takes away 28.9, 28.7, 30.3, 38.8, 32.7 and 31.8 % of the triangles, against 31.9, 31.5, 30.6, 37.4, 33.6 and 34.3 % without the picture. Nothing moved more than 0.02 mm. The look before it takes 11 to 18 s longer. Not solved: the time on two of the six.
- After that: 943 unit tests passed (`packages/mesh`, `packages/defaults` and the two files on this step), `ready.spec.ts` 7 passed, typecheck and lint of the changed files clean. The six figures were not planned and cut again in the browser; `clean-split.spec.ts`, the full browser suite and the build were not run.

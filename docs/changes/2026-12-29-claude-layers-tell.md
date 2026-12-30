## Changelog

### 2026-12-29 · "Look at these" compares the sliced plate with the drawing (W-65)

After slicing, the Print page now also says, with the part and the place on the plate:

- **Brim does not touch:** a small foot whose brim lies beside it with a thin gap. Small parts came off the plate that way in a real print, so this one comes before saving too.
- **Our support ends too low:** a stretch that the slicer left out, three layers or more.
- **Our support is stuck to it:** no empty layer between the two, though there was one in the drawing.
- **Joined in the first layer** and **Support sticks to the first layer:** a brim or a foot that makes one piece of what was drawn apart.

One line for each, however many parts it is about. The last four are told but do not hold up a file: no print has failed of them yet. Support of the slicer does not count as joining, as it breaks away, nor does a brim that holds a part which hardly stands by itself.

## Test results

### 2026-12-29 · The sliced plate against the drawing (self-check)

- New `apps/web/src/printing/lookDrawn.test.ts`, 14 tests on made-up shapes: brims that meet or stay apart, a joined foot that is meant, a brim 0.15 mm beside a foot of 9 and of 25 mm², support printed as drawn, two layers and four layers lower, and one that is stuck. Also on a plate printed one part after another.
- Tried on real sliced plates: the one whose small parts came off is told, the same plate with its brim put right is quiet, and so are one that printed fine and a printed test of nine supports. On an unprinted test of 24 supports it names the thin walls whose tops the slicer had left out.
- Time for each plate, on a busy computer: 0.1 to 4 seconds for the first layer, up to 4.5 seconds more where there is support of our own.
- The limits come from two printed plates and careful guesses. No part was printed for this change.

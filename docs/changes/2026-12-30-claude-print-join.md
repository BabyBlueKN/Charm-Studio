## Changelog

### 2026-12-30 - Seven pieces of Print together

- **A figure shared over two printers:** the list of filaments of each file names the contact filament of that printer. Before, it went by the printer chosen on the page, so one of the two lists could name a wrong roll or none. Each file also says so in one line.
- **What the test of the limits showed** counts for the printer it was printed on: with a figure shared over two, a part is judged by the printer of its own file. "With care" is called better only where no printer of the two showed otherwise.
- **The check before saving** no longer offers Bambu Studio's support. For a split model it offers our own support, where that reaches, and "Cut it". Where someone chose the slicer's support, it says in yellow that only this holds the part.
- The check now also counts what the sliced layers tell about parts joined on the plate, a brim that does not touch, and support of ours that ends too low or is stuck.
- A tilted figure keeps the support that was painted on it elsewhere.

## Test results

### 2026-12-30 - Seven pieces of Print together

- `inkChoice.test.ts`: two printers, two kinds of contact filament, each printer chosen once: the numbers and names in each file's list are those of the file. `ruleTest.test.ts`: a tip that fell on one printer is red there only. `checkRules.test.ts`: our support, a cut, no slicer support, one line for each part. `tiltFoot.test.ts`: painted support stays on a tilted figure.
- Sliced with Bambu Studio 02.09.02.65 from this branch, made-up bodies: care at weak places and the samples of the limits (A1, X2D), contact layers (H3C), fine layers from a height up and the foot under a tilted figure (A1, H3C). Walls, speeds, layer heights, contact layers and the foot are taken over.
- `neverLost.test.ts` ran out of memory in its last test, also without this branch. Its random orders run in a process of their own now (`neverLostOrders.test.ts`): 61 and 10 tests, the same 71 as before, at most 1.9 GB each instead of 2.9.
- Not tested by a test of its own: a part whose own support was all taken away by red paint keeps its denser places where the part lies.
- NOT PRINTED.

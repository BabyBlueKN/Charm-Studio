## Changelog

### 2026-12-23 A dome printed tilted with its own support, in the splitter (CX-58)

Owner, 2026-12-23: "Ideally the top shell should be printed at 45* to minimize layer lines on the top shell. Can it be done with custom support ?" NOT TESTED: nothing has been printed.

- "On the plate" gives a part that is a dome two ways to print: tilted 45° with its own support, or the usual way up with support from the printing program. Each is named by what it does better on this very part (fewer layer lines, fewer support marks, or both), with its numbers and the filament of the support. The shell of a plan starts tilted; any other dome lies the usual way until it is chosen. Where tilting a shell is not worth it, one sentence says why.
- It is worked out in the background, one part after another, and says so; saving waits for what is chosen.
- The support is shown on the plate in a colour of its own. In the project for Bambu Studio the slicer's supports are off for that part only; an STL has "(own support)" in its name, and the message after saving says to turn supports off for it.
- Undo and Redo, kept with the split. A split saved before opens exactly as it was, and offers the choice. The assembly sheet names the parts whose support is broken off first.

### 2026-12-23 Parts that would fall over while they print (CX-51)

- "On the plate" says for each part whether it stands while it prints, or from what height it could fall over. One switch, "Keep parts from falling over", is on for parts that are laid anew: another side to lie on, a brim, or small props that are broken off, with their filament. When nothing that was tried helps, it says to leave the supports of the printing program on.
- A brim is set for that part only in the project for Bambu Studio, with room for it on the plate.
- Undo and Redo, kept with the split; off in a split saved before. The assembly sheet names the props and the brim.
- NOT TESTED in print: how hard a part holds on the plate is an estimate that decides most verdicts.

## Test results

### 2026-12-23 CX-51 and CX-58 in the splitter (branch `claude/shell-45-app`)

Windows, Node 26, Chrome. Self-review only. No print.

- Unit tests of `packages/mesh`, `packages/defaults`, `packages/bambu3mf` and `apps/web/src/split`: 961 passed, 3 skipped as before, 1 failed on a new check of the test itself (it did not allow for triangles without any area); corrected, and that file passes. New: `laidWith.test.ts`, `holding.test.ts`, `holds.test.ts`.
- Browser: `own-support.spec.ts` (new; light and dark, 1024 x 640, in Verdana, which is wider), `model-split.spec.ts` and `magnets.spec.ts`: 62 passed. On the made-up figure the pins of the small shell leave no place for a support, so the sentence "not worth it" is tested on it and the choice on its body.
- Browser: `clean-split.spec.ts`, `split-memory.spec.ts` and `small-windows.spec.ts`: 9 passed, 1 skipped as before, 1 failed: the test of the seam of a shell compares the volumes of the saved parts, and a shell of a plan is now saved with its support. It now saves the parts as they stand, with the same comparisons, and passes.
- Two private figures went through plan, cut, plate, check, project, STL files and sheet. The first: the tilted way of its shell took 19 s in the background, with other tests running beside it; the check found nothing in 11 parts, all other parts stand by themselves. The second, 9 parts: no dome worth tilting, one part gets a brim of 5 mm, and two are said to fall over with nothing that helps, so the slicer's supports stay on for them.
- Found there and corrected: a support with more than 20 000 triangles was drawn black.

The shell of the first figure, taken out of both saved projects and sliced alone by Bambu Studio on the command line (A1, 0.4 mm, 0.20 mm Standard, PLA Basic, supports as in the project):

| Way | Skin flatter than 25°, mm² | Marks on what shows, mm², by our estimate | High, mm | Filament | Support of the slicer | Time |
|---|---|---|---|---|---|---|
| tilted 45°, own support | 958 | 76 | 89 | 82.9 g | none | 3 h 18 |
| usual, nearly upright | 350 | 228 | 116 | 72.1 g | 0.7 g | 2 h 33 |

So on this shell the tilted way leaves fewer support marks, but the usual way has fewer layer lines, 10.8 g less filament and 45 min less. The app says so in the names of the two ways. Tilted is still what a shell starts with, as the owner asked for it.

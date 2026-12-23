## Changelog

### 2026-12-23 Sizes on the drawing (W-63, slice 3)

- Click a line, circle or curve in the drawing window and its size stands on it as a field: type a number and press Enter. The left or lower end stays, a circle keeps its middle. A typed size stays on the drawing in blue and is kept; a measured one is grey. An emptied field lets go of the size.
- Closing a shape ends the Line tool and goes to Change, so the next click can choose a line. For another line press Line again; undo of the closing line goes on drawing.
- While a line is drawn its length follows the pointer. Digits set the length in the direction of the pointer, Enter or a click puts the corner down.
- **Wide** and **High** of the chosen shape, or of the whole drawing, with **Keep proportions** on. Typed sizes scale along. The cookie drawing leaves them out: its size is chosen on the next page.
- A size that cannot be met changes nothing, says why, marks the typed size in the way and offers to let go of it. The sizes under More do the same, and also keep one end in place now.
- By keyboard: Tab to the sizes, the arrow keys from line to line, Enter to change.
- No change to the solver or the saved file.

## Test results

### 2026-12-23 W-63 slice 3 (branch `claude/sketch-sizes`)

Windows, Chrome. Self-review only.

- Unit, `packages/sketch/test/size.test.ts`: the end that stays in every direction, pinned ends, circles, scaling evenly and on one side with rules, angles and typed sizes, a shape tied to another one, and clashes that change nothing and name the size in the way. The solver and its tests are unchanged.
- Browser, `sketch.spec.ts`: 30 to 45 mm with one click and one number, undo and redo, a clash and its way out, sizes by keyboard, typing while drawing, Wide and High. Drawings, blends and paths made before still open and save with the same data.
- `advanced.spec.ts`, `snapping.spec.ts` and `tabs.spec.ts` pass. One test in `snapping.spec.ts` presses Line again after its shape is closed; what it checks is the same.

NOT TESTED: a screen reader, a tablet, real beginners.

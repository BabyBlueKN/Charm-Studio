## Changelog

### Print: paint support on a part of a split figure

- On the Print page of a split figure, "Paint support on" opens a part as it lies on the plate. Paint red where no support may come and green where it should. Time and filament of the part are estimated again after each stroke.
- What hangs over has two colors: one where the face is hidden once the parts are together, another where it shows. Green on a face that shows is said at once, as support leaves marks there.
- What is painted stays with the part when the plates are arranged another way, and is still there after a reload. While a part is painted, the rest of the panel waits, so that nothing turns or takes away the part. When the part lies another way, the page asks to look at it again. When it was cut or made another way, the painting does not fit any more and is left out, and the page says so.
- Our own support follows the painting too: it touches nothing red, and what it cannot reach of the green is left to Bambu Studio.

## Test results

### Painted support on split figures, 2026-12-29

- `packages/bambu3mf/test/paintCut.test.ts` (10), `apps/web/src/export/partMarks.test.ts` (5), `apps/web/src/printing/splitMarks.test.ts` (4). Browser: `apps/web/e2e/split-paint.spec.ts` (1).
- Sliced with `tools/bambu/paint-check.ts` (Bambu Studio, A1 profile), meters of line in the 4 mm below the left and the right wing of a small made-up shape: nothing painted 7.7 and 7.9; left wing red 0 and 7.8; support off with a green spot on the right wing 0 and 3.1, all at the spot; our own ribs with the left wing red 0 and 1.8.
- The estimate beside the brush says too much for the grams: red on one wing saves 5.2 g by the estimate and 2.1 g in the sliced file. The time is close: 9 minutes against 11.
- Nothing of this was printed.
- Not tested in print.

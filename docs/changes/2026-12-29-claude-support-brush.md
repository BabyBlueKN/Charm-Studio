## Changelog

### Print: paint support on a part of a split figure

- On the Print page of a split figure, "Paint support on" opens a part as it lies on the plate. Paint red where no support may come and green where it should. Time and filament of the part are estimated again after each stroke.
- What hangs over has two colors: one where the face is hidden once the parts are together, another where it shows. Green on a face that shows is said at once, as support leaves marks there.
- What is painted stays with the part when the plates are arranged another way, and is still there after a reload. When the part lies another way, the page asks to look at it again. When it was cut or made another way, the painting does not fit any more and is left out, and the page says so.
- Our own support follows the painting too: it touches nothing red, and what it cannot reach of the green is left to Bambu Studio.

## Test results

### Painted support on split figures, 2026-12-29

- `packages/bambu3mf/test/paintCut.test.ts` (10), `apps/web/src/export/partMarks.test.ts` (5), `apps/web/src/printing/splitMarks.test.ts` (4). Browser: `apps/web/e2e/split-paint.spec.ts` (1).
- The slicing check of small painted shapes (`tools/bambu/paint-check.ts`) has not run yet.
- Not tested in print.

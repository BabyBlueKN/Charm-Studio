## Changelog

### Print: support painted at the part, and choices for one part

- In "Print several files", "Paint support" opens a part as it lies on the plate. Paint red where no support may come and green where it should; the time and filament of the part are shown at once. The model itself is not changed.
- One part can print without support, with more walls, with smooth flat tops, or with its seam on hidden faces where these are known. The page remembers what a part had and offers it the next time.
- Two ways to arrange the parts can be compared side by side, with pictures of their plates.
- With two printers or two nozzles, parts can now be moved, dragged and held in every file.
- "At the printer" shows which filament goes in which slot, and saves one picture of all plates with names and parts.

## Test results

### Painted support and choices for one part, 2026-12-29

- `packages/io/test/brushPaint.test.ts` (4), `apps/web/src/export/supportPaint.test.ts` (5), `apps/web/src/export/painting.test.ts` (4), `apps/web/src/export/sheetRuns.test.ts`, `apps/web/src/export/sheetParts.test.ts`, `apps/web/src/print/sheet.test.ts`, `apps/web/src/print/partHow.test.ts` (5), `packages/bambu3mf/test/estimate.test.ts`, `packages/bambu3mf/test/ownSettings.test.ts`. Browser: `apps/web/e2e/print-files.spec.ts` (7).
- Sliced with Bambu Studio's command line (15 small files): painted support, own walls, smooth tops and the seam on a hidden face are taken over. A pause at a height is lost on a plate with two objects, so it is not offered.
- The estimate gives support too much: 7.3 g for a table shape where the slicer needs 3.8 g, and 0.5 g less for a red spot where it is 0.2 g. The page says "about".
- Not tested in print.

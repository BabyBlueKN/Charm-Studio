## Changelog

### Print: support for a whole face with one click

- While painting support, "Whole area" paints, or clears, the whole face under a click, up to its edges. On a part whose hidden faces are known it ends where these end. One Undo takes it back.
- A click or a stroke that has to wait keeps the brush it was made with, also when another one is chosen meanwhile.

### Print: support by itself only where nobody sees it

- On parts of a figure that was cut, Bambu Studio's support comes by itself only on faces that are hidden once the figure is together. What was painted green still gets it. A figure that was never cut, and parts read from a file, get support as before.
- A face that shows, hangs over and stays without support is named, above the list of parts and at the part, with two ways out: "Turn the part" looks for a way up on which less of it hangs and the part still stands, and "Allow support here". The page of one split figure does not name it yet.
- While painting, such places are yellow, and those that get support by themselves brown.

## Test results

### One click for a whole face, 2026-12-29

- `apps/web/src/export/supportPaint.test.ts` (7): a flat face with joined and with loose points, the edge of the hidden faces, a round face. Browser: `apps/web/e2e/print-files.spec.ts`.
- Not tested in print.

### Support by itself only on hidden faces, 2026-12-29

- `packages/bambu3mf/test/hiddenOnly.test.ts` (7): what is kept free, green and red paint, a point that begins in the air, a figure that was never cut, and the file. The 86 tests of the figure writer that ran with it pass, one of them now with support allowed where it shows.
- `apps/web/src/export/sheetParts.test.ts`: the turn, back again, and where it is not offered. `apps/web/src/print/strokes.test.ts`: the waiting click.
- Browser: `apps/web/e2e/print-files.spec.ts`, two halves of a round body.
- Not sliced, not printed.

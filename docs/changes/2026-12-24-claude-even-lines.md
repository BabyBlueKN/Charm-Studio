## Changelog

### Pictures: the border of a sticker stays out (W-64)
- A picture with a sticker's border (one even line round everything, with an even empty margin) comes in without it: the drawing's own outline is the edge of the stamp and what the cutter follows, and the size chosen is the size of the drawing. The import window then shows one switch, "Sticker border left out"; off brings the border back.
- A line that may belong to the drawing stays: a round frame, a plate, a badge, a rim at an uneven distance, a drawing without an outline of its own. Pictures only, not SVG files. Saved designs do not change.

### Pictures: thin lines as if drawn with one pen (W-64)
- Thin lines of a picture (up to 6 pixels thick) are drawn anew from their middle: smooth curves, clean corners, round ends, circles that are round. Details that repeat, such as the buttons of a jumpsuit, come out alike.
- They are then made thick enough to print with one pen all along, not step by step until a neighbour is in the way. Where two lines come too near, they make room: a button grows round its cross, small parts move first and as a whole, long lines bend evenly, the outer edge stays. Lines that part at a narrow angle run as one line and then fork, without a long blot.
- A faint line that came through in bits is joined where the picture has it all the way; nothing is added where it has none. Short faint lines side by side come through all or none.
- Pictures with thicker lines, photos, SVG files and saved designs do not change. A drawing too crowded for the least thickness is widened as before.
- A shape in front, like the strap of a jumpsuit, keeps its straight edge. What comes out from behind it stays straight too and makes the room. Straight parts of a drawing come out straight: the bending is gathered in the corners.

## Test results

### Sticker border (2026-12-24)
- `packages/contours/test/border.test.ts`: 14 passed. Made-up stickers with a shadow, on white and transparent, and as plain lines lose the border; eleven kinds of frame and rim stay to the last point; the jumpsuit loses exactly one shape, the goat none.
- `apps/web/e2e/sticker-border.spec.ts` (Chrome): 2 passed, simple mode and all tools: switch on by itself, off with the keyboard, none for the goat, one line at 768, 1024 and 1440 px with wide letters at 125 %, axe without findings.

### Even lines (2026-12-24)
Thickness along the lines in mm, middle (5 % to 95 %), jumpsuit; corners and crossings left out. "Before" is the build without the redrawing. 58.9 mm is the drawing of a stamp of the usual 65 mm.

| Size | Lines | Picture | Before | Now |
| --- | --- | --- | --- | --- |
| 58.9 mm | outline, pockets, seam | 0.22 (0.15-0.25) | 0.59 (0.53-0.73) | 0.50 (0.50-0.50) |
| 58.9 mm | button rings | 0.22 (0.21-0.23) | 0.50 (0.21-0.53) | 0.50 (0.50-0.50) |
| 58.9 mm | snaps | 0.18 (0.16-0.21) | 0.18 (0.16-0.58) | 0.50 (0.50-0.50) |
| 60 mm | outline, pockets, seam | 0.22 (0.15-0.26) | 0.59 (0.53-0.73) | 0.50 (0.50-0.50) |
| 60 mm | button rings | 0.22 (0.21-0.24) | 0.51 (0.22-0.53) | 0.50 (0.50-0.50) |
| 60 mm | snaps | 0.18 (0.16-0.21) | 0.19 (0.17-0.58) | 0.50 (0.50-0.50) |
| 75 mm | outline, pockets, seam | 0.28 (0.19-0.32) | 0.62 (0.51-0.72) | 0.55 (0.55-0.55) |
| 75 mm | button rings | 0.28 (0.27-0.30) | 0.55 (0.29-0.64) | 0.55 (0.55-0.55) |
| 75 mm | snaps | 0.23 (0.21-0.26) | 0.27 (0.22-0.55) | 0.55 (0.55-0.56) |
| 100 mm | outline, pockets, seam | 0.37 (0.25-0.43) | 0.65 (0.55-0.68) | 0.55 (0.55-0.55) |
| 100 mm | button rings | 0.37 (0.35-0.40) | 0.57 (0.55-0.60) | 0.55 (0.55-0.55) |
| 100 mm | snaps | 0.31 (0.27-0.34) | 0.54 (0.50-0.69) | 0.55 (0.55-0.55) |

- The goat, and the library's bee, birthday cake and cow, are the same to the last point at 60, 75 and 100 mm.
- How far points of the jumpsuit's lines moved to make room, those that moved at all, typical / most: 0.40 / 1.62 mm at 58.9 mm, 0.48 / 1.58 at 60, 0.47 / 1.43 at 75, 0.49 / 1.23 at 100.
- Picture to a set that can be added, in Chrome on a busy PC, two runs each: jumpsuit 17.2 and 18.4 s now, 22.7 and 20.6 s before; that is still over the wished 15 s. The goat is within the noise (6.7 to 11.3 s).
- The jumpsuit fits down to a drawing of 58.9 mm; at 57 mm and less it is widened the old way and unevenly. At the usual size the crosses in the buttons are so small that they look like four-leaf blots.
- vitest: contours and defaults 346 passed, 2 skipped as before; the import, phone and sticker tests of the app 172 passed. Playwright (Chrome): import, printability, picture tools, sticker border, simple start, the jumpsuit acceptance and the jumpsuit in the 2D view passed. Four of these tests were changed: two look for parts too thin to print at 40 mm, one places its text 1.5 mm further from the seam, which is whole now, one asks for another sentence of the notes.
- The timing test `artwork.perf.spec.ts` (only with PERF=1) compares with older exact volumes and fails there, for the goat too, whose outlines this change leaves alone.
- Not solved: a drawing whose lines nearly run into each other falls back to the old widening; made thicker by more than about 0.1 mm on each side with the "Line thickness" slider, lines with little room beside them still grow unevenly.
- Computed outlines only. Nothing was printed.
- Strap of the jumpsuit: its edge leaves a straight line by at most 0.06 mm (drawing 58.9 mm) and 0.07 mm (75 mm); before 0.84 and 0.81 mm. Redrawn lines may now lie up to 1.1 pixels from the traced ones (two limits in `redraw.test.ts`, before 1 pixel). Computed, not printed.
- How far lines moved, the import times and the table were measured before the strap was corrected and not again; the thicknesses are held by `pen.test.ts`, which passes. Final version: contours and defaults 345 passed, 2 skipped, and one that ran into its time limit on a busy PC and passes alone; `import.spec.ts:275` waits longer, because Chrome takes two seconds to end a busy worker.
- The two results stored in `apps/web/src/state/pieces-2026-12-24.json` (all lines of the jumpsuit wider, and smoother) are stored anew: the middle of a line is found more exactly (`middle.ts`), so two pairs of neighbours are divided up to about 0.5 mm further along their line. All pieces together differ by 0.02 of 454 mm² and less than 0.1 mm at three places.

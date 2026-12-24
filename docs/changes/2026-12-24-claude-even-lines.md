## Changelog

### Pictures: the border of a sticker stays out (W-64)
- A picture with a sticker's border (one even line round everything, with an even empty margin) comes in without it: the drawing's own outline is the edge of the stamp and what the cutter follows, and the size chosen is the size of the drawing. The import window then shows one switch, "Sticker border left out"; off brings the border back.
- A line that may belong to the drawing stays: a round frame, a plate, a badge, a rim at an uneven distance, a drawing without an outline of its own. Pictures only, not SVG files. Saved designs do not change.

### Pictures: thin lines as if drawn with one pen (W-64)
- Thin lines of a picture (up to 6 pixels thick) are drawn anew from their middle: smooth curves, clean corners, round ends, circles that are round. Details that repeat, such as the buttons of a jumpsuit, come out alike.
- They are then made thick enough to print with one pen all along, not step by step until a neighbour is in the way. Where two lines come too near, they make room: a button grows round its cross, small parts move first and as a whole, long lines bend evenly, the outer edge stays. Lines that part at a narrow angle run as one line and then fork, without a long blot.
- A faint line that came through in bits is joined where the picture has it all the way; nothing is added where it has none. Short faint lines side by side come through all or none.
- Pictures with thicker lines, photos, SVG files and saved designs do not change. A drawing too crowded for the least thickness is widened as before.

## Test results

### Sticker border (2026-12-24)
- `packages/contours/test/border.test.ts`: 14 passed. Made-up stickers with a shadow, on white and transparent, and as plain lines lose the border; eleven kinds of frame and rim stay to the last point; the jumpsuit loses exactly one shape, the goat none.
- `apps/web/e2e/sticker-border.spec.ts` (Chrome): 2 passed, simple mode and all tools: switch on by itself, off with the keyboard, none for the goat, one line at 768, 1024 and 1440 px with wide letters at 125 %, axe without findings.

### Even lines (2026-12-24)
Thickness along the lines in mm, middle (5 % to 95 %), jumpsuit; corners and crossings left out. "Before" is the build without the redrawing.

| Size | Lines | Picture | Before | Now |
| --- | --- | --- | --- | --- |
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
- How far points of the jumpsuit's lines moved to make room, those that moved at all, typical / most: 0.50 / 1.59 mm at 60 mm, 0.47 / 1.43 at 75, 0.24 / 1.22 at 100.
- Tracing and widening the jumpsuit at 75 mm, two runs in turn: 18.8 and 10.0 s before, 10.1 and 7.2 s now.
- Not solved: a drawing whose lines nearly run into each other falls back to the old widening; made thicker by more than about 0.1 mm on each side with the "Line thickness" slider, lines with little room beside them still grow unevenly.
- Computed outlines only. Nothing was printed.

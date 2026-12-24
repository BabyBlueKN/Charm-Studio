## Changelog

### Pictures: the border of a sticker stays out (W-64)
- A picture with a sticker's border (one even line round everything, with an even empty margin) comes in without it: the drawing's own outline is the edge of the stamp and what the cutter follows, and the size chosen is the size of the drawing. The import window then shows one switch, "Sticker border left out"; off brings the border back.
- A line that may belong to the drawing stays: a round frame, a plate, a badge, a rim at an uneven distance, a drawing without an outline of its own. Pictures only, not SVG files. Saved designs do not change.

## Test results

### Sticker border (2026-12-24)
- `packages/contours/test/border.test.ts`: 14 passed. Made-up stickers with a shadow, on white and transparent, and as plain lines lose the border; eleven kinds of frame and rim stay to the last point; the jumpsuit loses exactly one shape, the goat none.
- `apps/web/e2e/sticker-border.spec.ts` (Chrome): 2 passed, simple mode and all tools: switch on by itself, off with the keyboard, none for the goat, one line at 768, 1024 and 1440 px with wide letters at 125 %, axe without findings.

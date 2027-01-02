## Changelog

### Arachne for small text and artwork (Jan 1, 2027)

- A file with cookie parts now says Arachne for the whole print. Stamps, cutters and handles had it before; loose text, added shapes and opened models beside them did not, and Bambu Studio showed "Classic" for the print.
- In other designs, text, flat artwork, groups with text in them and models with text on them print with Arachne, also when they are sent to the print list. Where fins or ribs of ours stand on such a part, its walls stay one line wide, as those need it. Everything else keeps the walls of its profile. A file opened with its own settings keeps those, and parts of a split figure print as before.
- The Print page names the wall generator. Shapes only carries no settings, so the page says to set Arachne in Bambu Studio.

## Test results

### Arachne for small text and artwork (Jan 1, 2027)

- Before the change, loose pieces beside a cookie set and all text in other designs had classic walls, with every quality, on the A1 with 0.4 and 0.2 mm and the X2D with 0.4 mm. `thinLines.test.ts` (4 tests) and three tests in `slimWalls.test.ts` cover these, text on a model, the print list, and that the saved file lists the setting as changed.
- Sliced with Bambu Studio 02.09 for the A1 with 0.4 mm: strokes 0.3 to 0.9 mm wide and 8 mm long, on a stamp and on a loose plate. The stamp came out the same as before. On the loose plate, lines of one width with 14 mm of gap filling in each layer became lines 0.37 to 0.60 mm wide with none. The print time stayed the same.
- The Print page was opened in Chrome with a cookie set: it says "Wall generator: Arachne", and the saved file is the same as from the older window. Not printed.

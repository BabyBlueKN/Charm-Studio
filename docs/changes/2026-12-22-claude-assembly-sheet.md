## Changelog

### 2026-12-22 - An assembly sheet for a split figure (CX-50)

- **Save the assembly sheet**, under the list of parts in the 3D Splitter as soon as there is more than one part: one page that shows how to put the printed parts together, for someone with loose pieces on the table and no app open.
- It has the whole figure, and the parts moved apart with their numbers and names in the picture (from behind too when some parts do not show from the front); every part with its picture, the side that goes in, its size in mm, in how many loose pieces it is, and its filaments if they were matched under "Colours and filaments"; the loose pegs by size; and the steps, each with a picture, what holds the part and where the glue goes. At the end: the parts without a connector, to line up by eye.
- The order is that of the cuts, the other way round. Every step moves one part, or two alike ones, back along the way it came off. A piece that was cut again goes together by itself first, because with pegs both ways its halves could not go on one by one. What joins what comes from where the cut faces meet, and what holds it from the connector and the pegs the split made, not from the shape. Where no faces meet, the sheet says that the app could not tell.
- One HTML file without scripts that loads nothing: it opens on a phone or in any browser without a network, and prints on A4 and US Letter. Names that were typed are escaped, and a content security policy in the file blocks everything but its own pictures. No new dependency. The PDF writer of the sticker page only places pictures, without text or fonts, so it was no help here.
- The pictures are drawn beside the 3D view on a surface of their own (`PartPictures` in `packages/render`): the view, the chosen part and the undo steps stay as they are.
- The sheet says that the fit has not been tested in print, and to press each part in dry first.
- Known: "Save the parts" does not put the sheet in its ZIP; it is a file of its own. Left and right are only in names; the sheet looks at the figure from the side the 3D view starts at, which it takes for the front.

## Test results

### 2026-12-22 - Assembly sheets of two real figures and of small models - Chrome, Windows

- Two of the owner's figures, split in Chrome into 12 parts with 8 loose pegs and 11 parts with 7. Sheet made in 5.6 and 19.2 s with both running at once, 891 and 899 kB. The 3D view was the same picture before and after.
- Opened from disk: 0 network requests, nothing wider than the page at 900 and at 390 px, 6 pages on paper for each. Looked at the A4 pages of one and the US Letter pages of the other, and at parts of both phone pages: labels do not cover each other, and the order can be followed.
- What the figures showed and small models did not: a shell that most parts only touch was taken for the middle of the figure, where the body carries the pegs; a tail and a leg shared one step because they are about as heavy; a peg could be hidden behind the part it holds. All three are corrected, the first two with unit tests.
- Unit tests of `apps/web/src/split` and `packages/render`: 155 passed, 3 skipped. The test for the starting part fails without its rule, and the one for typed names fails without the escaping.
- Chrome: the new test passes at 1440 px light and 1024 px dark. It saves the sheet of a small model with a name full of HTML signs, opens it from disk, and checks every part, that pictures are not blank, no network, 390 px and paper.
- The existing Chrome tests for pegs, filaments and "See inside" pass too (8).
- NOT TESTED: putting printed parts together with the sheet, printing it on a real printer, and other browsers than Chrome. No fit is proven. Full suites run in CI.

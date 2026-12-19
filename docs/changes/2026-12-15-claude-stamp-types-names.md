## Changelog

### Several names at once (W-32, part 1)

- The "Name or text" page has a choice "One name / Several names". Several names: type or paste a list (one per line, or with commas) and get one stamp for each name, with one font and one letter size. Up to 30 names; a repeated name is made once.
- With a fixed cookie shape (the rounded bar and the others) all cookies get the same shape and size, large enough for the longest name and for the handle in every stamp, so **one cutter** serves all of them. With "Follows the letters" each name gets its own cutter. All stamps share **one handle**.
- Everything is added in one undo step and spread over the plates. A stamp without a cutter or handle of its own says that it uses the shared ones; giving it its own cutter does not add a second handle.
- New: `commands.addCookieSets`, `sharedCutterOf` and `sharedHandleOf` (`packages/document`), `sharedShapeSize` (`packages/kernel`). No file format, manufacturing default or standard changed.

### The two kinds of stamp as pictures (W-16b)

- "Lines go in" and "Lines stand up" are shown as two cookie pictures on the name and picture pages and in the simple properties panel, in place of a word list. Raised lines carry a note that they may be hard to see in dough and have not been tried in a real cookie.

### The name and text page, redrawn (W-16b), with eight more fonts (W-32)

- Eight fonts are added: Baloo 2, Nunito, Quicksand, Grandstander, Mali, Itim, Patrick Hand and Pacifico. All have every Vietnamese letter and the SIL Open Font License. Fonts that hold several weights are drawn bold. Sources and hashes are in docs/FONT_LICENSES.md.
- Fonts are a grid of cards that show your own words, and the arrow keys move through them. Cookie shapes are small pictures on the page itself, no longer a word list under "More options". A warning sits under the cookie it is about, with its fix on the same line.
- "All tools" uses the same layout: it shows the cookie with its cutter, the words first, and the settings in sections that fold; Style, Curve and Printability start folded and say their current setting.
- Removed from "All tools": the offer of an exact larger letter size (for example "Use 321.5 mm"). The thinnest point is often a sharp corner, so that size did not solve it.

## Test results

### W-32 part 1 and the stamp pictures, 2026-12-15

- `packages/kernel/test/sharedShape.test.ts`: for the rounded bar, circle, heart and rectangle, names of 2 to 11 letters build without warnings with the V7 handle, and every stamp's outline fits the first one's cutter with the standard gap within 0.01 mm all round.
- `packages/document/src/cookieSets.test.ts`, `apps/web/src/ui/nameList.test.ts`, `apps/web/e2e/names.spec.ts` (6 tests: sets, undo, no overlaps, own cutters, ten names, both themes with an accessibility check).
- Ten names (Chrome, development server, one run): pictures ready after 2.0 s, one changed name after 0.9 s, all 12 parts built after 2.1 s, on one A1 plate.
- Known limit: changing the words of one stamp to a longer name can make its fixed shape too small; the app says so, and enlarging it means that stamp no longer fits the shared cutter.
- `packages/typography/test/bundledFonts.test.ts`: all ten fonts load, cover Vietnamese, ship a licence and make letters; `apps/web/e2e/text.spec.ts` picks a font with the keyboard and builds a heart set in Baloo 2.
- Thin-stroke check at 8, 10 and 14 mm capitals with three sample words: no warning for Baloo 2, Nunito, Quicksand, Mali, Itim, Patrick Hand and Pacifico. Bút Lụa, DejaVu Sans and Grandstander are warned about; for the last two the measured widths (0.00 to 0.06 mm) are at sharp corners, so the check is probably too strict there. Not changed here.
- Not tested: slicing a set of names, a print, real dough.
